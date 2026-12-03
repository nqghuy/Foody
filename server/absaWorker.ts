import type pg from 'pg';
import { analyzeReviews, ABSA_INTERVAL_MINUTES } from './absa';

// A database advisory lock keeps multiple developers from running the model concurrently.
export function startAbsaWorker(pool: pg.Pool) {
  let running = false;
  const run = async () => {
    if (running || process.env.ABSA_ENABLED === 'false') return;
    running = true;
    let client: pg.PoolClient | undefined;
    let locked = false;
    try {
      client = await pool.connect();
      locked = (await client.query('SELECT pg_try_advisory_lock(3132026) AS locked')).rows[0].locked;
      if (!locked) return;
      const { rows } = await client.query(`SELECT id, content FROM reviews
        WHERE (absa_analysis IS NULL OR EXISTS (
          SELECT 1 FROM jsonb_each(absa_analysis->'byAspect') AS aspect WHERE aspect.value ? 'error'
        )) AND (absa_attempted_at IS NULL OR absa_attempted_at < now() - $1 * interval '1 minute')
        ORDER BY absa_attempted_at NULLS FIRST, created_at LIMIT 5`, [ABSA_INTERVAL_MINUTES]);
      for (const review of rows) {
        await client.query('UPDATE reviews SET absa_attempted_at = now() WHERE id = $1', [review.id]);
        const analyses = await analyzeReviews([review]);
        await client.query('UPDATE reviews SET absa_analysis = $2 WHERE id = $1', [review.id, JSON.stringify(analyses[review.id])]);
      }
    } catch (error) {
      console.error('ABSA worker could not process reviews:', error instanceof Error ? error.message : 'unknown error');
    } finally {
      if (client) {
        try { if (locked) await client.query('SELECT pg_advisory_unlock(3132026)'); }
        catch (error) { console.error('Could not release ABSA lock:', error instanceof Error ? error.message : 'unknown error'); client.release(true); client = undefined; }
        finally { client?.release(); }
      }
      running = false;
    }
  };
  const timer = setInterval(() => { void run().catch(console.error); }, 15000);
  timer.unref();
  void run().catch(console.error);
  return () => run().catch(console.error);
}
