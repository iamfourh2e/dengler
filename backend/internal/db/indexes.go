package db

import (
	"context"
	"fmt"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

// EnsureIndexes creates all required MongoDB indexes idempotently on startup.
func EnsureIndexes(ctx context.Context, database *mongo.Database) error {
	// checkpoints
	cpIndexes := []mongo.IndexModel{
		{
			Keys: bson.D{
				{Key: "deleted_at", Value: 1},
				{Key: "is_published", Value: 1},
				{Key: "location", Value: "2dsphere"},
			},
			Options: options.Index().SetName("idx_cp_geo_published"),
		},
		{
			Keys: bson.D{
				{Key: "deleted_at", Value: 1},
				{Key: "is_published", Value: 1},
				{Key: "province", Value: 1},
				{Key: "category", Value: 1},
				{Key: "safety.status", Value: 1},
			},
			Options: options.Index().SetName("idx_cp_filter"),
		},
		{
			Keys: bson.D{
				{Key: "deleted_at", Value: 1},
				{Key: "updated_at", Value: -1},
				{Key: "_id", Value: -1},
			},
			Options: options.Index().SetName("idx_cp_updated_id"),
		},
		{
			Keys: bson.D{{Key: "slug", Value: 1}},
			Options: options.Index().
				SetName("idx_cp_slug_unique_active").
				SetUnique(true).
				SetPartialFilterExpression(bson.D{{Key: "deleted_at", Value: bson.M{"$type": "null"}}}),
		},
	}
	if _, err := database.Collection("checkpoints").Indexes().CreateMany(ctx, cpIndexes); err != nil {
		return fmt.Errorf("create checkpoints indexes: %w", err)
	}

	// safety_zones
	szIndexes := []mongo.IndexModel{
		{
			Keys: bson.D{
				{Key: "deleted_at", Value: 1},
				{Key: "is_active", Value: 1},
				{Key: "center", Value: "2dsphere"},
			},
			Options: options.Index().SetName("idx_sz_geo_active"),
		},
		{
			Keys: bson.D{
				{Key: "deleted_at", Value: 1},
				{Key: "is_active", Value: 1},
				{Key: "province", Value: 1},
				{Key: "level", Value: 1},
				{Key: "valid_until", Value: 1},
			},
			Options: options.Index().SetName("idx_sz_filter"),
		},
	}
	if _, err := database.Collection("safety_zones").Indexes().CreateMany(ctx, szIndexes); err != nil {
		return fmt.Errorf("create safety_zones indexes: %w", err)
	}

	// submissions
	subIndexes := []mongo.IndexModel{
		{
			Keys: bson.D{
				{Key: "status", Value: 1},
				{Key: "created_at", Value: -1},
			},
			Options: options.Index().SetName("idx_sub_status_created"),
		},
		{
			Keys: bson.D{
				{Key: "status", Value: 1},
				{Key: "created_at", Value: -1},
				{Key: "_id", Value: -1},
			},
			Options: options.Index().SetName("idx_sub_status_created_id"),
		},
		{
			Keys: bson.D{
				{Key: "created_at", Value: -1},
				{Key: "_id", Value: -1},
			},
			Options: options.Index().SetName("idx_sub_created_id"),
		},
		{
			Keys: bson.D{
				{Key: "province", Value: 1},
				{Key: "status", Value: 1},
				{Key: "created_at", Value: -1},
				{Key: "_id", Value: -1},
			},
			Options: options.Index().SetName("idx_sub_prov_status_created_id"),
		},
		{
			Keys: bson.D{
				{Key: "target_id", Value: 1},
				{Key: "status", Value: 1},
			},
			Options: options.Index().SetName("idx_sub_target_status"),
		},
	}
	if _, err := database.Collection("submissions").Indexes().CreateMany(ctx, subIndexes); err != nil {
		return fmt.Errorf("create submissions indexes: %w", err)
	}

	// users
	userIndexes := []mongo.IndexModel{
		{
			Keys:    bson.D{{Key: "email", Value: 1}},
			Options: options.Index().SetName("idx_users_email_unique").SetUnique(true),
		},
		{
			Keys:    bson.D{{Key: "google_sub", Value: 1}},
			Options: options.Index().SetName("idx_users_google_sub_sparse").SetUnique(true).SetSparse(true),
		},
	}
	if _, err := database.Collection("users").Indexes().CreateMany(ctx, userIndexes); err != nil {
		return fmt.Errorf("create users indexes: %w", err)
	}

	// sessions (TTL on expires_at)
	sessIndexes := []mongo.IndexModel{
		{
			Keys:    bson.D{{Key: "token_hash", Value: 1}},
			Options: options.Index().SetName("idx_sessions_token_hash").SetUnique(true),
		},
		{
			Keys:    bson.D{{Key: "expires_at", Value: 1}},
			Options: options.Index().SetName("idx_sessions_ttl").SetExpireAfterSeconds(0),
		},
	}
	if _, err := database.Collection("sessions").Indexes().CreateMany(ctx, sessIndexes); err != nil {
		return fmt.Errorf("create sessions indexes: %w", err)
	}

	// bookmarks
	bmIndexes := []mongo.IndexModel{
		{
			Keys: bson.D{
				{Key: "user_id", Value: 1},
				{Key: "checkpoint_id", Value: 1},
			},
			Options: options.Index().SetName("idx_bookmarks_user_cp_unique").SetUnique(true),
		},
	}
	if _, err := database.Collection("bookmarks").Indexes().CreateMany(ctx, bmIndexes); err != nil {
		return fmt.Errorf("create bookmarks indexes: %w", err)
	}

	// user_checkpoints (private per-user map checkpoints)
	ucIndexes := []mongo.IndexModel{
		{
			Keys: bson.D{
				{Key: "user_id", Value: 1},
				{Key: "client_id", Value: 1},
			},
			Options: options.Index().SetName("idx_user_cp_user_client_unique").SetUnique(true),
		},
		{
			Keys: bson.D{
				{Key: "user_id", Value: 1},
				{Key: "deleted_at", Value: 1},
				{Key: "location", Value: "2dsphere"},
			},
			Options: options.Index().SetName("idx_user_cp_geo_active"),
		},
		{
			Keys: bson.D{
				{Key: "user_id", Value: 1},
				{Key: "updated_at", Value: 1},
				{Key: "_id", Value: 1},
			},
			Options: options.Index().SetName("idx_user_cp_updated"),
		},
	}
	if _, err := database.Collection("user_checkpoints").Indexes().CreateMany(ctx, ucIndexes); err != nil {
		return fmt.Errorf("create user_checkpoints indexes: %w", err)
	}

	return nil
}
