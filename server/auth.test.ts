import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequireAccount, authConfig } from './auth';
async function check(header: string | undefined, verify: (token: string) => Promise<any>) {
  let status = 200; let next = false;
  const res: any = { locals: {}, status(code: number) { status = code; return this; }, json() { return this; } };
  await createRequireAccount(verify)({ headers: { authorization: header }, body: { user_id: 'attacker', authorName: 'spoofed' } } as any, res, () => { next = true; });
  return { status, next, user: res.locals.account };
}
test('missing credentials cannot reach protected routes', async () => {
  const result = await check(undefined, async () => { throw new Error('must not call provider'); });
  assert.equal(result.status, 401); assert.equal(result.next, false);
});
test('invalid and expired tokens are rejected', async () => {
  const result = await check('Bearer expired', async () => null);
  assert.equal(result.status, 401); assert.equal(result.next, false);
});
test('only the provider-verified identity is attached, regardless of client input', async () => {
  const result = await check('Bearer valid', async token => { assert.equal(token, 'valid'); return { id: 'trusted-id' }; });
  assert.equal(result.next, true); assert.equal(result.user.id, 'trusted-id');
});
test('provider outages fail closed', async () => {
  const result = await check('Bearer valid', async () => { throw new Error('network error'); });
  assert.equal(result.status, 503); assert.equal(result.next, false);
});
test('secret keys are never returned in public configuration', () => {
  const oldUrl = process.env.SUPABASE_URL; const oldKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  try {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_secret_private';
    assert.equal(authConfig(), null);
    process.env.SUPABASE_PUBLISHABLE_KEY = 'header.' + Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url') + '.signature';
    assert.equal(authConfig(), null);
  } finally {
    if (oldUrl === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.SUPABASE_PUBLISHABLE_KEY; else process.env.SUPABASE_PUBLISHABLE_KEY = oldKey;
  }
});
