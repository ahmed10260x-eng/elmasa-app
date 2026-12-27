import { MessageCircle, Phone } from 'lucide-react';
import {
  extractBaseAndMarkup, StoreOrder, StoreOrderStatus, STORE_ORDER_STATUS_LABELS,
  STORE_PAYMENT_METHOD_LABELS, STORE_PAYMENT_STATUS_LABELS,
} from '../data/services';
import { buildStoreOrderCustomerWhatsAppUrl } from '../services/requestsApi';

const money = (n: number) => `${n.toLocaleString('ar-EG')} ج.م`;

// طلب العميل الواحد (نفس رقم الفاتورة) يظهر كارت واحد بكل أصنافه
export function OrderGroupsList({
  orders, rate, busy, onAccept, onStatus, onCancelItem, onInvoice,
}: {
  orders: StoreOrder[];
  rate: number;
  busy: boolean;
  onAccept: (lines: StoreOrder[]) => void;
  onStatus: (lines: StoreOrder[], status: StoreOrderStatus) => void;
  onCancelItem: (order: StoreOrder) => void;
  onInvoice: (order: StoreOrder) => void;
}) {
  const groups = new Map<string, StoreOrder[]>();
  for (const o of orders) {
    const key = o.invoiceCode || o.id;
    groups.set(key, [...(groups.get(key) ?? []), o]);
  }

  return (
    <div className="space-y-3">
      {[...groups.entries()].map(([key, all]) => {
        const active = all.filter((o) => o.status !== 'cancelled');
        const lines = active.length ? active : all;
        const first = lines[0];
        const total = active.reduce((s, o) => s + o.totalAmount, 0);
        const { baseAmount, appShare } = extractBaseAndMarkup(total, rate);
        const pending = active.filter((o) => !o.saleRecorded);
        // حالة الكارت هي أقل حالة بين أصنافه
        const order: StoreOrderStatus[] = ['new', 'confirmed', 'delivered'];
        const status: StoreOrderStatus = !active.length
          ? 'cancelled'
          : order[Math.min(...active.map((o) => order.indexOf(o.status)))];
        return (
          <div key={key} className="p-4 bg-white border border-[#D9E4F5] rounded-xl space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#5B626D]">
              <span dir="ltr" className="font-bold text-[#0B57C2]">{first.invoiceCode || first.referenceCode}</span>
              <span className="font-bold text-[#0A1F4D]">{STORE_ORDER_STATUS_LABELS[status]}</span>
              {first.paymentMethod && (
                <span>
                  {STORE_PAYMENT_METHOD_LABELS[first.paymentMethod]}
                  {first.paymentMethod !== 'cod' && first.paymentStatus
                    ? ` — ${STORE_PAYMENT_STATUS_LABELS[first.paymentStatus]}`
                    : ''}
                </span>
              )}
            </div>
            <div className="text-xs text-[#5B626D]">
              العميل: <strong className="text-[#0A1F4D]">{first.customerName}</strong> · {first.area} · {first.address}
            </div>
            {first.notes && <p className="text-xs text-[#5B626D]">ملاحظات: {first.notes}</p>}

            <div className="divide-y divide-[#D9E4F5] border-y border-[#D9E4F5]">
              {all.map((o) => (
                <div key={o.id} className="py-2 flex flex-wrap items-center gap-2 text-sm">
                  <span className={`flex-1 font-bold ${o.status === 'cancelled' ? 'line-through opacity-50' : ''}`}>
                    {o.productTitle} × {o.quantity} {o.unit}
                    <span dir="ltr" className="mr-2 text-[10px] font-normal">{o.referenceCode}</span>
                  </span>
                  <span className="tabular-nums">{money(o.totalAmount)}</span>
                  {all.length > 1 && o.status !== 'cancelled' && (
                    <button type="button" disabled={busy} className="text-xs text-[#B91C1C] cursor-pointer"
                      onClick={() => {
                        if (window.confirm(`تلغي «${o.productTitle}» من الطلب؟`)) onCancelItem(o);
                      }}>
                      إلغاء الصنف
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="text-xs font-bold tabular-nums">
              الإجمالي: {money(total)} · <span className="text-[#047857]">صافي المعرض: {money(baseAmount)}</span> ·{' '}
              <span className="text-[#B45309]">إضافة التطبيق ({rate}%): {money(appShare)}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {pending.length > 0 && (
                <button type="button" disabled={busy} onClick={() => onAccept(active)}
                  className="h-9 px-3 text-xs font-bold text-white bg-[#0B57C2] rounded-lg cursor-pointer disabled:opacity-50">
                  قبول الطلب كله وعمل فاتورة واحدة
                </button>
              )}
              {active.some((o) => o.saleRecorded || o.status !== 'new') && (
                <button type="button" onClick={() => onInvoice(active[0])}
                  className="h-9 px-3 text-xs font-bold text-[#0B57C2] border border-[#0B57C2] rounded-lg cursor-pointer">
                  فاتورة العميل
                </button>
              )}
              {status !== 'cancelled' && (
                <select value={status} disabled={busy}
                  onChange={(e) => {
                    const next = e.target.value as StoreOrderStatus;
                    if (next !== 'cancelled' || window.confirm('تلغي الطلب كله؟')) onStatus(active, next);
                  }}
                  className="h-9 px-2.5 bg-white border border-[#D9E4F5] rounded-lg text-xs cursor-pointer">
                  <option value="new">طلب جديد</option>
                  <option value="confirmed">تم التأكيد والتجهيز</option>
                  <option value="delivered">تم التسليم</option>
                  <option value="cancelled">ملغي</option>
                </select>
              )}
              <a target="_blank" rel="noopener noreferrer"
                href={buildStoreOrderCustomerWhatsAppUrl({
                  ...first,
                  productTitle: lines.map((o) => `${o.productTitle} × ${o.quantity}`).join('، '),
                  quantity: 1,
                  totalAmount: total,
                })}
                className="h-9 px-3 inline-flex items-center gap-1 text-xs font-semibold text-white bg-[#15803D] rounded-lg">
                <MessageCircle className="w-3.5 h-3.5" /> واتساب
              </a>
              <a href={`tel:${first.phone}`}
                className="h-9 px-2.5 inline-flex items-center gap-1 text-xs border border-[#D9E4F5] rounded-lg">
                <Phone className="w-3.5 h-3.5" /> اتصال
              </a>
            </div>
          </div>
        );
      })}
    </div>
  );
}
