package usercheckpoint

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

type ListFilter struct {
	UpdatedSince    *time.Time
	PageSize        int
	CursorUpdatedAt *time.Time
	CursorID        string
	Offset          int
}

type Repository interface {
	// List returns active (non-deleted) checkpoints for a user, newest first.
	List(ctx context.Context, userID string, filter ListFilter) ([]*UserCheckpoint, int64, error)
	// ListAll returns every record for a user (including tombstones), oldest first.
	ListAll(ctx context.Context, userID string) ([]*UserCheckpoint, error)
	GetByClientID(ctx context.Context, userID, clientID string) (*UserCheckpoint, error)
	CountActive(ctx context.Context, userID string) (int64, error)
	Upsert(ctx context.Context, doc *UserCheckpoint) error
	PurgeTombstonesBefore(ctx context.Context, userID string, before time.Time) error
}

type MongoRepository struct {
	col *mongo.Collection
}

func NewMongoRepository(database *mongo.Database) *MongoRepository {
	return &MongoRepository{col: database.Collection("user_checkpoints")}
}

func (r *MongoRepository) List(ctx context.Context, userID string, filter ListFilter) ([]*UserCheckpoint, int64, error) {
	base := bson.M{"user_id": userID, "deleted_at": nil}
	if filter.UpdatedSince != nil {
		base["updated_at"] = bson.M{"$gt": *filter.UpdatedSince}
	}
	total, err := r.col.CountDocuments(ctx, base)
	if err != nil {
		return nil, 0, err
	}

	var findQuery any = base
	if filter.CursorUpdatedAt != nil && filter.CursorID != "" {
		cursorCond := bson.M{"$or": bson.A{
			bson.M{"updated_at": bson.M{"$lt": *filter.CursorUpdatedAt}},
			bson.M{"updated_at": *filter.CursorUpdatedAt, "_id": bson.M{"$lt": filter.CursorID}},
		}}
		findQuery = bson.M{"$and": bson.A{base, cursorCond}}
	}

	opts := options.Find().SetSort(bson.D{{Key: "updated_at", Value: -1}, {Key: "_id", Value: -1}})
	if filter.PageSize > 0 {
		opts.SetLimit(int64(filter.PageSize))
	}
	if filter.CursorUpdatedAt == nil && filter.Offset > 0 {
		opts.SetSkip(int64(filter.Offset))
	}

	cur, err := r.col.Find(ctx, findQuery, opts)
	if err != nil {
		return nil, 0, err
	}
	defer cur.Close(ctx)

	items := make([]*UserCheckpoint, 0)
	for cur.Next(ctx) {
		var doc UserCheckpoint
		if err := cur.Decode(&doc); err != nil {
			return nil, 0, err
		}
		items = append(items, &doc)
	}
	return items, total, cur.Err()
}

func (r *MongoRepository) ListAll(ctx context.Context, userID string) ([]*UserCheckpoint, error) {
	opts := options.Find().SetSort(bson.D{{Key: "updated_at", Value: 1}, {Key: "_id", Value: 1}})
	cur, err := r.col.Find(ctx, bson.M{"user_id": userID}, opts)
	if err != nil {
		return nil, err
	}
	defer cur.Close(ctx)

	items := make([]*UserCheckpoint, 0)
	for cur.Next(ctx) {
		var doc UserCheckpoint
		if err := cur.Decode(&doc); err != nil {
			return nil, err
		}
		items = append(items, &doc)
	}
	return items, cur.Err()
}

func (r *MongoRepository) GetByClientID(ctx context.Context, userID, clientID string) (*UserCheckpoint, error) {
	var doc UserCheckpoint
	err := r.col.FindOne(ctx, bson.M{"user_id": userID, "client_id": clientID}).Decode(&doc)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return &doc, nil
}

func (r *MongoRepository) CountActive(ctx context.Context, userID string) (int64, error) {
	return r.col.CountDocuments(ctx, bson.M{"user_id": userID, "deleted_at": nil})
}

