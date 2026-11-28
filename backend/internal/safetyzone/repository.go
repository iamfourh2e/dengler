package safetyzone

import (
	"context"
	"errors"
	"sort"
	"sync"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

type Repository interface {
	Create(ctx context.Context, z *SafetyZone) error
	GetByID(ctx context.Context, id string) (*SafetyZone, error)
	List(ctx context.Context, filter ListFilter) ([]*SafetyZone, error)
	Update(ctx context.Context, z *SafetyZone) error
	SoftDelete(ctx context.Context, id string, deletedAt time.Time) error
}

type MongoRepository struct {
	col *mongo.Collection
}

func NewMongoRepository(database *mongo.Database) *MongoRepository {
	return &MongoRepository{col: database.Collection("safety_zones")}
}

func (r *MongoRepository) Create(ctx context.Context, z *SafetyZone) error {
	_, err := r.col.InsertOne(ctx, z)
	return err
}

func (r *MongoRepository) GetByID(ctx context.Context, id string) (*SafetyZone, error) {
	var z SafetyZone
	err := r.col.FindOne(ctx, bson.M{"_id": id, "deleted_at": nil}).Decode(&z)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return nil, ErrNotFound
	}
	return &z, err
}

func (r *MongoRepository) List(ctx context.Context, filter ListFilter) ([]*SafetyZone, error) {
	q := bson.M{"deleted_at": nil}
	if !filter.IncludeInactive {
		q["is_active"] = true
	}
	if filter.Province != "" && filter.Province != "UNSPECIFIED" {
		q["province"] = filter.Province
	}
	if filter.Level != "" && filter.Level != "UNSPECIFIED" {
		q["level"] = filter.Level
	}

	cur, err := r.col.Find(ctx, q, options.Find().SetSort(bson.D{{Key: "updated_at", Value: -1}}))
	if err != nil {
		return nil, err
	}
	defer cur.Close(ctx)

	var out []*SafetyZone
	for cur.Next(ctx) {
		var z SafetyZone
		if err := cur.Decode(&z); err != nil {
			return nil, err
		}
		out = append(out, &z)
	}
	return out, cur.Err()
}

func (r *MongoRepository) Update(ctx context.Context, z *SafetyZone) error {
	res, err := r.col.ReplaceOne(ctx, bson.M{"_id": z.ID, "deleted_at": nil}, z)
	if err != nil {
		return err
	}
	if res.MatchedCount == 0 {
		return ErrNotFound
	}
	return nil
}

func (r *MongoRepository) SoftDelete(ctx context.Context, id string, deletedAt time.Time) error {
	res, err := r.col.UpdateOne(ctx,
		bson.M{"_id": id, "deleted_at": nil},
		bson.M{"$set": bson.M{"deleted_at": deletedAt, "updated_at": deletedAt}},
	)
	if err != nil {
		return err
	}
	if res.MatchedCount == 0 {
		return ErrNotFound
	}
	return nil
}

// MemoryRepository implements Repository in memory for deterministic tests.
type MemoryRepository struct {
	mu   sync.RWMutex
	docs map[string]*SafetyZone
}

func NewMemoryRepository() *MemoryRepository {
	return &MemoryRepository{docs: make(map[string]*SafetyZone)}
}

func (r *MemoryRepository) Create(_ context.Context, z *SafetyZone) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	clone := *z
	r.docs[clone.ID] = &clone
	return nil
}

func (r *MemoryRepository) GetByID(_ context.Context, id string) (*SafetyZone, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	z, ok := r.docs[id]
	if !ok || z.DeletedAt != nil {
		return nil, ErrNotFound
	}
	clone := *z
	return &clone, nil
}

func (r *MemoryRepository) List(_ context.Context, filter ListFilter) ([]*SafetyZone, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	var out []*SafetyZone
	for _, z := range r.docs {
		if z.DeletedAt != nil {
			continue
		}
		if !filter.IncludeInactive && !z.IsActive {
			continue
		}
		if filter.Province != "" && filter.Province != "UNSPECIFIED" && z.Province != filter.Province {
			continue
		}
		if filter.Level != "" && filter.Level != "UNSPECIFIED" && z.Level != filter.Level {
			continue
		}
		clone := *z
		out = append(out, &clone)
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].UpdatedAt.After(out[j].UpdatedAt)
	})
	return out, nil
}

func (r *MemoryRepository) Update(_ context.Context, z *SafetyZone) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	existing, ok := r.docs[z.ID]
	if !ok || existing.DeletedAt != nil {
		return ErrNotFound
	}
	clone := *z
	r.docs[z.ID] = &clone
	return nil
}

func (r *MemoryRepository) SoftDelete(_ context.Context, id string, deletedAt time.Time) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	existing, ok := r.docs[id]
	if !ok || existing.DeletedAt != nil {
		return ErrNotFound
	}
	t := deletedAt
	existing.DeletedAt = &t
	existing.UpdatedAt = t
	return nil
}
