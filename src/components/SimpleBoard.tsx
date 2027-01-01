import { useState } from 'react';
import { ServiceRequest, Technician } from '../data/services';
import {
  assignTechnicianToRequestInFirestore, buildTechnicianDispatchWhatsAppUrl,
  updateServiceRequestStatusInFirestore,
} from '../services/requestsApi';

const btn = 'h-12 px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center cursor-pointer disabled:opacity-50';

// لوحة سريعة: كل طلب مفتوح كارت بأزراره
export function SimpleBoard({ orders, technicians }: { orders: ServiceRequest[]; technicians: Technician[] }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const open = orders.filter((o) => o.status !== 'completed' && o.status !== 'cancelled');

  const run = async (id: string, job: () => Promise<void>) => {
    setBusy(id);
    setError('');
    try {
      await job();
    } catch {
      setError('تعذر التنفيذ. تأكد من الإنترنت وحاول تاني.');
    } finally {
      setBusy('');
    }
  };

  const done = (o: ServiceRequest, tech: Technician) => {
    const amount = Math.round(Number(window.prompt('العميل دفع كام بالجنيه؟')));
    if (!(amount > 0)) return;
    void run(o.id, () => assignTechnicianToRequestInFirestore(o, tech, 'completed', amount));
  };

  return (
    <div className="space-y-2">
      <h2 className="text-base font-extrabold">الطلبات المفتوحة ({open.length})</h2>
      {error && <p role="alert" className="text-xs font-bold text-[#B91C1C]">{error}</p>}
      {open.map((o) => {
        const tech = technicians.find((t) => t.id === o.assignedTechnicianId);
        return (
          <div key={o.id} className="p-3 bg-white border border-[#D9E4F5] rounded-xl space-y-2">
            <div className="text-sm font-bold">{o.customerName} — {o.serviceTitle}</div>
            <div className="text-xs text-[#5B626D]">{o.area} · {o.address} · {o.preferredDate} {o.preferredSlot}</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <a className={`${btn} bg-[#0B57C2] text-white`} href={`tel:${o.phone}`}>📞 اتصال</a>
              <a className={`${btn} bg-[#15803D] text-white`} target="_blank" rel="noreferrer"
                href={`https://wa.me/${o.phone.replace(/\D/g, '').replace(/^0/, '20')}`}>💬 واتساب</a>
              <select className={`${btn} col-span-2 border border-[#D9E4F5] bg-white`} aria-label="الفني"
                disabled={busy === o.id} value={tech?.id ?? ''}
                onChange={(e) => {
                  const next = technicians.find((t) => t.id === e.target.value);
                  if (next) void run(o.id, () => assignTechnicianToRequestInFirestore(o, next, 'assigned'));
                }}>
                <option value="">👷 اختار الفني</option>
                {technicians.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              {tech && (
                <>
                  <a className={`${btn} border border-[#15803D] text-[#15803D]`} target="_blank" rel="noreferrer"
                    href={buildTechnicianDispatchWhatsAppUrl(tech.phone, tech.name, o)}>📤 ابعت للفني</a>
                  <button type="button" disabled={busy === o.id} onClick={() => done(o, tech)}
                    className={`${btn} bg-[#065F46] text-white`}>✅ خلص</button>
                </>
              )}
              <button type="button" disabled={busy === o.id} className={`${btn} border border-[#B91C1C] text-[#B91C1C]`}
                onClick={() => {
                  if (window.confirm('تلغي الطلب؟')) {
                    void run(o.id, () => updateServiceRequestStatusInFirestore(o, 'cancelled'));
                  }
                }}>✖ إلغاء</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
