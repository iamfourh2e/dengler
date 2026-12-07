package submission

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
	Create(ctx context.Context, sub *Submission) error
	GetByID(ctx context.Context, id string) (*Submission, error)
	List(ctx context.Context, filter ListFilter) (items []*Submission, pendingCount int64, total int64, err error)
	// TransitionFromPending atomically transitions a PENDING submission to APPROVED or REJECTED.
	TransitionFromPending(ctx context.Context, id, newStatus, reviewerID, reviewNote, resultingEntityID string, reviewedAt time.Time) (*Submission, error)
	SetResultingEntityID(ctx context.Context, id, resultingEntityID string) error
	RevertToPending(ctx context.Context, id string) error
}

type MongoRepository struct {
	col *mongo.Collection
}

func NewMongoRepository(database *mongo.Database) *MongoRepository {
	return &MongoRepository{col: database.Collection("submissions")}
}

func (r *MongoRepository) Create(ctx context.Context, sub *Submission) error {
	_, err := r.col.InsertOne(ctx, sub)
	return err
}

func (r *MongoRepository) GetByID(ctx context.Context, id string) (*Submission, error) {
	var sub Submission
	err := r.col.FindOne(ctx, bson.M{"_id": id}).Decode(&sub)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return nil, ErrNotFound
	}
	return &sub, err
}

func (r *MongoRepository) List(ctx context.Context, filter ListFilter) ([]*Submission, int64, int64, error) {
	q := bson.M{}
	if filter.Status != "" && filter.Status != "UNSPECIFIED" {
		q["status"] = filter.Status
	}
	if filter.Type != "" && filter.Type != "UNSPECIFIED" {
		q["type"] = filter.Type
	}
	if filter.Province != "" && filter.Province != "UNSPECIFIED" {
		q["province"] = filter.Province
	}

	pendingCount, err := r.col.CountDocuments(ctx, bson.M{"status": StatusPending})
	if err != nil {
		return nil, 0, 0, err
	}

	var total int64
	if filter.CursorCreatedAt == nil {
		total, err = r.col.CountDocuments(ctx, q)
		if err != nil {
			return nil, 0, 0, err
		}
	}

	findQuery := q
	if filter.CursorCreatedAt != nil && filter.CursorID != "" {
		cursorCond := bson.M{"$or": bson.A{
			bson.M{"created_at": bson.M{"$lt": *filter.CursorCreatedAt}},
			bson.M{"created_at": *filter.CursorCreatedAt, "_id": bson.M{"$lt": filter.CursorID}},
		}}
		if len(q) == 0 {
			findQuery = cursorCond
		} else {
			findQuery = bson.M{"$and": bson.A{q, cursorCond}}
		}
	}

	opts := options.Find().SetSort(bson.D{{Key: "created_at", Value: -1}, {Key: "_id", Value: -1}})
	if filter.PageSize > 0 {
		opts.SetLimit(int64(filter.PageSize))
	}
	if filter.CursorCreatedAt == nil && filter.Offset > 0 {
		opts.SetSkip(int64(filter.Offset))
	}

	cur, err := r.col.Find(ctx, findQuery, opts)
	if err != nil {
		return nil, 0, 0, err
	}
	defer cur.Close(ctx)

	var out []*Submission
	for cur.Next(ctx) {
		var sub Submission
		if err := cur.Decode(&sub); err != nil {
			return nil, 0, 0, err
		}
		out = append(out, &sub)
	}
	return out, pendingCount, total, cur.Err()
}

func (r *MongoRepository) TransitionFromPending(
	ctx context.Context,
	id, newStatus, reviewerID, reviewNote, resultingEntityID string,
	reviewedAt time.Time,
) (*Submission, error) {
	var updated Submission
	err := r.col.FindOneAndUpdate(
		ctx,
		bson.M{"_id": id, "status": StatusPending},
		bson.M{"$set": bson.M{
			"status":              newStatus,
			"reviewed_by":         reviewerID,
			"reviewed_at":         reviewedAt,
			"review_note":         reviewNote,
			"resulting_entity_id": resultingEntityID,
			"updated_at":          reviewedAt,
		}},
		options.FindOneAndUpdate().SetReturnDocument(options.After),
	).Decode(&updated)
	if errors.Is(err, mongo.ErrNoDocuments) {
		// Distinguish not-found vs already-processed.
		if _, getErr := r.GetByID(ctx, id); errors.Is(getErr, ErrNotFound) {
			return nil, ErrNotFound
		}
		return nil, ErrAlreadyProcessed
	}
	return &updated, err
}

