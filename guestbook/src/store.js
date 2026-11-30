export const RATE_LIMITS = Object.freeze({ perVisitorPerHour: 3, totalPerDay: 200 });

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Returns a hex SHA-256 digest of the visitor's IP, salted and rotated daily so raw IPs are never stored.
 */
export async function visitorHash(salt, ip, now) {
  const day = now.toISOString().slice(0, 10);
  const bytes = new TextEncoder().encode(`${salt}|${day}|${ip}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Inserts a pending entry unless a rate limit is reached; returns `{ ok: true, id }` or `{ ok: false, limit }`.
 */
export async function addEntry(db, { name, note, ipHash, userAgent, now }) {
  const createdAt = now.toISOString();
  const hourAgo = new Date(now.getTime() - HOUR_MS).toISOString();
  const dayAgo = new Date(now.getTime() - DAY_MS).toISOString();
  const result = await db
    .prepare(
      `INSERT INTO entries (created_at, name, note, ip_hash, user_agent)
       SELECT ?1, ?2, ?3, ?4, ?5
       WHERE (SELECT COUNT(*) FROM entries WHERE ip_hash = ?4 AND created_at > ?6) < ?7
         AND (SELECT COUNT(*) FROM entries WHERE created_at > ?8) < ?9`,
    )
    .bind(
      createdAt,
      name,
      note,
      ipHash,
      userAgent,
      hourAgo,
      RATE_LIMITS.perVisitorPerHour,
      dayAgo,
      RATE_LIMITS.totalPerDay,
    )
    .run();
  if (result.meta.changes === 1) {
    return { ok: true, id: result.meta.last_row_id };
  }
  const visitor = await db
    .prepare("SELECT COUNT(*) AS n FROM entries WHERE ip_hash = ?1 AND created_at > ?2")
    .bind(ipHash, hourAgo)
    .first();
  return { ok: false, limit: visitor.n >= RATE_LIMITS.perVisitorPerHour ? "visitor" : "total" };
}

/**
 * Returns approved entries, newest first.
 */
export async function approvedEntries(db, limit = 100) {
  const { results } = await db
    .prepare("SELECT id, created_at, name, note FROM entries WHERE status = 'approved' ORDER BY created_at DESC LIMIT ?1")
    .bind(limit)
    .all();
  return results;
}

/**
 * Returns all entries for review, pending first, then newest first.
 */
export async function allEntries(db, limit = 500) {
  const { results } = await db
    .prepare(
      `SELECT id, created_at, name, note, status, user_agent FROM entries
       ORDER BY status = 'pending' DESC, created_at DESC LIMIT ?1`,
    )
    .bind(limit)
    .all();
  return results;
}

/**
 * Sets an entry's review status; returns true if the entry exists.
 */
export async function setStatus(db, id, status) {
  const result = await db.prepare("UPDATE entries SET status = ?1 WHERE id = ?2").bind(status, id).run();
  return result.meta.changes === 1;
}

/**
 * Deletes an entry; returns true if the entry existed.
 */
export async function deleteEntry(db, id) {
  const result = await db.prepare("DELETE FROM entries WHERE id = ?1").bind(id).run();
  return result.meta.changes === 1;
}
