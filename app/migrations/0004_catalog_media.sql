-- Phase 04: Catalog, delivery areas, R2 media metadata, and database integrity constraints

CREATE TABLE IF NOT EXISTS media (
  id TEXT PRIMARY KEY NOT NULL,
  bakery_id TEXT NOT NULL REFERENCES bakeries(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('logo', 'banner', 'product', 'gallery', 'custom_request', 'payment_proof')),
  object_key TEXT NOT NULL UNIQUE,
  mime TEXT NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp')),
  bytes INTEGER NOT NULL CHECK (bytes > 0 AND bytes <= 3145728),
  caption TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (bakery_id, id),
  UNIQUE (bakery_id, id, kind)
);

CREATE INDEX IF NOT EXISTS media_bakery_kind_idx ON media (bakery_id, kind, created_at);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY NOT NULL,
  bakery_id TEXT NOT NULL REFERENCES bakeries(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (bakery_id, id),
  UNIQUE (bakery_id, name)
);

CREATE UNIQUE INDEX IF NOT EXISTS categories_bakery_name_nocase_idx
  ON categories (bakery_id, LOWER(name));

CREATE TABLE IF NOT EXISTS areas (
  id TEXT PRIMARY KEY NOT NULL,
  bakery_id TEXT NOT NULL REFERENCES bakeries(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  fee INTEGER NOT NULL CHECK (fee >= 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (bakery_id, id),
  UNIQUE (bakery_id, name)
);

CREATE UNIQUE INDEX IF NOT EXISTS areas_bakery_name_nocase_idx
  ON areas (bakery_id, LOWER(name));

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY NOT NULL,
  bakery_id TEXT NOT NULL REFERENCES bakeries(id) ON DELETE CASCADE,
  category_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0, 1)),
  image_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (bakery_id, id),
  FOREIGN KEY (bakery_id, category_id) REFERENCES categories(bakery_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (bakery_id, image_id) REFERENCES media(bakery_id, id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS products_bakery_active_idx ON products (bakery_id, active);

CREATE TABLE IF NOT EXISTS variants (
  id TEXT PRIMARY KEY NOT NULL,
  bakery_id TEXT NOT NULL REFERENCES bakeries(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  label TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price > 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (bakery_id, id),
  FOREIGN KEY (bakery_id, product_id) REFERENCES products(bakery_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS variants_product_active_idx ON variants (bakery_id, product_id, active);

-- Reject non-product or foreign media attached to products
CREATE TRIGGER IF NOT EXISTS products_media_kind_insert
BEFORE INSERT ON products
FOR EACH ROW
WHEN NEW.image_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'INVALID_PRODUCT_MEDIA')
  WHERE NOT EXISTS (
    SELECT 1 FROM media m
    WHERE m.id = NEW.image_id
      AND m.bakery_id = NEW.bakery_id
      AND m.kind = 'product'
  );
END;

CREATE TRIGGER IF NOT EXISTS products_media_kind_update
BEFORE UPDATE OF image_id ON products
FOR EACH ROW
WHEN NEW.image_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'INVALID_PRODUCT_MEDIA')
  WHERE NOT EXISTS (
    SELECT 1 FROM media m
    WHERE m.id = NEW.image_id
      AND m.bakery_id = NEW.bakery_id
      AND m.kind = 'product'
  );
END;

-- Reject wrong-kind or foreign media attached to bakery logo / banner
CREATE TRIGGER IF NOT EXISTS bakeries_logo_kind_update
BEFORE UPDATE OF logo_id ON bakeries
FOR EACH ROW
WHEN NEW.logo_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'INVALID_LOGO_MEDIA')
  WHERE NOT EXISTS (
    SELECT 1 FROM media m
    WHERE m.id = NEW.logo_id
      AND m.bakery_id = NEW.id
      AND m.kind = 'logo'
  );
END;

CREATE TRIGGER IF NOT EXISTS bakeries_banner_kind_update
BEFORE UPDATE OF banner_id ON bakeries
FOR EACH ROW
WHEN NEW.banner_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'INVALID_BANNER_MEDIA')
  WHERE NOT EXISTS (
    SELECT 1 FROM media m
    WHERE m.id = NEW.banner_id
      AND m.bakery_id = NEW.id
      AND m.kind = 'banner'
  );
END;

-- Enforce plan active product caps inside concurrent D1 writes
CREATE TRIGGER IF NOT EXISTS products_active_cap_insert
BEFORE INSERT ON products
FOR EACH ROW
WHEN NEW.active = 1
BEGIN
  SELECT RAISE(ABORT, 'PRODUCT_LIMIT_REACHED')
  WHERE (
    SELECT CASE b.plan
      WHEN 'free' THEN 5
      WHEN 'pro' THEN 30
      ELSE NULL
    END
    FROM bakeries b
    WHERE b.id = NEW.bakery_id
  ) <= (
    SELECT COUNT(*)
    FROM products p
    WHERE p.bakery_id = NEW.bakery_id AND p.active = 1
  );
END;

CREATE TRIGGER IF NOT EXISTS products_active_cap_update
BEFORE UPDATE OF active ON products
FOR EACH ROW
WHEN NEW.active = 1 AND OLD.active = 0
BEGIN
  SELECT RAISE(ABORT, 'PRODUCT_LIMIT_REACHED')
  WHERE (
    SELECT CASE b.plan
      WHEN 'free' THEN 5
      WHEN 'pro' THEN 30
      ELSE NULL
    END
    FROM bakeries b
    WHERE b.id = NEW.bakery_id
  ) <= (
    SELECT COUNT(*)
    FROM products p
    WHERE p.bakery_id = NEW.bakery_id AND p.active = 1
  );
END;
