import { FormEvent, useEffect, useState } from 'react';
import {
  extractBaseAndMarkup, MerchantProduct, PartnerInvoice, StoreOrder,
} from '../data/services';
import {
  addLedgerEntry, deleteLedgerEntry, LedgerEntry, saveCost, subscribeCosts, subscribeLedger,
} from '../services/booksApi';
import { downloadCsv } from '../services/exportCsv';

const money = (n: number) => `${Math.round(n).toLocaleString('ar-EG')} ج`;
const field = 'h-10 px-3 bg-white border border-[#D9E4F5] rounded-lg text-sm';
const button = 'h-10 px-3 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50';
const card = 'p-3 bg-white border border-[#D9E4F5] rounded-xl';

export function AccountsTab({
  uid, rate, shopName, products, invoices, orders,
}: {
  uid: string;
  rate: number;
  shopName: string;
  products: MerchantProduct[];
  invoices: PartnerInvoice[];
  orders: StoreOrder[];
}) {
  const [view, setView] = useState<'profit' | 'debts'>('debts');
  const [costs, setCosts] = useState<Record<string, number>>({});
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [form, setForm] = useState({ customerName: '', phone: '', amount: '', note: '' });
  const [open, setOpen] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const fail = () =>
      setError('دفتر الحسابات لسه مش متفعل أو مفيش إنترنت. لازم قواعد قاعدة البيانات الجديدة تتنشر.');
    const a = subscribeCosts(uid, setCosts, fail);
    const b = subscribeLedger(uid, setLedger, fail);
    return () => { a(); b(); };
  }, [uid]);

  // صافي التاجر = سعر العميل من غير إضافة التطبيق
  const net = (total: number) => extractBaseAndMarkup(total, rate).baseAmount;

  // ربح الشهر: فواتير المحل + طلبات التطبيق المقبولة، بسعر الشراء المسجل حالياً
  const now = new Date();
  const thisMonth = (iso: string) => {
    const d = new Date(iso);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  };
  const lines = [
    // فواتير المحل الجديدة (saleId يبدأ بـ none_) من غير نسبة
    ...invoices
      .filter((i) => thisMonth(i.createdAt))
      .flatMap((i) => i.items.map((l) => ({ ...l, noFee: i.saleId.startsWith('none_') }))),
    ...orders
      .filter((o) => o.saleRecorded && o.status !== 'cancelled' && thisMonth(o.createdAt))
      .map((o) => ({ productId: o.productId, quantity: o.quantity, lineTotal: o.totalAmount, noFee: false })),
  ];
  let profit = 0;
  let unknown = 0;
  for (const l of lines) {
    const cost = l.productId ? costs[l.productId] : undefined;
    if (cost === undefined) unknown += 1;
    else profit += (l.noFee ? l.lineTotal : net(l.lineTotal)) - cost * l.quantity;
  }

  // تجميع العملاء بالهاتف، ولو مفيش هاتف فبالاسم
  const customers = new Map<string, { name: string; phone: string; balance: number; entries: LedgerEntry[] }>();
  for (const e of ledger) {
    const key = e.phone || e.customerName;
    const c = customers.get(key) ?? { name: e.customerName, phone: e.phone, balance: 0, entries: [] };
    c.balance += e.amount;
    c.entries.push(e);
    customers.set(key, c);
  }
  const q = search.trim().toLowerCase();
  const list = [...customers.entries()]
    .filter(([, c]) => `${c.name} ${c.phone}`.toLowerCase().includes(q))
    .sort((a, b) => b[1].balance - a[1].balance);
  const totalDebt = [...customers.values()].reduce((s, c) => s + Math.max(0, c.balance), 0);

  const submit = async (e: FormEvent, sign: 1 | -1) => {
    e.preventDefault();
    const amount = Number(form.amount);
    const name = form.customerName.trim();
    if (name.length < 2 || !(amount > 0)) return setError('اكتب اسم العميل ومبلغ أكبر من صفر.');
    setBusy(true);
    setError('');
    try {
      await addLedgerEntry(uid, {
        customerName: name.slice(0, 100),
        phone: form.phone.replace(/[^\d+]/g, '').slice(0, 20),
        amount: sign * amount,
        note: form.note.trim().slice(0, 200),
      });
      setForm({ customerName: '', phone: '', amount: '', note: '' });
    } catch {
      setError('تعذر الحفظ. تأكد من الإنترنت ومن تفعيل دفتر الحسابات.');
    } finally {
      setBusy(false);
    }
  };

  const remind = (name: string, phone: string, balance: number) => {
    const n = phone.replace(/\D/g, '').replace(/^0/, '20');
    const text = `أهلاً ${name}، برجاء العلم إن الرصيد المستحق لـ ${shopName} هو ${money(balance)}. شكراً لتعاملك معنا.`;
    return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
  };

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        {([['debts', 'حسابات الآجل'], ['profit', 'سعر الشراء والربح']] as const).map(([k, label]) => (
          <button key={k} type="button" onClick={() => setView(k)}
            className={`${button} ${view === k ? 'bg-[#0B57C2] text-white' : 'border border-[#D9E4F5] bg-white'}`}>
            {label}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="text-xs font-bold text-[#B91C1C]">{error}</p>}

      {view === 'debts' && (
        <>
          <div className={`${card} text-sm font-bold`}>إجمالي اللي لك عند العملاء: {money(totalDebt)}</div>
          <form className={`${card} flex flex-wrap gap-2`} onSubmit={(e) => void submit(e, 1)}>
            {([['customerName', 'اسم العميل'], ['phone', 'رقم الهاتف'], ['amount', 'المبلغ'], ['note', 'ملاحظة أو رقم الفاتورة']] as const).map(([k, label]) => (
              <input key={k} className={`${field} flex-1 min-w-32`} placeholder={label} aria-label={label}
                type={k === 'amount' ? 'number' : 'text'} min={k === 'amount' ? 0 : undefined} step="any"
                value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
            ))}
            <button type="submit" disabled={busy} className={`${button} bg-[#B91C1C] text-white`}>
              تسجيل آجل
            </button>
            <button type="button" disabled={busy} onClick={(e) => void submit(e, -1)}
              className={`${button} bg-[#065F46] text-white`}>
              تسجيل دفعة
            </button>
          </form>
          <div className="flex gap-2">
            <input className={`${field} flex-1`} placeholder="ابحث عن عميل" value={search}
              onChange={(e) => setSearch(e.target.value)} />
            <button type="button" className={`${button} border border-[#D9E4F5] bg-white`}
              onClick={() =>
                downloadCsv('الآجل', [
                  ['العميل', 'الهاتف', 'التاريخ', 'المبلغ', 'ملاحظة'],
                  ...ledger.map((e) => [e.customerName, e.phone, e.createdAt.toLocaleDateString('en-CA'), e.amount, e.note]),
                ])
              }>
              تصدير Excel
            </button>
          </div>
          {list.length === 0 && <p className="text-sm text-center py-6">مفيش حسابات لسه. سجل أول آجل من فوق.</p>}
          {list.map(([key, c]) => (
            <div key={key} className={card}>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex-1 text-sm font-bold">
                  {c.name} <span dir="ltr" className="font-normal">{c.phone}</span>
                </div>
                <strong className={c.balance > 0 ? 'text-[#B91C1C]' : 'text-[#065F46]'}>
                  {c.balance > 0 ? `عليه ${money(c.balance)}` : c.balance < 0 ? `له ${money(-c.balance)}` : 'خالص'}
                </strong>
                <button type="button" className={`${button} border border-[#D9E4F5]`}
                  onClick={() => { setOpen(open === key ? '' : key); setForm({ customerName: c.name, phone: c.phone, amount: '', note: '' }); }}>
                  كشف الحساب
                </button>
                {c.balance > 0 && c.phone && (
                  <a className={`${button} inline-flex items-center bg-[#065F46] text-white`} target="_blank"
                    rel="noreferrer" href={remind(c.name, c.phone, c.balance)}>
                    تذكير واتساب
                  </a>
                )}
              </div>
              {open === key && c.entries.map((e) => (
                <div key={e.id} className="flex flex-wrap gap-3 pt-2 mt-2 border-t border-[#D9E4F5] text-xs">
                  <span>{e.createdAt.toLocaleDateString('ar-EG')}</span>
                  <span className="font-bold">{e.amount > 0 ? 'آجل' : 'دفعة'} {money(Math.abs(e.amount))}</span>
                  <span className="flex-1">{e.note}</span>
                  <button type="button" className="text-[#B91C1C] cursor-pointer"
                    onClick={() => {
                      if (window.confirm('تمسح الحركة دي؟')) {
                        void deleteLedgerEntry(uid, e.id).catch(() => setError('تعذر المسح.'));
                      }
                    }}>
                    مسح
                  </button>
                </div>
              ))}
            </div>
          ))}
        </>
      )}

      {view === 'profit' && (
        <>
          <div className={`${card} text-sm font-bold`}>
            ربح الشهر ده التقريبي: {money(profit)}
            <p className="text-xs font-normal">
              بعد خصم سعر الشراء الحالي، وإضافة التطبيق ({rate}%) من طلبات التطبيق بس.
              {unknown > 0 && ` فيه ${unknown} بند مش محسوب لأن سعر شرائه مش مسجل.`}
            </p>
          </div>
          <input className={`${field} w-full`} placeholder="ابحث عن صنف" value={search}
            onChange={(e) => setSearch(e.target.value)} />
          {products.filter((p) => p.title.toLowerCase().includes(q)).map((p) => {
            const cost = costs[p.id];
            return (
              <div key={p.id} className={`${card} flex flex-wrap items-center gap-2`}>
                <div className="flex-1 min-w-48">
                  <div className="text-sm font-bold">{p.title}</div>
                  <div className="text-xs">
                    صافيك من البيع: {money(net(p.price))}
                    {cost !== undefined && ` · الشراء: ${money(cost)} · الربح: ${money(net(p.price) - cost)}`}
                  </div>
                </div>
                <input type="number" min={0} step="any" className={`${field} w-28`} placeholder="سعر الشراء"
                  aria-label={`سعر شراء ${p.title}`} value={drafts[p.id] ?? ''}
                  onChange={(e) => setDrafts({ ...drafts, [p.id]: e.target.value })} />
                <button type="button" className={`${button} bg-[#0B57C2] text-white`}
                  onClick={() => {
                    const n = Number(drafts[p.id]);
                    if (!drafts[p.id] || !(n >= 0)) return setError('اكتب سعر شراء صحيح.');
                    setError('');
                    void saveCost(uid, p.id, n)
                      .then(() => setDrafts((d) => ({ ...d, [p.id]: '' })))
                      .catch(() => setError('تعذر الحفظ. تأكد من تفعيل دفتر الحسابات.'));
                  }}>
                  حفظ
                </button>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
