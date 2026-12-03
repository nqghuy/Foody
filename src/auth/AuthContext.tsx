import React, { createContext, useContext, useEffect, useState } from 'react';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';

let clientPromise: Promise<SupabaseClient | null> | undefined;
export function getAuthClient() {
  if (!clientPromise) clientPromise = fetch('/api/auth/config').then(async response => {
    if (!response.ok) throw new Error('Không kết nối được dịch vụ đăng nhập.');
    const config = await response.json();
    return config.configured ? createClient(config.url, config.key) : null;
  }).catch(error => { clientPromise = undefined; throw error; });
  return clientPromise;
}
export async function authHeaders() {
  const client = await getAuthClient();
  const { data, error } = client ? await client.auth.getSession() : { data: { session: null }, error: null };
  if (error || !data.session) throw new Error('Vui lòng đăng nhập để tiếp tục.');
  return { Authorization: `Bearer ${data.session.access_token}` };
}
interface AuthState { client: SupabaseClient | null; session: Session | null; loading: boolean; error: string; }
const AuthContext = createContext<AuthState>({ client: null, session: null, loading: true, error: '' });
export const useAuth = () => useContext(AuthContext);
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({ client: null, session: null, loading: true, error: '' });
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    getAuthClient().then(async client => {
      if (!active) return;
      if (!client) { setState({ client: null, session: null, loading: false, error: 'Đăng nhập đang được thiết lập. Bạn vẫn có thể khám phá các quán ăn.' }); return; }
      const { data } = client.auth.onAuthStateChange((_event, session) => {
        if (active) setState({ client, session, loading: false, error: '' });
      });
      unsubscribe = () => data.subscription.unsubscribe();
      const { data: sessionData, error } = await client.auth.getSession();
      if (active) setState({ client, session: sessionData.session, loading: false, error: error ? 'Không khôi phục được phiên đăng nhập.' : '' });
    }).catch(() => { if (active) setState({ client: null, session: null, loading: false, error: 'Không kết nối được dịch vụ đăng nhập. Vui lòng tải lại trang.' }); });
    return () => { active = false; unsubscribe?.(); };
  }, []);
  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export function displayName(user?: Session['user']) {
  const value = user?.user_metadata?.display_name;
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 100) : 'Thực khách';
}
