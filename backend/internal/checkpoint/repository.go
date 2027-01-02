package checkpoint

import (
	"context"
	"errors"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

type Repository interface {
	Create(ctx context.Context, cp *Checkpoint) error
	GetByID(ctx context.Context, id string) (*Checkpoint, error)
	GetBySlug(ctx context.Context, slug string) (*Checkpoint, error)
	List(ctx context.Context, filter ListFilter) ([]*Checkpoint, int64, error)
	Update(ctx context.Context, cp *Checkpoint) error
	SoftDelete(ctx context.Context, id string, deletedAt time.Time) error
}

// MongoRepository implements Repository backed by MongoDB.
type MongoRepository struct {
	col *mongo.Collection
}

func NewMongoRepository(database *mongo.Database) *MongoRepository {
	return &MongoRepository{col: database.Collection("checkpoints")}
}

func (r *MongoRepository) Create(ctx context.Context, cp *Checkpoint) error {
	_, err := r.col.InsertOne(ctx, cp)
	return err
}

func (r *MongoRepository) GetByID(ctx context.Context, id string) (*Checkpoint, error) {
	var cp Checkpoint
	err := r.col.FindOne(ctx, bson.M{"_id": id, "deleted_at": nil}).Decode(&cp)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return nil, ErrNotFound
	}
	return &cp, err
}

func (r *MongoRepository) GetBySlug(ctx context.Context, slug string) (*Checkpoint, error) {
	var cp Checkpoint
	err := r.col.FindOne(ctx, bson.M{"slug": slug, "deleted_at": nil}).Decode(&cp)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return nil, ErrNotFound
	}
	return &cp, err
}

func (r *MongoRepository) List(ctx context.Context, filter ListFilter) ([]*Checkpoint, int64, error) {
	q := bson.M{"deleted_at": nil}
	if !filter.IncludeUnpublished {
		q["is_published"] = true
	}
	if filter.Province != "" && filter.Province != "UNSPECIFIED" {
		q["province"] = filter.Province
	}
	if filter.Category != "" && filter.Category != "UNSPECIFIED" {
		q["category"] = filter.Category
	}
	if filter.SafetyLevel != "" && filter.SafetyLevel != "UNSPECIFIED" {
		q["safety.status"] = filter.SafetyLevel
	}
	if tokens := strings.Fields(strings.TrimSpace(filter.Search)); len(tokens) > 0 {
		tokenConds := make(bson.A, 0, len(tokens))
		for _, tok := range tokens {
			escaped := regexp.QuoteMeta(tok)
			tokenConds = append(tokenConds, bson.M{"$or": bson.A{
				bson.M{"name.en": bson.M{"$regex": escaped, "$options": "i"}},
				bson.M{"name.km": bson.M{"$regex": escaped, "$options": "i"}},
				bson.M{"notes.en": bson.M{"$regex": escaped, "$options": "i"}},
				bson.M{"notes.km": bson.M{"$regex": escaped, "$options": "i"}},
				bson.M{"safety.summary.en": bson.M{"$regex": escaped, "$options": "i"}},
				bson.M{"safety.summary.km": bson.M{"$regex": escaped, "$options": "i"}},
				bson.M{"province": bson.M{"$regex": escaped, "$options": "i"}},
				bson.M{"category": bson.M{"$regex": escaped, "$options": "i"}},
			}})
		}
		if len(tokenConds) == 1 {
			if single, ok := tokenConds[0].(bson.M); ok {
				q["$or"] = single["$or"]
			}
		} else {
			q["$and"] = tokenConds
		}
	}

	total, err := r.col.CountDocuments(ctx, q)
	if err != nil {
		return nil, 0, err
	}

	findQuery := q
	if filter.CursorUpdatedAt != nil && filter.CursorID != "" {
		cursorCond := bson.M{"$or": bson.A{
			bson.M{"updated_at": bson.M{"$lt": *filter.CursorUpdatedAt}},
			bson.M{"updated_at": *filter.CursorUpdatedAt, "_id": bson.M{"$lt": filter.CursorID}},
		}}
		findQuery = bson.M{"$and": bson.A{q, cursorCond}}
	}

	findOpts := options.Find().SetSort(bson.D{{Key: "updated_at", Value: -1}, {Key: "_id", Value: -1}})
	if filter.PageSize > 0 {
		findOpts.SetLimit(int64(filter.PageSize))
	}
	if filter.CursorUpdatedAt == nil && filter.Offset > 0 {
		findOpts.SetSkip(int64(filter.Offset))
	}

	cur, err := r.col.Find(ctx, findQuery, findOpts)
	if err != nil {
		return nil, 0, err
	}
	defer cur.Close(ctx)

	var out []*Checkpoint
	for cur.Next(ctx) {
		var cp Checkpoint
		if err := cur.Decode(&cp); err != nil {
			return nil, 0, err
		}
		out = append(out, &cp)
	}
	return out, total, cur.Err()
}

