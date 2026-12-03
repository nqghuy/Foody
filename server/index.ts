import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { startAbsaWorker } from './absaWorker';
import { ABSA_ASPECTS } from './absa';
import { authConfig, requireAccount, type Account } from './auth';

const { Pool } = pg;
const app = express();
const port = Number(process.env.PORT || 3001);
const connectionString = process.env.DATABASE_URL;
const pool = connectionString
  ? new Pool({ connectionString, ssl: { rejectUnauthorized: false }, max: 5, connectionTimeoutMillis: 5000 })
  : null;

pool?.on('error', error => console.error('Idle database connection failed:', error.message));

function databaseErrorMessage(error: unknown) {
  const code = (error as { code?: string })?.code;
  if (code === '42P01') return 'Database schema is missing';
  if (code === '28P01') return 'Database password is incorrect';
  return 'Database connection or query failed';
}

const refreshAbsa = pool ? startAbsaWorker(pool) : () => {};
app.use(express.json({ limit: '12mb' }));

app.get('/api/health', async (_req, res) => {
  if (!pool) return res.status(503).json({ error: 'DATABASE_URL is not configured' });
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true });
  } catch (error) {
    res.status(503).json({ error: databaseErrorMessage(error) });
  }
});

app.get('/api/auth/config', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const config = authConfig();
  res.json(config ? { configured: true, ...config } : { configured: false });
});

app.get('/api/me/reviews', requireAccount, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!pool) return res.status(503).json({ error: 'DATABASE_URL is not configured' });
  const account = res.locals.account as Account;
  const page = Number(req.query.page || 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000) return res.status(400).json({ error: 'Trang không hợp lệ.' });
  try {
    const [reviews, stats] = await Promise.all([
      pool.query(`SELECT id, restaurant_id AS "restaurantId", restaurant_name AS "restaurantName",
        author_name AS "authorName", author_title AS "authorTitle", rating::float8 AS rating,
        ratings_breakdown AS "ratingsBreakdown", absa_analysis AS "absaAnalysis", content, photos,
        to_char(visit_date, 'YYYY-MM-DD') AS "visitDate", helpful_count AS "helpfulCount",
        to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS "createdAt"
        FROM reviews WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 20 OFFSET $2`, [account.id, (page - 1) * 20]),
      pool.query('SELECT count(*)::int AS total, count(DISTINCT restaurant_id)::int AS restaurants FROM reviews WHERE user_id = $1', [account.id]),
    ]);
    res.json({ reviews: reviews.rows, ...stats.rows[0], page, pageSize: 20 });
  } catch { res.status(500).json({ error: 'Không tải được lịch sử review. Vui lòng thử lại.' }); }
});

app.get('/api/community', async (req, res) => {
  if (!pool) return res.status(503).json({ error: 'DATABASE_URL is not configured' });
  const visitorId = String(req.query.visitorId || '');
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(visitorId)) return res.status(400).json({ error: 'Invalid visitorId' });
  try {
    const [reviews, bookmarks, restaurants] = await Promise.all([
      pool.query(`SELECT id, restaurant_id AS "restaurantId", restaurant_name AS "restaurantName",
        author_name AS "authorName", author_title AS "authorTitle", rating::float8 AS rating,
        ratings_breakdown AS "ratingsBreakdown", absa_analysis AS "absaAnalysis", content, photos,
        to_char(visit_date, 'YYYY-MM-DD') AS "visitDate", helpful_count AS "helpfulCount",
        to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS "createdAt"
        FROM reviews ORDER BY created_at DESC`),
      pool.query('SELECT restaurant_id FROM bookmarks WHERE visitor_id = $1', [visitorId]),
      pool.query("SELECT data || jsonb_build_object('reviewCount', (SELECT count(*) FROM reviews WHERE restaurant_id = restaurants.id)) AS data FROM restaurants ORDER BY id"),
    ]);
    res.json({ restaurants: restaurants.rows.map(row => row.data), reviews: reviews.rows.map(row => ({ ...row, absaAnalysis: row.absaAnalysis || { analyzedAt: '', byAspect: Object.fromEntries(ABSA_ASPECTS.map(aspect => [aspect, { pending: true }])) } })), bookmarkedIds: bookmarks.rows.map((row) => row.restaurant_id) });
  } catch (error) {
    console.error('Failed to load community data', error);
    res.status(500).json({ error: databaseErrorMessage(error) });
  }
});