func (r *MongoRepository) Upsert(ctx context.Context, doc *UserCheckpoint) error {
	_, err := r.col.ReplaceOne(
		ctx,
		bson.M{"user_id": doc.UserID, "client_id": doc.ClientID},
		doc,
		options.Replace().SetUpsert(true),
	)
	return err
}

func (r *MongoRepository) PurgeTombstonesBefore(ctx context.Context, userID string, before time.Time) error {
	_, err := r.col.DeleteMany(ctx, bson.M{
		"user_id":    userID,
		"deleted_at": bson.M{"$type": "date", "$lt": before},
	})
	return err
}

// MemoryRepository implements Repository in memory for deterministic tests.
type MemoryRepository struct {
	mu   sync.RWMutex
	docs map[string]*UserCheckpoint
}

func NewMemoryRepository() *MemoryRepository {
	return &MemoryRepository{docs: make(map[string]*UserCheckpoint)}
}

func memoryKey(userID, clientID string) string {
	return userID + "\x00" + clientID
}

func (r *MemoryRepository) List(_ context.Context, userID string, filter ListFilter) ([]*UserCheckpoint, int64, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	matched := make([]*UserCheckpoint, 0)
	for _, doc := range r.docs {
		if doc.UserID != userID || doc.DeletedAt != nil {
			continue
		}
		if filter.UpdatedSince != nil && !doc.UpdatedAt.After(*filter.UpdatedSince) {
			continue
		}
		matched = append(matched, cloneUserCheckpoint(doc))
	}
	sort.Slice(matched, func(i, j int) bool {
		if matched[i].UpdatedAt.Equal(matched[j].UpdatedAt) {
			return matched[i].ID > matched[j].ID
		}
		return matched[i].UpdatedAt.After(matched[j].UpdatedAt)
	})
	total := int64(len(matched))

	if filter.CursorUpdatedAt != nil && filter.CursorID != "" {
		filtered := matched[:0]
		for _, item := range matched {
			if item.UpdatedAt.Before(*filter.CursorUpdatedAt) ||
				(item.UpdatedAt.Equal(*filter.CursorUpdatedAt) && item.ID < filter.CursorID) {
				filtered = append(filtered, item)
			}
		}
		matched = filtered
	} else if filter.Offset > 0 {
		if filter.Offset >= len(matched) {
			return []*UserCheckpoint{}, total, nil
		}
		matched = matched[filter.Offset:]
	}
	if filter.PageSize > 0 && len(matched) > filter.PageSize {
		matched = matched[:filter.PageSize]
	}
	return matched, total, nil
}

func (r *MemoryRepository) ListAll(_ context.Context, userID string) ([]*UserCheckpoint, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	items := make([]*UserCheckpoint, 0)
	for _, doc := range r.docs {
		if doc.UserID == userID {
			items = append(items, cloneUserCheckpoint(doc))
		}
	}
	sort.Slice(items, func(i, j int) bool {
		if items[i].UpdatedAt.Equal(items[j].UpdatedAt) {
			return items[i].ID < items[j].ID
		}
		return items[i].UpdatedAt.Before(items[j].UpdatedAt)
	})
	return items, nil
}

func (r *MemoryRepository) GetByClientID(_ context.Context, userID, clientID string) (*UserCheckpoint, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	doc, ok := r.docs[memoryKey(userID, clientID)]
	if !ok {
		return nil, ErrNotFound
	}
	return cloneUserCheckpoint(doc), nil
}

func (r *MemoryRepository) CountActive(_ context.Context, userID string) (int64, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	var count int64
	for _, doc := range r.docs {
		if doc.UserID == userID && doc.DeletedAt == nil {
			count++
		}
	}
	return count, nil
}

func (r *MemoryRepository) Upsert(_ context.Context, doc *UserCheckpoint) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.docs[memoryKey(doc.UserID, doc.ClientID)] = cloneUserCheckpoint(doc)
	return nil
}

func (r *MemoryRepository) PurgeTombstonesBefore(_ context.Context, userID string, before time.Time) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for key, doc := range r.docs {
		if doc.UserID != userID || doc.DeletedAt == nil {
			continue
		}
		if doc.DeletedAt.Before(before) {
			delete(r.docs, key)
		}
	}
	return nil
}
