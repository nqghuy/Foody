import React, { useState } from 'react';
import { BookOpen, Eye, EyeOff, Mail, MapPin, ShieldCheck } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';

export function AuthPage({ mode, onNavigate }: { mode: 'login' | 'register'; onNavigate: (page: 'login' | 'register' | 'catalog') => void }) {
  const { client, loading, error: configError } = useAuth();
  const register = mode === 'register';
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!client || busy) return;
    setError('');
    if (register && !name.trim()) { setError('Vui lòng nhập tên hiển thị.'); return; }
    if (register && password !== confirm) { setError('Hai mật khẩu chưa khớp.'); return; }
    setBusy(true);
    try {
      const result = register
        ? await client.auth.signUp({ email: email.trim(), password, options: { data: { display_name: name.trim() }, emailRedirectTo: `${location.origin}/login` } })
        : await client.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error) {
        const code = result.error.code;
        setError(code === 'email_not_confirmed' ? 'Bạn cần xác nhận email trước khi đăng nhập.' : code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' ? 'Bạn đã thử nhiều lần. Vui lòng chờ một lúc rồi thử lại.' : code === 'weak_password' ? 'Mật khẩu chưa đủ mạnh. Hãy dùng mật khẩu dài hơn, có chữ và số.' : register ? 'Chưa thể tạo tài khoản. Kiểm tra thông tin hoặc thử đăng nhập nếu đã có tài khoản.' : 'Email hoặc mật khẩu không đúng. Vui lòng kiểm tra lại.');
      } else if (register && !result.data.session) { setSent(true); setPassword(''); setConfirm(''); }
    } catch { setError('Kết nối bị gián đoạn. Vui lòng thử lại.'); }
    finally { setBusy(false); }
  }
  const input = 'w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-base outline-none focus:border-[#9A3412] focus:ring-2 focus:ring-[#9A3412]/15 disabled:opacity-60';
  return <main className="flex-1 px-4 py-8 sm:py-14">
    <div className="mx-auto grid max-w-5xl overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-xl shadow-stone-200/40 lg:grid-cols-2">
      <aside className="relative hidden flex-col justify-between lg:flex bg-[#27241F] p-8 text-[#FBF9F5] sm:p-12">
        <div><div className="mb-8 inline-flex h-14 w-14 items-center justify-center rounded-full border border-amber-200/30 font-serif text-3xl text-amber-100">Vị</div>
          <p className="text-sm uppercase tracking-[0.2em] text-amber-200/80">Cẩm nang của riêng bạn</p>
          <h2 className="mt-4 font-serif text-4xl leading-tight sm:text-5xl">Mỗi góc quán,<br />một câu chuyện.</h2>
          <p className="mt-6 max-w-sm text-base leading-relaxed text-stone-300">Giữ lại những lần ăn ngon, chia sẻ cảm nhận và viết tiếp hành trình khám phá Hà Nội.</p>
        </div>
        <div className="mt-10 space-y-4 border-t border-white/15 pt-7 text-sm text-stone-200">
          <p className="flex items-center gap-3"><BookOpen size={19} className="text-amber-200" /> Xem lại tất cả review của bạn</p>
          <p className="flex items-center gap-3"><MapPin size={19} className="text-amber-200" /> Khám phá những địa chỉ đáng nhớ</p>
          <p className="flex items-center gap-3"><ShieldCheck size={19} className="text-amber-200" /> Lịch sử đi cùng tài khoản của bạn</p>
        </div>
      </aside>
      <section className="p-7 sm:p-12">
        <div className="mb-8 flex rounded-xl bg-stone-100 p-1" aria-label="Tài khoản">
          <button onClick={() => onNavigate('login')} className={`flex-1 rounded-lg py-2.5 text-sm font-semibold ${!register ? 'bg-white text-[#9A3412] shadow-sm' : 'text-stone-500'}`}>Đăng nhập</button>
          <button onClick={() => onNavigate('register')} className={`flex-1 rounded-lg py-2.5 text-sm font-semibold ${register ? 'bg-white text-[#9A3412] shadow-sm' : 'text-stone-500'}`}>Đăng ký</button>
        </div>
        {sent ? <div className="space-y-5" role="status"><Mail className="text-[#9A3412]" size={36}/><h1 className="font-serif text-3xl font-bold">Kiểm tra hộp thư</h1><p className="leading-relaxed text-stone-600">Nếu đăng ký được chấp nhận, email xác nhận sẽ được gửi tới <strong>{email}</strong>. Mở liên kết trong email rồi quay lại đăng nhập. Bạn cũng nên kiểm tra thư rác.</p><button onClick={() => onNavigate('login')} className="rounded-xl bg-[#9A3412] px-5 py-3 font-semibold text-white">Về trang đăng nhập</button></div> : <>
          <h1 className="font-serif text-3xl font-bold text-stone-900">{register ? 'Bắt đầu hành trình vị giác' : 'Chào mừng bạn trở lại'}</h1>
          <p className="mb-7 mt-3 text-base leading-relaxed text-stone-500">{register ? 'Tạo tài khoản để lưu những trải nghiệm của riêng mình.' : 'Đăng nhập để viết review và mở lại cẩm nang của bạn.'}</p>
          {(error || configError) && <p role="alert" className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-900">{error || configError}</p>}
          <form onSubmit={submit} className="space-y-5">
            {register && <label className="block text-sm font-semibold text-stone-700">Tên hiển thị<input disabled={busy} value={name} onChange={e => setName(e.target.value)} required maxLength={100} autoComplete="nickname" className={`${input} mt-2`} placeholder="Tên bạn muốn mọi người biết" /></label>}
            <label className="block text-sm font-semibold text-stone-700">Email<input disabled={busy} type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" className={`${input} mt-2`} placeholder="ban@example.com" /></label>
            <label className="block text-sm font-semibold text-stone-700">Mật khẩu<div className="relative mt-2"><input disabled={busy} type={visible ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} required minLength={register ? 8 : undefined} autoComplete={register ? 'new-password' : 'current-password'} className={`${input} pr-12`} placeholder={register ? 'Ít nhất 8 ký tự' : 'Nhập mật khẩu'} /><button type="button" onClick={() => setVisible(!visible)} aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} className="absolute right-3 top-3.5 text-stone-500">{visible ? <EyeOff size={20}/> : <Eye size={20}/>}</button></div></label>
            {register && <label className="block text-sm font-semibold text-stone-700">Nhập lại mật khẩu<input disabled={busy} type={visible ? 'text' : 'password'} value={confirm} onChange={e => setConfirm(e.target.value)} required minLength={8} autoComplete="new-password" className={`${input} mt-2`} /></label>}
            <button disabled={busy || loading || !client} className="w-full rounded-xl bg-[#9A3412] py-3.5 font-semibold text-white transition hover:bg-[#78280E] disabled:cursor-wait disabled:opacity-50">{busy ? 'Đang xử lý…' : register ? 'Tạo tài khoản' : 'Đăng nhập'}</button>
          </form>
        </>}
        <button onClick={() => onNavigate('catalog')} className="mt-7 text-sm font-medium text-stone-500 underline underline-offset-4">Tiếp tục khám phá quán ăn</button>
      </section>
    </div>
  </main>;
}