app.post('/api/reviews', requireAccount, async (req, res) => {
  if (!pool) return res.status(503).json({ error: 'DATABASE_URL is not configured' });
  const body = req.body;
  const account = res.locals.account as Account;
  const authorName = typeof account.user_metadata?.display_name === 'string' ? account.user_metadata.display_name.trim().slice(0, 100) || 'Thực khách' : 'Thực khách';
  const isText = (value: unknown, min: number, max: number) => typeof value === 'string' && value.trim().length >= min && value.length <= max;
  if (!body || !isText(body.restaurantId, 1, 150) ||
      !isText(body.content, 15, 5000) ||
      (body.authorTitle != null && !isText(body.authorTitle, 0, 150)) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(body.visitDate || '') || !Number.isFinite(Date.parse(body.visitDate)) || new Date(body.visitDate).toISOString().slice(0,10) !== body.visitDate ||
      !Array.isArray(body.photos) || body.photos.length > 4 ||
      body.photos.some((photo: unknown) => typeof photo !== 'string' || photo.length > 2800000 || !/^(https:\/\/|data:image\/(png|jpeg|webp|gif);base64,)/.test(photo))) {
    return res.status(400).json({ error: 'Nội dung review, ngày ghé quán hoặc ảnh không hợp lệ (tối đa 4 ảnh, 2 MB mỗi ảnh).' });
  }
  const id = `rev-${randomUUID()}`;
  try {
    const restaurant = await pool.query('SELECT data FROM restaurants WHERE id = $1', [body.restaurantId]);
    if (!restaurant.rowCount) return res.status(400).json({ error: 'Quán ăn không tồn tại.' });
    const result = await pool.query(
      `INSERT INTO reviews (id, restaurant_id, restaurant_name, author_name, author_title,
        rating, ratings_breakdown, content, photos, visit_date, user_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING id, restaurant_id AS "restaurantId", restaurant_name AS "restaurantName",
        author_name AS "authorName", author_title AS "authorTitle", rating::float8 AS rating,
        ratings_breakdown AS "ratingsBreakdown", absa_analysis AS "absaAnalysis", content, photos,
        to_char(visit_date, 'YYYY-MM-DD') AS "visitDate", helpful_count AS "helpfulCount",
        to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS "createdAt"`,
      [id, body.restaurantId, restaurant.rows[0].data.name, authorName, body.authorTitle || null,
        null, null, body.content.trim(), body.photos, body.visitDate, account.id],
    );
    res.status(201).json(result.rows[0]);
    void refreshAbsa();
  } catch (error) {
    console.error('Failed to save review', error);
    res.status(500).json({ error: databaseErrorMessage(error) });
  }
});

app.post('/api/reviews/:reviewId/helpful', async (req, res) => {
  if (!pool) return res.status(503).json({ error: 'DATABASE_URL is not configured' });
  try {
    const result = await pool.query(
      'UPDATE reviews SET helpful_count = helpful_count + 1 WHERE id = $1 RETURNING helpful_count AS "helpfulCount"',
      [req.params.reviewId],
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Review not found' });
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Failed to update helpful count', error);
    res.status(500).json({ error: 'Failed to update helpful count' });
  }
});

app.put('/api/bookmarks/:restaurantId', async (req, res) => {
  if (!pool) return res.status(503).json({ error: 'DATABASE_URL is not configured' });
  const { visitorId, bookmarked } = req.body || {};
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(visitorId || '')) || typeof bookmarked !== 'boolean') {
    return res.status(400).json({ error: 'Bookmark data is invalid' });
  }
  try {
    if (bookmarked) {
      await pool.query(
        'INSERT INTO bookmarks (visitor_id, restaurant_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [visitorId, req.params.restaurantId],
      );
    } else {
      await pool.query('DELETE FROM bookmarks WHERE visitor_id = $1 AND restaurant_id = $2', [visitorId, req.params.restaurantId]);
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('Failed to update bookmark', error);
    res.status(500).json({ error: 'Failed to update bookmark' });
  }
});

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(currentDir, '../dist');
app.use(express.static(distDir));
app.use('/api', (_req, res) => res.status(404).json({ error: 'API not found' }));
app.use((error: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  res.status(error.status === 413 ? 413 : 400).json({ error: error.status === 413 ? 'Ảnh quá lớn. Vui lòng giảm dung lượng ảnh.' : 'Invalid request body' });
});
app.get('*', (_req, res) => res.sendFile(path.join(distDir, 'index.html')));

app.listen(port, () => console.log(`API listening on http://localhost:${port}`));
