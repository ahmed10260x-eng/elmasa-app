import { useEffect, useState } from 'react';
import { CALC_MATERIALS } from '../data/calculatorExtras';
import { PLUMBING_CATALOG_TEMPLATES } from '../data/plumbingCatalog';
import { FinishScope, MerchantProduct } from '../data/services';
import { fetchPublicMerchantProducts } from '../services/requestsApi';

const CART_KEY = 'almasa_store_cart_v1'; // نفس مفتاح سلة المتجر

export function CalculatorMaterials({
  bathrooms, kitchens, scope, onOpenStore,
}: {
  bathrooms: number;
  kitchens: number;
  scope: FinishScope;
  onOpenStore: () => void;
}) {
  const [products, setProducts] = useState<MerchantProduct[] | null>(null);
  const [brand, setBrand] = useState('');
  const brands = [...new Set((products ?? []).map((p) => p.brand).filter(Boolean))] as string[];

  useEffect(() => {
    let active = true;
    fetchPublicMerchantProducts()
      .then((p) => active && setProducts(p.filter((x) => x.available && x.stockQuantity !== 0)))
      .catch(() => active && setProducts([]));
    return () => { active = false; };
  }, []);

  const needed = CALC_MATERIALS.filter(
    (m) => scope === 'full_finishing' || (scope === 'rough_in') === (m.phase === 'rough')
  )
    .map((m) => {
      const item = PLUMBING_CATALOG_TEMPLATES.find((c) => c.id === m.key);
      return item ? { ...item, qty: m.bath * bathrooms + m.kitchen * kitchens } : null;
    })
    .filter((m): m is NonNullable<typeof m> => !!m && m.qty > 0);

  // المعرض اللي عنده أكبر عدد من الخامات، ولو اتساووا فالأرخص
  const shops = [...new Set((products ?? []).map((p) => p.partnerId))].map((id) => {
    const own = (products ?? []).filter((p) => p.partnerId === id);
    const lines = needed.flatMap((n) => {
      // الماركة المختارة أولاً، ولو مش موجودة فالأرخص
      const matches = own
        .filter((x) => (x.catalogKey ? x.catalogKey.split('~')[0] === n.id : x.title === n.title))
        .sort((a, b) => Number(b.brand === brand) - Number(a.brand === brand) || a.price - b.price);
      const p = matches[0];
      return p ? [{ product: p, quantity: Math.min(n.qty, p.stockQuantity ?? n.qty), key: n.id }] : [];
    });
    return { name: own[0].shopName, lines, total: lines.reduce((s, l) => s + l.product.price * l.quantity, 0) };
  });
  const best = shops.filter((s) => s.lines.length).sort((a, b) => b.lines.length - a.lines.length || a.total - b.total)[0];

  const order = () => {
    if (!best) return;
    try {
      const old = localStorage.getItem(CART_KEY);
      if (old && old !== '[]' && !window.confirm('السلة فيها أصناف. تستبدلها بقائمة الخامات؟')) return;
      localStorage.setItem(
        CART_KEY,
        JSON.stringify(best.lines.map(({ product, quantity }) => {
          const { imageData: _img, ...snapshot } = product;
          return { productId: product.id, quantity, productSnapshot: snapshot };
        }))
      );
    } catch {
      window.alert('تعذر تجهيز السلة. أضف الأصناف من المتجر.');
    }
    onOpenStore();
  };

  return (
    <details className="p-4 bg-white border border-[#E2E8F0] rounded-xl text-sm">
      <summary className="font-bold cursor-pointer">قائمة الخامات التقريبية ({needed.length} صنف)</summary>
      {brands.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {['', ...brands].map((b) => (
            <button key={b} type="button" onClick={() => setBrand(b)}
              className={`h-8 px-3 rounded-full border text-xs font-bold cursor-pointer ${
                brand === b ? 'bg-[#0B57C2] text-white border-[#0B57C2]' : 'border-[#D9E4F5]'
              }`}>
              {b || 'الأرخص'}
            </button>
          ))}
        </div>
      )}
      <ul className="mt-3 divide-y divide-[#E2E8F0]">
        {needed.map((n) => {
          const line = best?.lines.find((l) => l.key === n.id);
          return (
            <li key={n.id} className="py-2 flex flex-wrap justify-between gap-2 text-xs">
              <span className="font-bold">
                {n.title} × {n.qty} {n.unit}
                {line?.product.brand && <span className="text-[#0B57C2]"> — {line.product.brand}</span>}
              </span>
              <span>
                {line
                  ? `${(line.product.price * line.quantity).toLocaleString('ar-EG')} ج.م${line.quantity < n.qty ? ` (المتاح ${line.quantity})` : ''}`
                  : 'غير متوفر حالياً'}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="my-2 text-xs text-[#526071]">الكميات تقديرية، والفني بيأكدها بعد المعاينة.</p>
      {products === null && <p className="text-xs">جاري تحميل أسعار المعارض...</p>}
      {best ? (
        <button type="button" onClick={order}
          className="w-full py-3 rounded-xl bg-[#0B57C2] text-white text-sm font-bold cursor-pointer">
          اطلب المتاح من {best.name} — {best.total.toLocaleString('ar-EG')} ج.م
        </button>
      ) : (
        products !== null && <p className="text-xs">مفيش معرض عارض الخامات دي دلوقتي.</p>
      )}
    </details>
  );
}
