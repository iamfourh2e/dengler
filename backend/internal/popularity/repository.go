package popularity

import (
	"context"
	"slices"
	"sync"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

// UserRating stores a single user's 1..5 star rating for a checkpoint.
type UserRating struct {
	UserID string `bson:"user_id" json:"-"`
	Score  int    `bson:"score" json:"score"`
}

// Engagement tracks popularity counters, likes, and star ratings for a checkpoint.
type Engagement struct {
	CheckpointID  string       `bson:"_id" json:"checkpoint_id"`
	ViewCount     int64        `bson:"view_count" json:"view_count"`
	LikeCount     int64        `bson:"like_count" json:"like_count"`
	NavStartCount int64        `bson:"nav_start_count" json:"nav_start_count"`
	RatingSum     int64        `bson:"rating_sum" json:"rating_sum"`
	RatingCount   int64        `bson:"rating_count" json:"rating_count"`
	LikedUserIDs  []string     `bson:"liked_user_ids,omitempty" json:"-"`
	UserRatings   []UserRating `bson:"user_ratings,omitempty" json:"-"`
	UpdatedAt     time.Time    `bson:"updated_at" json:"updated_at"`
}

// AverageRating returns the rounded 0..5 average star rating.
func (e *Engagement) AverageRating() float64 {
	if e == nil || e.RatingCount <= 0 {
		return 0
	}
	return float64(int64(float64(e.RatingSum)/float64(e.RatingCount)*10+0.5)) / 10
}

// UserScore returns the given user's rating (1..5) or 0 if not rated.
func (e *Engagement) UserScore(userID string) int {
	if e == nil || userID == "" {
		return 0
	}
	for _, r := range e.UserRatings {
		if r.UserID == userID {
			return r.Score
		}
	}
	return 0
}

// Repository stores and updates checkpoint popularity engagement.
type Repository interface {
	GetMap(ctx context.Context, checkpointIDs []string) (map[string]*Engagement, error)
	IncrementView(ctx context.Context, checkpointID string) (*Engagement, error)
	IncrementNavStart(ctx context.Context, checkpointID string) (*Engagement, error)
	ToggleLike(ctx context.Context, checkpointID, userID string) (bool, *Engagement, error)
	SetRating(ctx context.Context, checkpointID, userID string, score int) (*Engagement, error)
}

// MongoRepository persists checkpoint engagement in MongoDB.
type MongoRepository struct {
	col *mongo.Collection
}

// NewMongoRepository creates a MongoDB-backed popularity repository.
func NewMongoRepository(db *mongo.Database) *MongoRepository {
	return &MongoRepository{col: db.Collection("checkpoint_engagement")}
}

func (r *MongoRepository) GetMap(ctx context.Context, checkpointIDs []string) (map[string]*Engagement, error) {
	out := make(map[string]*Engagement)
	if len(checkpointIDs) == 0 {
		return out, nil
	}
	cur, err := r.col.Find(ctx, bson.M{"_id": bson.M{"$in": checkpointIDs}})
	if err != nil {
		return nil, err
	}
	defer func() { _ = cur.Close(ctx) }()

	for cur.Next(ctx) {
		var eng Engagement
		if err := cur.Decode(&eng); err != nil {
			return nil, err
		}
		out[eng.CheckpointID] = &eng
	}
	return out, cur.Err()
}

func (r *MongoRepository) IncrementView(ctx context.Context, checkpointID string) (*Engagement, error) {
	return r.incrementField(ctx, checkpointID, "view_count")
}

func (r *MongoRepository) IncrementNavStart(ctx context.Context, checkpointID string) (*Engagement, error) {
	return r.incrementField(ctx, checkpointID, "nav_start_count")
}

func (r *MongoRepository) incrementField(ctx context.Context, checkpointID, field string) (*Engagement, error) {
	now := time.Now().UTC()
	opts := options.FindOneAndUpdate().
		SetUpsert(true).
		SetReturnDocument(options.After)
	update := bson.M{
		"$inc":         bson.M{field: 1},
		"$set":         bson.M{"updated_at": now},
		"$setOnInsert": bson.M{"_id": checkpointID},
	}
	var eng Engagement
	if err := r.col.FindOneAndUpdate(ctx, bson.M{"_id": checkpointID}, update, opts).Decode(&eng); err != nil {
		return nil, err
	}
	return &eng, nil
}

func (r *MongoRepository) ToggleLike(ctx context.Context, checkpointID, userID string) (bool, *Engagement, error) {
	now := time.Now().UTC()
	opts := options.FindOneAndUpdate().SetReturnDocument(options.After)

	// Atomically unlike if the user already liked this checkpoint.
	var updated Engagement
	err := r.col.FindOneAndUpdate(
		ctx,
		bson.M{"_id": checkpointID, "liked_user_ids": userID},
		bson.M{
			"$pull": bson.M{"liked_user_ids": userID},
			"$inc":  bson.M{"like_count": -1},
			"$set":  bson.M{"updated_at": now},
		},
		opts,
	).Decode(&updated)
	if err == nil {
		if updated.LikeCount < 0 {
			updated.LikeCount = 0
		}
		return false, &updated, nil
	}
	if err != mongo.ErrNoDocuments {
		return false, nil, err
	}

	// Atomically like only if userID is not already in liked_user_ids (prevents race-condition inflation).
	err = r.col.FindOneAndUpdate(
		ctx,
		bson.M{"_id": checkpointID, "liked_user_ids": bson.M{"$ne": userID}},
		bson.M{
			"$addToSet":    bson.M{"liked_user_ids": userID},
			"$inc":         bson.M{"like_count": 1},
			"$set":         bson.M{"updated_at": now},
			"$setOnInsert": bson.M{"_id": checkpointID},
		},
		options.FindOneAndUpdate().SetUpsert(true).SetReturnDocument(options.After),
	).Decode(&updated)
	if err == nil {
		return true, &updated, nil
	}
	// If a concurrent like won the race on upsert (duplicate key), read current state.
	if mongo.IsDuplicateKeyError(err) {
		if findErr := r.col.FindOne(ctx, bson.M{"_id": checkpointID}).Decode(&updated); findErr == nil {
			return slices.Contains(updated.LikedUserIDs, userID), &updated, nil
		}
	}
	return false, nil, err
}

func (r *MongoRepository) SetRating(ctx context.Context, checkpointID, userID string, score int) (*Engagement, error) {
	now := time.Now().UTC()
	opts := options.FindOneAndUpdate().SetReturnDocument(options.After)

	var existing Engagement
	prevScore := 0
	if err := r.col.FindOne(ctx, bson.M{"_id": checkpointID}).Decode(&existing); err == nil {
		prevScore = existing.UserScore(userID)
	}

	var updated Engagement
	if prevScore > 0 {
		delta := score - prevScore
		err := r.col.FindOneAndUpdate(
			ctx,
			bson.M{"_id": checkpointID, "user_ratings.user_id": userID},
			bson.M{
				"$set": bson.M{"user_ratings.$.score": score, "updated_at": now},
				"$inc": bson.M{"rating_sum": delta},
			},
			opts,
		).Decode(&updated)
		if err != nil {
			return nil, err
		}
		return &updated, nil
	}

	err := r.col.FindOneAndUpdate(
		ctx,
		bson.M{"_id": checkpointID, "user_ratings.user_id": bson.M{"$ne": userID}},
		bson.M{
			"$push":        bson.M{"user_ratings": UserRating{UserID: userID, Score: score}},
			"$inc":         bson.M{"rating_sum": score, "rating_count": 1},
			"$set":         bson.M{"updated_at": now},
			"$setOnInsert": bson.M{"_id": checkpointID},
		},
		options.FindOneAndUpdate().SetUpsert(true).SetReturnDocument(options.After),
	).Decode(&updated)
	if err != nil {
		return nil, err
	}
	return &updated, nil
}

// MemoryRepository stores checkpoint engagement in memory for tests/fallback.
type MemoryRepository struct {
	mu    sync.RWMutex
	items map[string]*Engagement
}

// NewMemoryRepository creates an in-memory popularity repository.
func NewMemoryRepository() *MemoryRepository {
	return &MemoryRepository{items: make(map[string]*Engagement)}
}

func (r *MemoryRepository) GetMap(_ context.Context, checkpointIDs []string) (map[string]*Engagement, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	out := make(map[string]*Engagement, len(checkpointIDs))
	for _, id := range checkpointIDs {
		if eng, ok := r.items[id]; ok {
			cp := *eng
			cp.LikedUserIDs = append([]string(nil), eng.LikedUserIDs...)
			cp.UserRatings = append([]UserRating(nil), eng.UserRatings...)
			out[id] = &cp
		}
	}
	return out, nil
}

func (r *MemoryRepository) IncrementView(_ context.Context, checkpointID string) (*Engagement, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	eng := r.getOrCreateLocked(checkpointID)
	eng.ViewCount++
	eng.UpdatedAt = time.Now().UTC()
	cp := *eng
	return &cp, nil
}

func (r *MemoryRepository) IncrementNavStart(_ context.Context, checkpointID string) (*Engagement, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	eng := r.getOrCreateLocked(checkpointID)
	eng.NavStartCount++
	eng.UpdatedAt = time.Now().UTC()
	cp := *eng
	return &cp, nil
}

func (r *MemoryRepository) ToggleLike(_ context.Context, checkpointID, userID string) (bool, *Engagement, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	eng := r.getOrCreateLocked(checkpointID)
	idx := slices.Index(eng.LikedUserIDs, userID)
	liked := false
	if idx >= 0 {
		eng.LikedUserIDs = append(eng.LikedUserIDs[:idx], eng.LikedUserIDs[idx+1:]...)
		if eng.LikeCount > 0 {
			eng.LikeCount--
		}
	} else {
		eng.LikedUserIDs = append(eng.LikedUserIDs, userID)
		eng.LikeCount++
		liked = true
	}
	eng.UpdatedAt = time.Now().UTC()
	cp := *eng
	cp.LikedUserIDs = append([]string(nil), eng.LikedUserIDs...)
	cp.UserRatings = append([]UserRating(nil), eng.UserRatings...)
	return liked, &cp, nil
}

func (r *MemoryRepository) SetRating(_ context.Context, checkpointID, userID string, score int) (*Engagement, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	eng := r.getOrCreateLocked(checkpointID)
	updatedExisting := false
	for i := range eng.UserRatings {
		if eng.UserRatings[i].UserID == userID {
			delta := score - eng.UserRatings[i].Score
			eng.UserRatings[i].Score = score
			eng.RatingSum += int64(delta)
			updatedExisting = true
			break
		}
	}
	if !updatedExisting {
		eng.UserRatings = append(eng.UserRatings, UserRating{UserID: userID, Score: score})
		eng.RatingSum += int64(score)
		eng.RatingCount++
	}
	eng.UpdatedAt = time.Now().UTC()
	cp := *eng
	cp.LikedUserIDs = append([]string(nil), eng.LikedUserIDs...)
	cp.UserRatings = append([]UserRating(nil), eng.UserRatings...)
	return &cp, nil
}

func (r *MemoryRepository) getOrCreateLocked(checkpointID string) *Engagement {
	if eng, ok := r.items[checkpointID]; ok {
		return eng
	}
	eng := &Engagement{
		CheckpointID: checkpointID,
		UpdatedAt:    time.Now().UTC(),
	}
	r.items[checkpointID] = eng
	return eng
}