func (r *MongoRepository) SetResultingEntityID(ctx context.Context, id, resultingEntityID string) error {
	_, err := r.col.UpdateOne(ctx, bson.M{"_id": id}, bson.M{"$set": bson.M{"resulting_entity_id": resultingEntityID}})
	return err
}

func (r *MongoRepository) RevertToPending(ctx context.Context, id string) error {
	_, err := r.col.UpdateOne(ctx, bson.M{"_id": id}, bson.M{
		"$set":   bson.M{"status": StatusPending, "updated_at": time.Now().UTC()},
		"$unset": bson.M{"reviewed_by": "", "reviewed_at": "", "review_note": "", "resulting_entity_id": ""},
	})
	return err
}

// MemoryRepository implements Repository in memory for tests.
type MemoryRepository struct {
	mu   sync.RWMutex
	docs map[string]*Submission
}

func NewMemoryRepository() *MemoryRepository {
	return &MemoryRepository{docs: make(map[string]*Submission)}
}

func (r *MemoryRepository) Create(_ context.Context, sub *Submission) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	cp := *sub
	r.docs[cp.ID] = &cp
	return nil
}

func (r *MemoryRepository) GetByID(_ context.Context, id string) (*Submission, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	sub, ok := r.docs[id]
	if !ok {
		return nil, ErrNotFound
	}
	cp := *sub
	return &cp, nil
}

func (r *MemoryRepository) List(_ context.Context, filter ListFilter) ([]*Submission, int64, int64, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	var matched []*Submission
	var pendingCount int64
	for _, sub := range r.docs {
		if sub.Status == StatusPending {
			pendingCount++
		}
		if filter.Status != "" && filter.Status != "UNSPECIFIED" && sub.Status != filter.Status {
			continue
		}
		if filter.Type != "" && filter.Type != "UNSPECIFIED" && sub.Type != filter.Type {
			continue
		}
		if filter.Province != "" && filter.Province != "UNSPECIFIED" && sub.Province != filter.Province {
			continue
		}
		cp := *sub
		matched = append(matched, &cp)
	}
	sort.Slice(matched, func(i, j int) bool {
		if matched[i].CreatedAt.Equal(matched[j].CreatedAt) {
			return matched[i].ID > matched[j].ID
		}
		return matched[i].CreatedAt.After(matched[j].CreatedAt)
	})

	total := int64(len(matched))
	if filter.CursorCreatedAt != nil && filter.CursorID != "" {
		filtered := matched[:0]
		for _, item := range matched {
			if item.CreatedAt.Before(*filter.CursorCreatedAt) ||
				(item.CreatedAt.Equal(*filter.CursorCreatedAt) && item.ID < filter.CursorID) {
				filtered = append(filtered, item)
			}
		}
		matched = filtered
	} else if filter.Offset > 0 {
		if filter.Offset >= len(matched) {
			return []*Submission{}, pendingCount, total, nil
		}
		matched = matched[filter.Offset:]
	}
	if filter.PageSize > 0 && len(matched) > filter.PageSize {
		matched = matched[:filter.PageSize]
	}
	return matched, pendingCount, total, nil
}

func (r *MemoryRepository) TransitionFromPending(
	_ context.Context,
	id, newStatus, reviewerID, reviewNote, resultingEntityID string,
	reviewedAt time.Time,
) (*Submission, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	sub, ok := r.docs[id]
	if !ok {
		return nil, ErrNotFound
	}
	if sub.Status != StatusPending {
		return nil, ErrAlreadyProcessed
	}
	sub.Status = newStatus
	sub.ReviewedBy = reviewerID
	t := reviewedAt
	sub.ReviewedAt = &t
	sub.ReviewNote = reviewNote
	sub.ResultingEntityID = resultingEntityID
	sub.UpdatedAt = t
	cp := *sub
	return &cp, nil
}

func (r *MemoryRepository) SetResultingEntityID(_ context.Context, id, resultingEntityID string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if sub, ok := r.docs[id]; ok {
		sub.ResultingEntityID = resultingEntityID
	}
	return nil
}

func (r *MemoryRepository) RevertToPending(_ context.Context, id string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if sub, ok := r.docs[id]; ok {
		sub.Status = StatusPending
		sub.ReviewedBy = ""
		sub.ReviewedAt = nil
		sub.ReviewNote = ""
		sub.ResultingEntityID = ""
		sub.UpdatedAt = time.Now().UTC()
	}
	return nil
}
