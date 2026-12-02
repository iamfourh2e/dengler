package comment

import (
	"context"
	"errors"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

var ErrNotFound = errors.New("comment not found")

// Comment represents a traveler comment or improvement note on a checkpoint.
type Comment struct {
	ID           string     `bson:"_id" json:"id"`
	CheckpointID string     `bson:"checkpoint_id" json:"checkpoint_id"`
	ParentID     string     `bson:"parent_id,omitempty" json:"parent_id,omitempty"`
	UserID       string     `bson:"user_id" json:"user_id"`
	UserName     string     `bson:"user_name" json:"user_name"`
	UserAvatar   string     `bson:"user_avatar,omitempty" json:"user_avatar,omitempty"`
	Content      string     `bson:"content" json:"content"`
	LinkURL      string     `bson:"link_url,omitempty" json:"link_url,omitempty"`
	MediaURLs    []string   `bson:"media_urls,omitempty" json:"media_urls,omitempty"`
	CreatedAt    time.Time  `bson:"created_at" json:"created_at"`
	UpdatedAt    *time.Time `bson:"updated_at,omitempty" json:"updated_at,omitempty"`
}

// Repository stores and retrieves checkpoint comments.
type Repository interface {
	ListByCheckpoint(ctx context.Context, checkpointID string) ([]*Comment, error)
	GetByID(ctx context.Context, id string) (*Comment, error)
	Create(ctx context.Context, c *Comment) (*Comment, error)
	Update(ctx context.Context, c *Comment) (*Comment, error)
	Delete(ctx context.Context, id string) error
}

// MongoRepository persists checkpoint comments in MongoDB.
type MongoRepository struct {
	col *mongo.Collection
}

// NewMongoRepository creates a MongoDB-backed comment repository.
func NewMongoRepository(db *mongo.Database) *MongoRepository {
	return &MongoRepository{col: db.Collection("checkpoint_comments")}
}

func (r *MongoRepository) ListByCheckpoint(ctx context.Context, checkpointID string) ([]*Comment, error) {
	opts := options.Find().SetSort(bson.D{{Key: "created_at", Value: -1}}).SetLimit(100)
	cur, err := r.col.Find(ctx, bson.M{"checkpoint_id": checkpointID}, opts)
	if err != nil {
		return nil, err
	}
	defer func() { _ = cur.Close(ctx) }()

	out := make([]*Comment, 0)
	for cur.Next(ctx) {
		var c Comment
		if err := cur.Decode(&c); err != nil {
			return nil, err
		}
		out = append(out, &c)
	}
	return out, cur.Err()
}

func (r *MongoRepository) GetByID(ctx context.Context, id string) (*Comment, error) {
	var c Comment
	err := r.col.FindOne(ctx, bson.M{"_id": id}).Decode(&c)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return nil, ErrNotFound
	}
	return &c, err
}

func (r *MongoRepository) Create(ctx context.Context, c *Comment) (*Comment, error) {
	cp := *c
	cp.Content = strings.TrimSpace(cp.Content)
	if cp.ID == "" {
		cp.ID = uuid.NewString()
	}
	if cp.CreatedAt.IsZero() {
		cp.CreatedAt = time.Now().UTC()
	}
	if _, err := r.col.InsertOne(ctx, &cp); err != nil {
		return nil, err
	}
	return &cp, nil
}

func (r *MongoRepository) Update(ctx context.Context, c *Comment) (*Comment, error) {
	now := time.Now().UTC()
	cp := *c
	cp.Content = strings.TrimSpace(cp.Content)
	cp.UpdatedAt = &now
	res, err := r.col.ReplaceOne(ctx, bson.M{"_id": cp.ID}, &cp)
	if err != nil {
		return nil, err
	}
	if res.MatchedCount == 0 {
		return nil, ErrNotFound
	}
	return &cp, nil
}

func (r *MongoRepository) Delete(ctx context.Context, id string) error {
	res, err := r.col.DeleteOne(ctx, bson.M{"_id": id})
	if err != nil {
		return err
	}
	if res.DeletedCount == 0 {
		return ErrNotFound
	}
	_, _ = r.col.DeleteMany(ctx, bson.M{"parent_id": id})
	return nil
}

// MemoryRepository stores checkpoint comments in memory for tests/fallback.
type MemoryRepository struct {
	mu    sync.RWMutex
	items []*Comment
}

// NewMemoryRepository creates an in-memory comment repository.
func NewMemoryRepository() *MemoryRepository {
	return &MemoryRepository{}
}

func (r *MemoryRepository) ListByCheckpoint(_ context.Context, checkpointID string) ([]*Comment, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	out := make([]*Comment, 0)
	for _, c := range r.items {
		if c.CheckpointID == checkpointID {
			cp := *c
			out = append(out, &cp)
		}
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].CreatedAt.After(out[j].CreatedAt)
	})
	return out, nil
}

func (r *MemoryRepository) GetByID(_ context.Context, id string) (*Comment, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	for _, c := range r.items {
		if c.ID == id {
			cp := *c
			return &cp, nil
		}
	}
	return nil, ErrNotFound
}

func (r *MemoryRepository) Create(_ context.Context, c *Comment) (*Comment, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	cp := *c
	cp.Content = strings.TrimSpace(cp.Content)
	if cp.ID == "" {
		cp.ID = uuid.NewString()
	}
	if cp.CreatedAt.IsZero() {
		cp.CreatedAt = time.Now().UTC()
	}
	r.items = append(r.items, &cp)
	out := cp
	return &out, nil
}

func (r *MemoryRepository) Update(_ context.Context, c *Comment) (*Comment, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	now := time.Now().UTC()
	for i, existing := range r.items {
		if existing.ID == c.ID {
			cp := *c
			cp.Content = strings.TrimSpace(cp.Content)
			cp.UpdatedAt = &now
			r.items[i] = &cp
			out := cp
			return &out, nil
		}
	}
	return nil, ErrNotFound
}

func (r *MemoryRepository) Delete(_ context.Context, id string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	found := false
	kept := r.items[:0]
	for _, c := range r.items {
		if c.ID == id {
			found = true
			continue
		}
		if c.ParentID == id {
			continue
		}
		kept = append(kept, c)
	}
	r.items = kept
	if !found {
		return ErrNotFound
	}
	return nil
}
