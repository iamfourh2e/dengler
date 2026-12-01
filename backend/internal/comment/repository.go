package comment

import (
	"context"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

// Comment represents a traveler comment or improvement note on a checkpoint.
type Comment struct {
	ID           string    `bson:"_id" json:"id"`
	CheckpointID string    `bson:"checkpoint_id" json:"checkpoint_id"`
	ParentID     string    `bson:"parent_id,omitempty" json:"parent_id,omitempty"`
	UserID       string    `bson:"user_id" json:"user_id"`
	UserName     string    `bson:"user_name" json:"user_name"`
	UserAvatar   string    `bson:"user_avatar,omitempty" json:"user_avatar,omitempty"`
	Content      string    `bson:"content" json:"content"`
	CreatedAt    time.Time `bson:"created_at" json:"created_at"`
}

// Repository stores and retrieves checkpoint comments.
type Repository interface {
	ListByCheckpoint(ctx context.Context, checkpointID string) ([]*Comment, error)
	Create(ctx context.Context, c *Comment) (*Comment, error)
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
