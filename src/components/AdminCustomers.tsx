import { useState } from 'react';
import { ServiceRequest } from '../data/services';
import { downloadCsv } from '../services/exportCsv';

// قاعدة العملاء: كل رقم سجل طلب، من غير تكرار
export function AdminCustomers({ orders }: { orders: ServiceRequest[] }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('أهلاً {الاسم}، عندنا عرض من الماسة:  (للإيقاف ابعت: إلغاء)');

  const map = new Map<string, { name: string; phone: string; area: string; count: number; last: string }>();
  for (const o of orders) {
    const phone = o.phone.replace(/\D/g, '').replace(/^20(?=1\d{9}$)/, '0');
    if (!phone) continue;
    const c = map.get(phone);
    if (!c) map.set(phone, { name: o.customerName, phone, area: o.area, count: 1, last: o.createdAt });
    else {
      c.count += 1;
      if (o.createdAt > c.last) Object.assign(c, { name: o.customerName, area: o.area, last: o.createdAt });
    }
  }
  const list = [...map.values()].sort((a, b) => b.last.localeCompare(a.last));

  return (
    <div className="p-3 rounded-xl border border-[#D9E4F5] bg-white space-y-2">
      <button type="button" onClick={() => setOpen(!open)} className="text-sm font-bold text-[#0B57C2] cursor-pointer">
        قاعدة العملاء ({list.length}) {open ? '▲' : '▼'}
      </button>
      {open && (
        <>
          <textarea className="w-full h-20 p-2 border border-[#D9E4F5] rounded-lg text-sm" aria-label="نص العرض"
            value={message} onChange={(e) => setMessage(e.target.value)} />
          <button type="button" className="h-9 px-3 rounded-lg border border-[#D9E4F5] text-xs font-bold cursor-pointer"
            onClick={() =>
              downloadCsv('العملاء', [
                ['الاسم', 'الهاتف', 'المنطقة', 'عدد الطلبات', 'آخر طلب'],
                ...list.map((c) => [c.name, c.phone, c.area, c.count, c.last.slice(0, 10)]),
              ])
            }>
            تصدير Excel
          </button>
          <div className="max-h-72 overflow-y-auto divide-y divide-[#D9E4F5]">
            {list.map((c) => (
              <div key={c.phone} className="py-2 flex flex-wrap items-center gap-2 text-xs">
                <strong className="flex-1">{c.name}</strong>
                <span dir="ltr">{c.phone}</span>
                <span>{c.area} · {c.count} طلب</span>
                <a className="h-8 px-3 inline-flex items-center rounded-lg bg-[#15803D] text-white font-bold"
                  target="_blank" rel="noreferrer"
                  href={`https://wa.me/${c.phone.replace(/^0/, '20')}?text=${encodeURIComponent(message.replace('{الاسم}', c.name))}`}>
                  ابعت العرض
                </a>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
