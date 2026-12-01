package auth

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

type Repository interface {
	GetUserByID(ctx context.Context, id string) (*User, error)
	GetUserByEmail(ctx context.Context, email string) (*User, error)
	GetUserByGoogleSub(ctx context.Context, sub string) (*User, error)
	ListUsers(ctx context.Context) ([]*User, error)
	UpsertUser(ctx context.Context, user *User) (*User, error)
	CreateSession(ctx context.Context, sess *Session) error
	GetSessionByTokenHash(ctx context.Context, tokenHash string) (*Session, error)
	RevokeSession(ctx context.Context, tokenHash string) error
}

// MongoRepository implements Repository backed by MongoDB.
type MongoRepository struct {
	users    *mongo.Collection
	sessions *mongo.Collection
}

func NewMongoRepository(database *mongo.Database) *MongoRepository {
	return &MongoRepository{
		users:    database.Collection("users"),
		sessions: database.Collection("sessions"),
	}
}

func (r *MongoRepository) GetUserByID(ctx context.Context, id string) (*User, error) {
	var u User
	err := r.users.FindOne(ctx, bson.M{"_id": id}).Decode(&u)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return nil, ErrUserNotFound
	}
	return &u, err
}

func (r *MongoRepository) GetUserByEmail(ctx context.Context, email string) (*User, error) {
	var u User
	err := r.users.FindOne(ctx, bson.M{"email": strings.ToLower(strings.TrimSpace(email))}).Decode(&u)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return nil, ErrUserNotFound
	}
	return &u, err
}

func (r *MongoRepository) GetUserByGoogleSub(ctx context.Context, sub string) (*User, error) {
	var u User
	err := r.users.FindOne(ctx, bson.M{"google_sub": sub}).Decode(&u)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return nil, ErrUserNotFound
	}
	return &u, err
}

func (r *MongoRepository) ListUsers(ctx context.Context) ([]*User, error) {
	opts := options.Find().SetSort(bson.D{{Key: "created_at", Value: -1}}).SetLimit(500)
	cur, err := r.users.Find(ctx, bson.M{}, opts)
	if err != nil {
		return nil, err
	}
	defer func() { _ = cur.Close(ctx) }()

	var out []*User
	for cur.Next(ctx) {
		var u User
		if err := cur.Decode(&u); err != nil {
			return nil, err
		}
		out = append(out, &u)
	}
	return out, cur.Err()
}

func (r *MongoRepository) UpsertUser(ctx context.Context, user *User) (*User, error) {
	now := time.Now().UTC()
	user.Email = strings.ToLower(strings.TrimSpace(user.Email))
	if user.ID == "" {
		user.ID = uuid.NewString()
		user.CreatedAt = now
	}
	user.UpdatedAt = now

	_, err := r.users.ReplaceOne(ctx, bson.M{"_id": user.ID}, user, options.Replace().SetUpsert(true))
	if err != nil {
		return nil, err
	}
	return user, nil
}

func (r *MongoRepository) CreateSession(ctx context.Context, sess *Session) error {
	if sess.ID == "" {
		sess.ID = uuid.NewString()
	}
	_, err := r.sessions.InsertOne(ctx, sess)
	return err
}

func (r *MongoRepository) GetSessionByTokenHash(ctx context.Context, tokenHash string) (*Session, error) {
	var s Session
	err := r.sessions.FindOne(ctx, bson.M{"token_hash": tokenHash}).Decode(&s)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return nil, ErrSessionRevoked
	}
	return &s, err
}

func (r *MongoRepository) RevokeSession(ctx context.Context, tokenHash string) error {
	now := time.Now().UTC()
	_, err := r.sessions.UpdateOne(ctx,
		bson.M{"token_hash": tokenHash},
		bson.M{"$set": bson.M{"revoked_at": now}},
	)
	return err
}

// MemoryRepository implements Repository in memory for deterministic unit/integration tests.
type MemoryRepository struct {
	mu       sync.RWMutex
	users    map[string]*User
	sessions map[string]*Session
}

func NewMemoryRepository() *MemoryRepository {
	return &MemoryRepository{
		users:    make(map[string]*User),
		sessions: make(map[string]*Session),
	}
}

func (r *MemoryRepository) GetUserByID(_ context.Context, id string) (*User, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	u, ok := r.users[id]
	if !ok {
		return nil, ErrUserNotFound
	}
	cp := *u
	return &cp, nil
}

func (r *MemoryRepository) GetUserByEmail(_ context.Context, email string) (*User, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	norm := strings.ToLower(strings.TrimSpace(email))
	for _, u := range r.users {
		if u.Email == norm {
			cp := *u
			return &cp, nil
		}
	}
	return nil, ErrUserNotFound
}

func (r *MemoryRepository) GetUserByGoogleSub(_ context.Context, sub string) (*User, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	for _, u := range r.users {
		if u.GoogleSub != "" && u.GoogleSub == sub {
			cp := *u
			return &cp, nil
		}
	}
	return nil, ErrUserNotFound
}

func (r *MemoryRepository) ListUsers(_ context.Context) ([]*User, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	out := make([]*User, 0, len(r.users))
	for _, u := range r.users {
		cp := *u
		out = append(out, &cp)
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].CreatedAt.After(out[j].CreatedAt)
	})
	return out, nil
}

func (r *MemoryRepository) UpsertUser(_ context.Context, user *User) (*User, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	now := time.Now().UTC()
	cp := *user
	cp.Email = strings.ToLower(strings.TrimSpace(cp.Email))
	if cp.ID == "" {
		cp.ID = uuid.NewString()
		cp.CreatedAt = now
	}
	cp.UpdatedAt = now
	r.users[cp.ID] = &cp
	out := cp
	return &out, nil
}

func (r *MemoryRepository) CreateSession(_ context.Context, sess *Session) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	cp := *sess
	if cp.ID == "" {
		cp.ID = uuid.NewString()
	}
	r.sessions[cp.TokenHash] = &cp
	return nil
}

func (r *MemoryRepository) GetSessionByTokenHash(_ context.Context, tokenHash string) (*Session, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	s, ok := r.sessions[tokenHash]
	if !ok {
		return nil, ErrSessionRevoked
	}
	cp := *s
	return &cp, nil
}

func (r *MemoryRepository) RevokeSession(_ context.Context, tokenHash string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if s, ok := r.sessions[tokenHash]; ok {
		now := time.Now().UTC()
		s.RevokedAt = &now
	}
	return nil
}
