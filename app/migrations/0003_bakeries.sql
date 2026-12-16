-- Phase 03: Bakery stores, approval lifecycle, and independent publication flag
CREATE TABLE IF NOT EXISTS bakeries (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL UNIQUE REFERENCES "user"("id") ON DELETE CASCADE,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  phone TEXT NOT NULL,
  about TEXT NOT NULL DEFAULT '',
  faq TEXT NOT NULL DEFAULT '',
  accent TEXT NOT NULL DEFAULT '#633054',
  logo_id TEXT,
  banner_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'suspended')),
  rejection_reason TEXT,
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0, 1)),
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'pro', 'premium')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS bakeries_status_published_idx ON bakeries (status, published);
CREATE UNIQUE INDEX IF NOT EXISTS bakeries_slug_idx ON bakeries (slug);
CREATE UNIQUE INDEX IF NOT EXISTS bakeries_owner_id_idx ON bakeries (owner_id);
