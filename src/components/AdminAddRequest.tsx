import { FormEvent, useState } from 'react';
import { ADMIN_MARK } from '../services/guestProfile';
import {
  generateRefCode, SERVICE_AREAS, SERVICES, Technician, techCustomerPrice, techSplit,
} from '../data/services';
import {
  assignTechnicianToRequestInFirestore, buildTechnicianDispatchWhatsAppUrl, saveServiceRequestToFirestore,
} from '../services/requestsApi';

const today = () => new Date().toLocaleDateString('en-CA');
const field = 'w-full h-11 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm';
const empty = { name: '', phone: '', address: '', notes: '' };

// طلب صيانة جالك بالتليفون أو الواتساب: الإدارة تسجله بنفسها
export function AdminAddRequest({ technicians }: { technicians: Technician[] }) {
  const [techId, setTechId] = useState('');
  const [price, setPrice] = useState('');
  const [dispatch, setDispatch] = useState('');
  const tech = technicians.find((t) => t.id === techId);
  const net = Math.max(0, Math.round(Number(price) || 0));
  const total = tech ? techCustomerPrice(net, tech.commissionRate) : 0;
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(empty);
  const [serviceId, setServiceId] = useState(SERVICES[0].id);
  const [area, setArea] = useState(SERVICE_AREAS[0]);
  const [date, setDate] = useState(today);
  const [slot, setSlot] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<{ code: string; phone: string; name: string } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const phone = form.phone.replace(/[^\d+]/g, '');
    if (form.name.trim().length < 2 || phone.length < 10 || form.address.trim().length < 3) {
      setError('اكتب اسم العميل ورقم تليفون صحيح والعنوان.');
      return;
    }
    setBusy(true);
    setError('');
    const referenceCode = generateRefCode('MS');
    try {
      const service = SERVICES.find((s) => s.id === serviceId) ?? SERVICES[0];
      setDispatch('');
      const order = await saveServiceRequestToFirestore({
        id: `req_${Date.now()}_${referenceCode.split('-')[2]}`,
        referenceCode,
        customerName: form.name.trim(),
        phone,
        area,
        address: form.address.trim(),
        serviceId: service.id,
        serviceTitle: service.title,
        preferredDate: date,
        preferredSlot: `${(slot.trim() || 'يتحدد مع العميل').slice(0, 40)} • ${ADMIN_MARK}`,
        notes: form.notes.trim(),
        source: 'web',
      });
      setSaved({ code: referenceCode, phone, name: form.name.trim() });
      if (tech) {
        try {
          await assignTechnicianToRequestInFirestore(order, tech, 'assigned', total || undefined);
          setDispatch(buildTechnicianDispatchWhatsAppUrl(tech.phone, tech.name, order));
          setTechId('');
          setPrice('');
        } catch {
          setError('الطلب اتحفظ، بس التوجيه للفني فشل. وجّهه من القايمة.');
        }
      }
      setForm(empty);
      setSlot('');
    } catch {
      setError('تعذر حفظ الطلب. تأكد من الإنترنت وحاول مرة أخرى.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-3 rounded-xl border border-[#D9E4F5] bg-[#F8FAFF] space-y-3">
      <button type="button" onClick={() => setOpen(!open)}
        className="h-11 px-5 rounded-lg bg-[#0B57C2] text-white text-sm font-bold cursor-pointer">
        {open ? 'إغلاق' : '+ إضافة طلب صيانة'}
      </button>

      {saved && (
        <div className="text-sm font-bold text-[#166534]">
          تم تسجيل الطلب {saved.code} ✓{' '}
          <a className="underline" target="_blank" rel="noreferrer"
            href={`https://wa.me/${saved.phone.replace(/\D/g, '').replace(/^0/, '20')}?text=${encodeURIComponent(
              `أهلاً ${saved.name}، تم تسجيل طلبك في الماسة برقم ${saved.code}. تقدر تتابعه من: https://elmasa-app.vercel.app`
            )}`}>
            ابعت رقم الطلب للعميل واتساب
          </a>
          {dispatch && (
            <a className="underline mr-3" target="_blank" rel="noreferrer" href={dispatch}>
              ابعت الطلب للفني واتساب
            </a>
          )}
        </div>
      )}

      {open && (
        <form onSubmit={(e) => void submit(e)} className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input className={field} placeholder="اسم العميل" aria-label="اسم العميل" value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input className={field} placeholder="رقم التليفون" aria-label="رقم التليفون" inputMode="tel"
            value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <select className={field} aria-label="نوع الخدمة" value={serviceId}
            onChange={(e) => setServiceId(e.target.value)}>
            {SERVICES.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
          </select>
          <select className={field} aria-label="المنطقة" value={area} onChange={(e) => setArea(e.target.value)}>
            {SERVICE_AREAS.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
          <input className={`${field} sm:col-span-2`} placeholder="العنوان" aria-label="العنوان"
            value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          <input type="date" className={field} aria-label="التاريخ" value={date}
            onChange={(e) => setDate(e.target.value)} />
          <input className={field} placeholder="الميعاد (مثلاً ١٠ الصبح)" aria-label="الميعاد" value={slot}
            onChange={(e) => setSlot(e.target.value)} />
          <textarea className={`${field} sm:col-span-2 h-20 py-2`} placeholder="وصف المشكلة" aria-label="وصف المشكلة"
            value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          <select className={field} aria-label="الفني" value={techId} onChange={(e) => setTechId(e.target.value)}>
            <option value="">من غير توجيه (الفنيين يقدموا عروض)</option>
            {technicians.map((t) => <option key={t.id} value={t.id}>{t.name} — {t.phone}</option>)}
          </select>
          <input type="number" min={0} className={field} aria-label="سعر الفني" placeholder="سعر الفني (اختياري)"
            disabled={!tech} value={price} onChange={(e) => setPrice(e.target.value)} />
          {tech && total > 0 && (
            <p className="sm:col-span-2 text-xs font-bold">
              العميل يدفع {total} ج · للفني {techSplit(total, tech.commissionRate).baseAmount} ج · للتطبيق{' '}
              {techSplit(total, tech.commissionRate).appShare} ج
            </p>
          )}
          {error && <p role="alert" className="sm:col-span-2 text-xs font-bold text-[#B91C1C]">{error}</p>}
          <button type="submit" disabled={busy}
            className="sm:col-span-2 h-11 rounded-lg bg-[#15803D] text-white text-sm font-bold cursor-pointer disabled:opacity-50">
            {busy ? 'جاري الحفظ...' : 'حفظ الطلب'}
          </button>
        </form>
      )}
    </div>
  );
}
