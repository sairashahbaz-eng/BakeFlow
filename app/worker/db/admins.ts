export interface AdminRecord {
  id: string;
  user_id: string;
  created_at: string;
}

/** Check whether a Better Auth user ID has an entry in the admins table. */
export async function isAdminUser(db: D1Database, userId: string): Promise<boolean> {
  const row = await db
    .prepare("SELECT id FROM admins WHERE user_id = ? LIMIT 1")
    .bind(userId)
    .first<{ id: string }>();
  return row !== null;
}

/** Return aggregate non-PII user and admin counts for the admin summary endpoint. */
export async function getAdminUserCounts(
  db: D1Database
): Promise<{ usersCount: number; adminsCount: number }> {
  const [usersRow, adminsRow] = await Promise.all([
    db.prepare('SELECT COUNT(*) AS count FROM "user"').first<{ count: number }>(),
    db.prepare("SELECT COUNT(*) AS count FROM admins").first<{ count: number }>(),
  ]);

  return {
    usersCount: Number(usersRow?.count ?? 0),
    adminsCount: Number(adminsRow?.count ?? 0),
  };
}
