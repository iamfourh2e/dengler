package bookmark

import (
	"context"
	"sort"
	"sync"
	"time"

	"github.com/google/uuid"
	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

type Bookmark struct {
	ID           string    `bson:"_id"`
	UserID       string    `bson:"user_id"`
	CheckpointID string    `bson:"checkpoint_id"`
	CreatedAt    time.Time `bson:"created_at"`
}

type Repository interface {
	ListByUser(ctx context.Context, userID string) ([]string, error)
	Add(ctx context.Context, userID, checkpointID string) error
	Remove(ctx context.Context, userID, checkpointID string) error
	AddMany(ctx context.Context, userID string, checkpointIDs []string) ([]string, error)
}

type MongoRepository struct {
	col *mongo.Collection
}

func NewMongoRepository(database *mongo.Database) *MongoRepository {
	return &MongoRepository{col: database.Collection("bookmarks")}
}

func (r *MongoRepository) ListByUser(ctx context.Context, userID string) ([]string, error) {
	cur, err := r.col.Find(ctx, bson.M{"user_id": userID}, options.Find().SetSort(bson.D{{Key: "created_at", Value: -1}}))
	if err != nil {
		return nil, err
	}
	defer cur.Close(ctx)

	var ids []string
	for cur.Next(ctx) {
		var bm Bookmark
		if err := cur.Decode(&bm); err != nil {
			return nil, err
		}
		ids = append(ids, bm.CheckpointID)
	}
	return ids, cur.Err()
}

func (r *MongoRepository) Add(ctx context.Context, userID, checkpointID string) error {
	_, err := r.col.UpdateOne(ctx,
		bson.M{"user_id": userID, "checkpoint_id": checkpointID},
		bson.M{"$setOnInsert": bson.M{
			"_id":           uuid.NewString(),
			"user_id":       userID,
			"checkpoint_id": checkpointID,
			"created_at":    time.Now().UTC(),
		}},
		options.UpdateOne().SetUpsert(true),
	)
	return err
}

func (r *MongoRepository) Remove(ctx context.Context, userID, checkpointID string) error {
	_, err := r.col.DeleteOne(ctx, bson.M{"user_id": userID, "checkpoint_id": checkpointID})
	return err
}

func (r *MongoRepository) AddMany(ctx context.Context, userID string, checkpointIDs []string) ([]string, error) {
	for _, id := range checkpointIDs {
		if id == "" {
			continue
		}
		if err := r.Add(ctx, userID, id); err != nil {
			return nil, err
		}
	}
	return r.ListByUser(ctx, userID)
}

// MemoryRepository implements Repository in memory for deterministic tests.
type MemoryRepository struct {
	mu   sync.RWMutex
	data map[string]map[string]struct{}
}

func NewMemoryRepository() *MemoryRepository {
	return &MemoryRepository{data: make(map[string]map[string]struct{})}
}

func (r *MemoryRepository) ListByUser(_ context.Context, userID string) ([]string, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	set := r.data[userID]
	ids := make([]string, 0, len(set))
	for id := range set {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	return ids, nil
}

func (r *MemoryRepository) Add(_ context.Context, userID, checkpointID string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.data[userID] == nil {
		r.data[userID] = make(map[string]struct{})
	}
	r.data[userID][checkpointID] = struct{}{}
	return nil
}

func (r *MemoryRepository) Remove(_ context.Context, userID, checkpointID string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if set, ok := r.data[userID]; ok {
		delete(set, checkpointID)
	}
	return nil
}

func (r *MemoryRepository) AddMany(ctx context.Context, userID string, checkpointIDs []string) ([]string, error) {
	for _, id := range checkpointIDs {
		if id != "" {
			_ = r.Add(ctx, userID, id)
		}
	}
	return r.ListByUser(ctx, userID)
}
