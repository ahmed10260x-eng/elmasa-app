import { useEffect, useState } from 'react';
import { STATUS_LABELS, RequestStatus } from '../data/services';
import { clearGuest, loadGuest } from '../services/guestProfile';
import { fetchOrderTracking } from '../services/requestsApi';

export function GuestHomePage({
  onNewRequest, onTrack, onHome,
}: {
  onNewRequest: () => void;
  onTrack: (code: string) => void;
  onHome: () => void;
}) {
  const [guest] = useState(loadGuest);
  const [orders, setOrders] = useState<Record<string, { title: string; status: RequestStatus }>>({});

  useEffect(() => {
    let active = true;
    for (const code of guest?.codes.slice(0, 8) ?? []) {
      fetchOrderTracking(code)
        .then((t) => {
          if (active && t) setOrders((prev) => ({ ...prev, [code]: { title: t.serviceTitle, status: t.status } }));
        })
        .catch(() => {});
    }
    return () => { active = false; };
  }, [guest]);

  return (
    <main className="flex-1 w-full max-w-xl mx-auto px-4 py-8 space-y-4">
      <h1 className="text-2xl font-display font-extrabold">أهلاً {guest?.name} 👋</h1>
      <button type="button" onClick={onNewRequest}
        className="w-full py-4 rounded-xl bg-[#0B57C2] text-white text-base font-bold cursor-pointer">
        + طلب صيانة جديد
      </button>
      <a href="https://wa.me/201097482071" target="_blank" rel="noreferrer"
        className="block w-full py-4 rounded-xl bg-[#15803D] text-white text-base font-bold text-center">
        💬 كلمنا واتساب
      </a>
      <h2 className="font-bold">طلباتك (اضغط على الطلب تشوف الفني وصورته)</h2>
      {guest?.codes.map((code) => (
        <button key={code} type="button" onClick={() => onTrack(code)}
          className="w-full p-4 bg-white border border-[#D9E4F5] rounded-xl text-right cursor-pointer">
          <div className="text-sm font-bold">{orders[code]?.title ?? 'طلب صيانة'}</div>
          <div className="text-xs text-[#5B626D]">
            <span dir="ltr">{code}</span>
            {orders[code] && ` · ${STATUS_LABELS[orders[code].status]}`}
          </div>
        </button>
      ))}
      <div className="flex justify-between text-xs font-bold">
        <button type="button" onClick={onHome} className="text-[#0B57C2] cursor-pointer">الصفحة الرئيسية</button>
        <button type="button" className="text-[#B91C1C] cursor-pointer"
          onClick={() => {
            if (window.confirm('تمسح بياناتك من الجهاز ده؟')) { clearGuest(); onHome(); }
          }}>
          مش أنا / امسح بياناتي من الجهاز
        </button>
      </div>
    </main>
  );
}
