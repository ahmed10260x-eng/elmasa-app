import { useState } from 'react';
import { MerchantProduct } from '../data/services';
import { downloadCsv } from '../services/exportCsv';
import { setProductStock } from '../services/requestsApi';

const KEY = 'almasa-low-stock';
const readLimit = () => {
  try {
    return Number(localStorage.getItem(KEY)) || 5;
  } catch {
    return 5;
  }
};

export function InventoryTab({
  products,
  onProductsChanged,
}: {
  products: MerchantProduct[];
  onProductsChanged: (next: MerchantProduct[]) => void;
}) {
  const [limit, setLimit] = useState(readLimit);
  const [search, setSearch] = useState('');
  const [onlyShort, setOnlyShort] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');

  const isShort = (p: MerchantProduct) =>
    typeof p.stockQuantity === 'number' && p.stockQuantity <= limit;
  const short = products.filter(isShort);
  const out = short.filter((p) => p.stockQuantity === 0);
  const value = products.reduce((s, p) => s + p.price * (p.stockQuantity ?? 0), 0);
  const q = search.trim().toLowerCase();
  const rows = products.filter(
    (p) =>
      (!onlyShort || isShort(p)) &&
      `${p.title} ${p.brand ?? ''} ${p.category}`.toLowerCase().includes(q)
  );
  const field = 'h-10 px-3 bg-white border border-[#D9E4F5] rounded-lg text-sm';
  const button = 'h-10 px-3 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50';

  // add = وارد جديد يتجمع على الرصيد، وإلا فهو الرصيد بعد الجرد
  const save = async (p: MerchantProduct, add: boolean) => {
    const raw = (drafts[p.id] ?? '').trim();
    const n = Math.round(Number(raw));
    if (!raw || !Number.isFinite(n) || n < 0) return setError('اكتب رقم صحيح للكمية.');
    setBusyId(p.id);
    setError('');
    try {
      const qty = await setProductStock(p.id, n, add);
      onProductsChanged(products.map((x) => (x.id === p.id ? { ...x, stockQuantity: qty } : x)));
      setDrafts((d) => ({ ...d, [p.id]: '' }));
    } catch {
      setError('تعذر حفظ الكمية. تأكد من الإنترنت وحاول مرة أخرى.');
    } finally {
      setBusyId('');
    }
  };

  const shortageText = () =>
    'كشف النواقص:\n' +
    short.map((p) => `- ${p.title}${p.brand ? ` (${p.brand})` : ''}: المتبقي ${p.stockQuantity}`).join('\n');

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-center text-xs font-bold">
        {[
          ['عدد الأصناف', products.length],
          ['ناقص', short.length],
          ['خلصان', out.length],
          ['قيمة المخزون بسعر البيع', `${value.toLocaleString('ar-EG')} ج`],
        ].map(([label, v]) => (
          <div key={label} className="p-3 bg-white border border-[#D9E4F5] rounded-xl">
            <div className="text-lg tabular-nums">{v}</div>
            {label}
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
        <input className={`${field} flex-1 min-w-40`} placeholder="ابحث عن صنف" value={search}
          onChange={(e) => setSearch(e.target.value)} />
        <label>
          نبهني عند{' '}
          <input type="number" min={1} className={`${field} w-20`} value={limit}
            onChange={(e) => {
              const n = Math.max(1, Number(e.target.value) || 1);
              setLimit(n);
              try {
                localStorage.setItem(KEY, String(n));
              } catch {
                /* التخزين غير متاح */
              }
            }} />
        </label>
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={onlyShort} onChange={(e) => setOnlyShort(e.target.checked)} />
          النواقص فقط
        </label>
        {short.length > 0 && (
          <>
            <button type="button" className={`${button} border border-[#D9E4F5] bg-white`}
              onClick={() =>
                downloadCsv('النواقص', [
                  ['الصنف', 'الصنع', 'الوحدة', 'المتبقي'],
                  ...short.map((p) => [p.title, p.brand ?? '', p.unit, p.stockQuantity ?? 0]),
                ])
              }>
              كشف النواقص Excel
            </button>
            <a className={`${button} inline-flex items-center bg-[#065F46] text-white`} target="_blank"
              rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(shortageText())}`}>
              إرسال النواقص واتساب
            </a>
          </>
        )}
      </div>

      {error && <p role="alert" className="text-xs font-bold text-[#B91C1C]">{error}</p>}

      {rows.length === 0 && (
        <p className="text-sm text-center py-8">
          {products.length === 0 ? 'ضيف أصنافك من تبويب «الأصناف والأسعار» الأول.' : 'مفيش أصناف مطابقة.'}
        </p>
      )}

      {rows.map((p) => (
        <div key={p.id}
          className={`flex flex-wrap items-center gap-2 p-3 rounded-xl border ${
            isShort(p) ? 'bg-[#FFFBEB] border-[#FDE68A]' : 'bg-white border-[#D9E4F5]'
          }`}>
          <div className="flex-1 min-w-48">
            <div className="text-sm font-bold">{p.title}</div>
            <div className="text-xs">
              {p.brand ? `${p.brand} · ` : ''}
              الرصيد: <strong className="tabular-nums">{p.stockQuantity ?? 'غير مسجل'}</strong> {p.unit}
            </div>
          </div>
          <input type="number" min={0} inputMode="numeric" aria-label={`كمية ${p.title}`}
            className={`${field} w-24`} placeholder="الكمية" value={drafts[p.id] ?? ''}
            onChange={(e) => setDrafts((d) => ({ ...d, [p.id]: e.target.value }))} />
          <button type="button" disabled={busyId === p.id} onClick={() => void save(p, true)}
            className={`${button} bg-[#0B57C2] text-white`}>
            إضافة وارد
          </button>
          <button type="button" disabled={busyId === p.id} onClick={() => void save(p, false)}
            className={`${button} border border-[#D9E4F5] bg-white`}>
            تعديل الرصيد
          </button>
        </div>
      ))}
    </div>
  );
}
