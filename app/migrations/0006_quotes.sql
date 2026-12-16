-- Phase 08: Custom cake requests, quotes, and single-conversion order links

CREATE TABLE IF NOT EXISTS requests (
  id TEXT PRIMARY KEY NOT NULL,
  bakery_id TEXT NOT NULL REFERENCES bakeries(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  guest_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  occasion TEXT NOT NULL,
  weight TEXT NOT NULL,
  flavor TEXT NOT NULL,
  shape TEXT NOT NULL,
  frosting TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  budget INTEGER NOT NULL CHECK (budget >= 0),
  notes TEXT NOT NULL DEFAULT '',
  media_id TEXT,
  service_date TEXT NOT NULL,
  slot TEXT NOT NULL CHECK (slot IN ('12-15', '16-19')),
  mode TEXT NOT NULL CHECK (mode IN ('delivery', 'pickup')),
  address TEXT,
  area_id TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'rejected', 'quoted')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (bakery_id, id),
  FOREIGN KEY (bakery_id, media_id) REFERENCES media(bakery_id, id) ON DELETE SET NULL,
  FOREIGN KEY (bakery_id, area_id) REFERENCES areas(bakery_id, id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS requests_bakery_status_idx ON requests (bakery_id, status, created_at);

CREATE TABLE IF NOT EXISTS quotes (
  id TEXT PRIMARY KEY NOT NULL,
  bakery_id TEXT NOT NULL,
  request_id TEXT NOT NULL UNIQUE,
  total INTEGER NOT NULL CHECK (total > 0),
  advance INTEGER NOT NULL CHECK (advance >= 0 AND advance <= total),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'declined', 'expired', 'accepted')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (bakery_id, id),
  FOREIGN KEY (bakery_id, request_id) REFERENCES requests(bakery_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS order_quotes (
  id TEXT PRIMARY KEY NOT NULL,
  bakery_id TEXT NOT NULL,
  order_id TEXT NOT NULL UNIQUE,
  quote_id TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (bakery_id, order_id) REFERENCES orders(bakery_id, id) ON DELETE CASCADE,
  FOREIGN KEY (bakery_id, quote_id) REFERENCES quotes(bakery_id, id) ON DELETE CASCADE
);
