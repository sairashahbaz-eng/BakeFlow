-- Phase 06: Orders, order item snapshots, and chronological order events

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY NOT NULL,
  bakery_id TEXT NOT NULL REFERENCES bakeries(id) ON DELETE CASCADE,
  reference TEXT NOT NULL UNIQUE,
  guest_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('delivery', 'pickup')),
  area_name TEXT,
  address TEXT,
  service_date TEXT NOT NULL,
  slot TEXT NOT NULL CHECK (slot IN ('12-15', '16-19')),
  total INTEGER NOT NULL CHECK (total > 0),
  delivery_fee INTEGER NOT NULL DEFAULT 0 CHECK (delivery_fee >= 0),
  advance INTEGER NOT NULL DEFAULT 0 CHECK (advance >= 0 AND advance <= total),
  method TEXT NOT NULL CHECK (method IN ('cod', 'transfer')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'preparing', 'ready', 'out_for_delivery', 'delivered', 'rejected', 'cancelled')),
  token_hash TEXT NOT NULL UNIQUE,
  retry_hash TEXT NOT NULL UNIQUE,
  payload_hash TEXT NOT NULL,
  delivered_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (bakery_id, id)
);

CREATE INDEX IF NOT EXISTS orders_bakery_status_date_idx
  ON orders (bakery_id, status, service_date);

CREATE INDEX IF NOT EXISTS orders_bakery_delivered_idx
  ON orders (bakery_id, delivered_at);

CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY NOT NULL,
  bakery_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  variant_id TEXT,
  label TEXT NOT NULL,
  unit_price INTEGER NOT NULL CHECK (unit_price > 0),
  qty INTEGER NOT NULL CHECK (qty >= 1 AND qty <= 10),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (bakery_id, order_id) REFERENCES orders(bakery_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS items_order_idx ON items (order_id);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY NOT NULL,
  bakery_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  status TEXT NOT NULL,
  actor TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (bakery_id, order_id) REFERENCES orders(bakery_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS events_order_occurred_idx
  ON events (order_id, occurred_at);
