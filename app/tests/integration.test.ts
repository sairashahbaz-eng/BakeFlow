import { describe, expect, it } from 'vitest';
import { getTomorrowKarachiDateString } from '../shared/orders.ts';
import type { WorkerBindings } from '../worker/auth/index.ts';
import { createApp } from '../worker/index.ts';
import { createTestD1 } from './helpers/mock-d1.ts';
import { createTestR2 } from './helpers/mock-r2.ts';

function createTestEnv(db: D1Database): WorkerBindings {
  return {
    DB: db,
    MEDIA: createTestR2().bucket,
    BETTER_AUTH_SECRET: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    BETTER_AUTH_URL: 'http://localhost:5173',
  };
}

describe('Phase 11 Integration & Batch Rollback (T20)', () => {
  it('applies fresh local migrations and leaves no orphan order when a batch fails', async () => {
    const { db, sqlite } = await createTestD1();

    const now = '2026-12-17T10:00:00.000Z';
    sqlite.exec(`
      INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt)
      VALUES ('u-cocoa', 'Cocoa Owner', 'cocoa@bakeflow.local', 1, '${now}', '${now}');

      INSERT INTO bakeries (id, owner_id, slug, name, city, phone, status, published, plan, created_at, updated_at)
      VALUES ('b-cocoa', 'u-cocoa', 'cocoa-house', 'Cocoa House', 'Karachi', '03001234567', 'approved', 1, 'premium', '${now}', '${now}');

      INSERT INTO categories (id, bakery_id, name, sort_order, active, created_at)
      VALUES ('cat-1', 'b-cocoa', 'Cakes', 1, 1, '${now}');

      INSERT INTO products (id, bakery_id, category_id, name, description, active, featured, created_at, updated_at)
      VALUES ('prod-1', 'b-cocoa', 'cat-1', 'Fudge Cake', 'Rich chocolate fudge', 1, 0, '${now}', '${now}');

      INSERT INTO variants (id, bakery_id, product_id, label, price, active, created_at)
      VALUES ('var-1', 'b-cocoa', 'prod-1', '2 lb', 2800, 1, '${now}');

      INSERT INTO areas (id, bakery_id, name, fee, active, created_at)
      VALUES ('area-1', 'b-cocoa', 'Central', 250, 1, '${now}');
    `);

    const failingDb: D1Database = {
      ...db,
      prepare: (query: string) => db.prepare(query),
      batch: async (statements: D1PreparedStatement[]) => {
        const injectedFail = db.prepare(
          'INSERT INTO non_existent_table_for_t20 (id) VALUES (?)'
        ).bind('fail');
        return db.batch([...statements, injectedFail]);
      },
      exec: (query: string) => db.exec(query),
      withSession: () => failingDb,
      dump: () => db.dump(),
    } as unknown as D1Database;

    const app = createApp();
    const env = createTestEnv(failingDb);
    const tomorrow = getTomorrowKarachiDateString();

    const res = await app.fetch(
      new Request('http://localhost:5173/api/stores/cocoa-house/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': 't20-failed-batch-key',
        },
        body: JSON.stringify({
          guestName: 'T20 Guest',
          guestEmail: 't20@bakeflow.local',
          phone: '03001234567',
          items: [{ variantId: 'var-1', quantity: 1 }],
          mode: 'delivery',
          areaId: 'area-1',
          address: 'Street 1, Central',
          serviceDate: tomorrow,
          slot: '16-19',
          method: 'cod',
          expectedTotal: 3050,
        }),
      }),
      env
    );

    expect(res.status).toBe(500);

    const ordersCount = sqlite.prepare('SELECT COUNT(*) AS cnt FROM orders').get() as { cnt: number };
    const itemsCount = sqlite.prepare('SELECT COUNT(*) AS cnt FROM items').get() as { cnt: number };
    const eventsCount = sqlite.prepare('SELECT COUNT(*) AS cnt FROM events').get() as { cnt: number };

    expect(ordersCount.cnt).toBe(0);
    expect(itemsCount.cnt).toBe(0);
    expect(eventsCount.cnt).toBe(0);
  });
});