func (r *MongoRepository) Update(ctx context.Context, cp *Checkpoint) error {
	res, err := r.col.ReplaceOne(ctx, bson.M{"_id": cp.ID, "deleted_at": nil}, cp)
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

// MemoryRepository implements Repository in memory for tests.
type MemoryRepository struct {
	mu   sync.RWMutex
	docs map[string]*Checkpoint
}

func NewMemoryRepository() *MemoryRepository {
	return &MemoryRepository{docs: make(map[string]*Checkpoint)}
}

func (r *MemoryRepository) Create(_ context.Context, cp *Checkpoint) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	clone := *cp
	r.docs[clone.ID] = &clone
	return nil
}

func (r *MemoryRepository) GetByID(_ context.Context, id string) (*Checkpoint, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	cp, ok := r.docs[id]
	if !ok || cp.DeletedAt != nil {
		return nil, ErrNotFound
	}
	clone := *cp
	return &clone, nil
}

func (r *MemoryRepository) GetBySlug(_ context.Context, slug string) (*Checkpoint, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	for _, cp := range r.docs {
		if cp.DeletedAt == nil && cp.Slug == slug {
			clone := *cp
			return &clone, nil
		}
	}
	return nil, ErrNotFound
}

func (r *MemoryRepository) List(_ context.Context, filter ListFilter) ([]*Checkpoint, int64, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	searchTokens := strings.Fields(strings.ToLower(strings.TrimSpace(filter.Search)))
	var matched []*Checkpoint
	for _, cp := range r.docs {
		if cp.DeletedAt != nil {
			continue
		}
		if !filter.IncludeUnpublished && !cp.IsPublished {
			continue
		}
		if filter.Province != "" && filter.Province != "UNSPECIFIED" && cp.Province != filter.Province {
			continue
		}
		if filter.Category != "" && filter.Category != "UNSPECIFIED" && cp.Category != filter.Category {
			continue
		}
		if filter.SafetyLevel != "" && filter.SafetyLevel != "UNSPECIFIED" && cp.Safety.Status != filter.SafetyLevel {
			continue
		}
		if len(searchTokens) > 0 {
			haystack := strings.ToLower(strings.Join([]string{
				cp.Name.EN,
				cp.Name.KM,
				cp.Notes.EN,
				cp.Notes.KM,
				cp.Safety.Summary.EN,
				cp.Safety.Summary.KM,
				cp.Province,
				cp.Category,
			}, " "))
			allMatched := true
			for _, tok := range searchTokens {
				if !strings.Contains(haystack, tok) {
					allMatched = false
					break
				}
			}
			if !allMatched {
				continue
			}
		}
		clone := *cp
		matched = append(matched, &clone)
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
			return []*Checkpoint{}, total, nil
		}
		matched = matched[filter.Offset:]
	}
	if filter.PageSize > 0 && len(matched) > filter.PageSize {
		matched = matched[:filter.PageSize]
	}
	return matched, total, nil
}

func (r *MemoryRepository) Update(_ context.Context, cp *Checkpoint) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	existing, ok := r.docs[cp.ID]
	if !ok || existing.DeletedAt != nil {
		return ErrNotFound
	}
	clone := *cp
	r.docs[cp.ID] = &clone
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
