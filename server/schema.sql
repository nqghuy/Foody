CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  restaurant_id TEXT NOT NULL,
  restaurant_name TEXT,
  author_name TEXT NOT NULL,
  author_title TEXT,
  rating NUMERIC(3, 1) NOT NULL CHECK (rating BETWEEN 1 AND 10),
  ratings_breakdown JSONB NOT NULL,
  content TEXT NOT NULL,
  photos TEXT[] NOT NULL DEFAULT '{}',
  visit_date DATE NOT NULL,
  helpful_count INTEGER NOT NULL DEFAULT 0 CHECK (helpful_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS reviews_restaurant_created_idx
  ON reviews (restaurant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS bookmarks (
  visitor_id UUID NOT NULL,
  restaurant_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (visitor_id, restaurant_id)
);

-- Upgrade the existing dev database for demo's text-only reviews.
ALTER TABLE reviews ALTER COLUMN rating DROP NOT NULL;
ALTER TABLE reviews ALTER COLUMN ratings_breakdown DROP NOT NULL;
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS absa_analysis JSONB;
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS absa_attempted_at TIMESTAMPTZ;
CREATE TABLE IF NOT EXISTS restaurants (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL
);

-- Legacy anonymous reviews remain unowned. Never infer ownership from a display name.
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS reviews_user_created_idx ON reviews(user_id, created_at DESC, id DESC) WHERE user_id IS NOT NULL;
-- Data access goes through Express using the database role; browser SDK is Auth-only.
ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE restaurants ENABLE ROW LEVEL SECURITY;
