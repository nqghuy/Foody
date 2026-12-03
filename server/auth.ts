import type { RequestHandler } from 'express';

export interface Account { id: string; user_metadata?: { display_name?: string }; }
export function authConfig() {
  const url = process.env.SUPABASE_URL?.replace(/\/$/, '');
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  // This config is returned to the browser. Never expose a service_role/secret key.
  let publicKey = key.startsWith('sb_publishable_');
  try { publicKey ||= JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role === 'anon'; } catch {}
  if (!publicKey) return null;
  return { url, key };
}

export async function verifyAccount(token: string): Promise<Account | null> {
  const config = authConfig();
  if (!config) throw new Error('Auth unavailable');
  const response = await fetch(`${config.url}/auth/v1/user`, {
    headers: { apikey: config.key, Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000),
  });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error('Auth unavailable');
  const user = await response.json();
  return typeof user.id === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(user.id) ? user : null;
}

export function createRequireAccount(verify = verifyAccount): RequestHandler {
  return async (req, res, next) => {
    const token = req.headers.authorization?.match(/^Bearer ([^\s]+)$/i)?.[1];
    if (!token) { res.status(401).json({ error: 'Vui lòng đăng nhập để tiếp tục.' }); return; }
    try {
      const user = await verify(token);
      if (!user) { res.status(401).json({ error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' }); return; }
      res.locals.account = user;
      next();
    } catch { res.status(503).json({ error: 'Dịch vụ đăng nhập tạm thời không khả dụng. Vui lòng thử lại.' }); }
  };
}
export const requireAccount = createRequireAccount();
