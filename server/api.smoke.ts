// Run against a test API with ABSA_ENABLED=false; removes only the fixtures it creates.
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
const base = process.env.SMOKE_API_URL || 'http://127.0.0.1:3011';
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 5000 });
const visitorId = randomUUID();
const token = process.env.SMOKE_ACCESS_TOKEN;
const auth: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
let reviewId: string | undefined;
async function request(path: string, method = 'GET', body?: unknown) {
  const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...auth }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000) });
  assert.ok(response.ok, `${method} ${path}: HTTP ${response.status}`);
  return response.json();
}
try {
  assert.equal((await request('/api/health')).ok, true);
  const before = await request(`/api/community?visitorId=${visitorId}`);
  assert.ok(before.restaurants.length > 0);
  if (!token) {
    assert.equal((await fetch(base + '/api/reviews', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 401);
    assert.equal((await fetch(base + '/api/me/reviews')).status, 401);
    console.log('PASS: public catalog and unauthorized review/history rejection. Set SMOKE_ACCESS_TOKEN to check authenticated writes.');
  } else {
  const restaurant = before.restaurants[0];
  const review = await request('/api/reviews', 'POST', { restaurantId: restaurant.id, authorName: 'Integration smoke test', content: 'Bài kiểm tra tích hợp tự động, sẽ được xóa ngay.', photos: [], visitDate: '2026-12-03' });
  reviewId = review.id;
  assert.equal(review.rating, null);
  assert.equal(review.ratingsBreakdown, null);
  const saved = (await pool.query('SELECT rating, content FROM reviews WHERE id = $1', [reviewId])).rows[0];
  assert.equal(saved.rating, null);
  assert.equal(saved.content, review.content);
  assert.equal((await request(`/api/reviews/${reviewId}/helpful`, 'POST')).helpfulCount, 1);
  const ownHistory = await request(`/api/me/reviews?userId=${randomUUID()}`);
  assert.ok(ownHistory.reviews.some((r: any) => r.id === reviewId), 'history uses authenticated account, not query userId');
  await request(`/api/bookmarks/${restaurant.id}`, 'PUT', { visitorId, bookmarked: true });
  const analysis = { analyzedAt: new Date().toISOString(), byAspect: { food: { sentiment: 'positive', confidence: 0.9 } } };
  await pool.query('UPDATE reviews SET absa_analysis = $2 WHERE id = $1', [reviewId, JSON.stringify(analysis)]);
  const after = await request(`/api/community?visitorId=${visitorId}`);
  assert.deepEqual(after.reviews.find((r: any) => r.id === reviewId).absaAnalysis, analysis);
  assert.ok(after.bookmarkedIds.includes(restaurant.id));
  assert.equal(after.restaurants.find((r: any) => r.id === restaurant.id).reviewCount, restaurant.reviewCount + 1);
  assert.equal((await fetch(base + '/api/reviews', { method: 'POST', headers: { 'Content-Type': 'application/json', ...auth }, body: '{}' })).status, 400);
  console.log('PASS: health, catalog, text-only review persistence, helpful vote, bookmarks, counts, persisted ABSA fixture, invalid payload.');
  }
} finally {
  if (reviewId) await pool.query('DELETE FROM reviews WHERE id = $1', [reviewId]);
  await pool.query('DELETE FROM bookmarks WHERE visitor_id = $1', [visitorId]);
  await pool.end();
}
