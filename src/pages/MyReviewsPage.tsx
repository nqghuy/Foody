import React, { useEffect, useState } from 'react';
import { BookOpen, CalendarDays, MapPin, MessageSquare, PenLine, RefreshCw } from 'lucide-react';
import { useAuth, displayName } from '../auth/AuthContext';
import { loadMyReviews } from '../lib/communityApi';
import type { Review } from '../types/foody';

const dateLabel = (date: string) => new Date(date + 'T12:00:00').toLocaleDateString('vi-VN');
export function MyReviewsPage({ onLogin, onWrite, onRestaurant }: { onLogin: () => void; onWrite: () => void; onRestaurant: (id: string) => void }) {
  const { session, loading: authLoading } = useAuth();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ reviews: Review[]; total: number; restaurants: number; pageSize: number } | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!session) { setData(null); setLoading(false); return; }
    let active = true;
    let inFlight = false;
    setLoading(true); setData(null); setError('');
    async function refresh() {
      if (inFlight) return;
      inFlight = true;
      try { const result = await loadMyReviews(page); if (active) { setData(result); setError(''); } }
      catch (error) { if (active) setError(error instanceof Error ? error.message : 'Không tải được lịch sử.'); }
      finally { inFlight = false; if (active) setLoading(false); }
    }
    void refresh();
    const timer = setInterval(refresh, 15000);
    return () => { active = false; clearInterval(timer); };
  }, [session?.user.id, page, retry]);
  if (authLoading) return <main className="flex-1 p-12 text-center" role="status">Đang khôi phục phiên đăng nhập…</main>;
  if (!session) return <main className="mx-auto flex-1 max-w-xl px-5 py-20 text-center"><BookOpen size={42} className="mx-auto text-[#9A3412]"/><h1 className="mt-5 font-serif text-3xl font-bold">Cẩm nang của riêng bạn</h1><p className="my-5 text-stone-600">Đăng nhập để xem lại những trải nghiệm đã chia sẻ.</p><button onClick={onLogin} className="rounded-xl bg-[#9A3412] px-6 py-3 text-white">Đăng nhập</button></main>;
  const name = displayName(session.user);
  return <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-6 sm:py-14">
    <div className="flex flex-wrap items-end justify-between gap-5"><div><p className="text-sm font-semibold uppercase tracking-[0.16em] text-[#9A3412]">Nhật ký ẩm thực</p><h1 className="mt-3 font-serif text-4xl font-bold">Review của tôi</h1><p className="mt-3 text-base text-stone-600">Chào {name}, cùng nhìn lại những lần ghé quán đáng nhớ.</p></div><button onClick={onWrite} className="inline-flex items-center gap-2 rounded-xl bg-[#9A3412] px-5 py-3 font-semibold text-white hover:bg-[#78280E]"><PenLine size={18}/>Viết review mới</button></div>
    <div className="my-8 grid grid-cols-2 gap-4"><div className="rounded-2xl border border-stone-200 bg-white p-6"><MessageSquare className="text-[#9A3412]" size={22}/><p className="mt-3 font-serif text-3xl font-bold">{data?.total ?? '—'}</p><p className="mt-1 text-sm text-stone-500">Review đã chia sẻ</p></div><div className="rounded-2xl border border-stone-200 bg-white p-6"><MapPin className="text-[#9A3412]" size={22}/><p className="mt-3 font-serif text-3xl font-bold">{data?.restaurants ?? '—'}</p><p className="mt-1 text-sm text-stone-500">Quán ăn đã đánh giá</p></div></div>
    <div className="mb-5 flex items-center justify-between"><h2 className="font-serif text-xl font-bold">Những trải nghiệm của bạn</h2><span className="text-sm text-stone-500">Mới nhất trước</span></div>
    {error && <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><span>{error}</span><button onClick={() => setRetry(v => v + 1)} className="inline-flex items-center gap-2 font-bold"><RefreshCw size={16}/>Thử lại</button></div>}
    {loading ? <div role="status" className="rounded-2xl border border-stone-200 bg-white p-12 text-center text-stone-500">Đang tải lịch sử review…</div> : data?.total === 0 ? <div className="rounded-2xl border border-dashed border-stone-300 bg-white px-6 py-14 text-center"><BookOpen size={40} className="mx-auto text-stone-400"/><h2 className="mt-5 font-serif text-2xl font-bold">Trang đầu tiên còn để ngỏ</h2><p className="mx-auto mt-3 max-w-md leading-relaxed text-stone-500">Một bát phở quen, một tách cà phê ngon — trải nghiệm nào cũng đáng được ghi lại.</p><button onClick={onWrite} className="mt-6 rounded-xl border border-[#9A3412] px-5 py-3 font-semibold text-[#9A3412]">Viết review đầu tiên</button></div> : <div className="space-y-5">{data?.reviews.map(review => <article key={review.id} className="rounded-2xl border border-stone-200 bg-white p-6 sm:p-8">
      <div className="flex flex-wrap justify-between gap-3"><button onClick={() => onRestaurant(review.restaurantId)} className="text-left font-serif text-2xl font-bold text-stone-900 hover:text-[#9A3412]">{review.restaurantName || 'Quán ăn'}</button><span className="rounded-full bg-stone-100 px-3 py-1 text-sm text-stone-600">Đã đăng</span></div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-stone-500"><span className="inline-flex items-center gap-1.5"><CalendarDays size={15}/>Ghé quán {dateLabel(review.visitDate)}</span><span>Đăng ngày {dateLabel(review.createdAt)}</span></div>
      <p className="mt-5 whitespace-pre-line break-words text-base leading-relaxed text-stone-700">{review.content}</p>
      {review.photos.length > 0 && <div className="mt-4 flex gap-3 overflow-x-auto">{review.photos.map((photo, i) => <img key={i} src={photo} alt={`Ảnh trải nghiệm ${i + 1}`} loading="lazy" className="h-24 w-24 rounded-xl object-cover"/>)}</div>}
      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-stone-100 pt-4 text-sm"><span className="mr-2 text-stone-500">Cảm nhận qua AI</span>{review.absaAnalysis ? Object.entries(review.absaAnalysis.byAspect).map(([aspect, raw]) => {
        const result = raw as { sentiment?: string; error?: string }; const positive = result.sentiment === 'positive'; const negative = result.sentiment === 'negative';
        const label: Record<string,string> = { food:'Đồ ăn', price:'Giá cả', service:'Dịch vụ', ambience:'Không gian', 'đồ_ăn':'Đồ ăn', 'giá_cả':'Giá cả', 'dịch_vụ':'Dịch vụ', 'không_gian':'Không gian' };
        const sentiment: Record<string,string> = { positive:'Tích cực', negative:'Tiêu cực', neutral:'Trung tính', mixed:'Hỗn hợp', 'not mentioned':'Chưa đề cập' };
        return <span key={aspect} className={`rounded-full px-3 py-1 ${positive ? 'bg-emerald-50 text-emerald-800' : negative ? 'bg-rose-50 text-rose-800' : 'bg-stone-100 text-stone-600'}`}>{label[aspect] || aspect}: {result.error ? 'Đang chờ phân tích lại' : sentiment[result.sentiment || ''] || 'Đang phân tích'}</span>;
      }) : <span className="text-stone-500">Đang chờ phân tích</span>}</div>
    </article>)}</div>}
    {data && data.total > data.pageSize && <nav aria-label="Phân trang review" className="mt-7 flex items-center justify-center gap-5"><button disabled={page === 1} onClick={() => setPage(p => p - 1)} className="rounded-lg border px-4 py-2 disabled:opacity-40">Trang trước</button><span className="text-sm">{page} / {Math.ceil(data.total / data.pageSize)}</span><button disabled={page * data.pageSize >= data.total} onClick={() => setPage(p => p + 1)} className="rounded-lg border px-4 py-2 disabled:opacity-40">Trang sau</button></nav>}
    <p className="mt-8 text-sm leading-relaxed text-stone-500">Lịch sử gồm các review bạn viết khi đăng nhập. Review cũ được đăng ẩn danh sẽ không tự gắn vào tài khoản.</p>
  </main>;
}
