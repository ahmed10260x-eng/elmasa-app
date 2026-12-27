import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  FileText,
  Loader2,
  MessageCircle,
  Minus,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  extractBaseAndMarkup,
  MerchantProduct,
  Partner,
  PartnerInvoice,
  PartnerInvoiceLine,
  PRODUCT_UNITS,
  STORE_PAYMENT_METHOD_LABELS,
  StorePaymentMethod,
} from '../data/services';
import {
  buildPartnerInvoiceWhatsAppUrl,
  createPartnerDirectInvoice,
  markPartnerInvoicePrinted,
} from '../services/requestsApi';
import { downloadInvoiceImage } from '../services/invoiceImage';

interface PrintablePartnerInvoiceModalProps {
  invoice: PartnerInvoice | null;
  onClose: () => void;
  onInvoicePrinted?: (invoiceId: string) => void;
  isAdminView?: boolean;
  isCustomerView?: boolean;
}

export function PrintablePartnerInvoiceModal({
  invoice,
  onClose,
  onInvoicePrinted,
  isAdminView = false,
  isCustomerView = false,
}: PrintablePartnerInvoiceModalProps) {
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    if (!invoice) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.body.classList.add('almasa-printing-invoice');
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.classList.remove('almasa-printing-invoice');
    };
  }, [invoice]);

  if (!invoice) return null;

  const dateLabel = new Date(invoice.createdAt).toLocaleString('ar-EG', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const handlePrint = async () => {
    if (isCustomerView || invoice.id.startsWith('order_')) {
      window.print();
      return;
    }
    setPrinting(true);
    try {
      await markPartnerInvoicePrinted(invoice.id);
      onInvoicePrinted?.(invoice.id);
    } catch {
      // Still allow printing even if tracking update transiently fails
    } finally {
      setPrinting(false);
    }
    setTimeout(() => {
      window.print();
    }, 80);
  };

  return createPortal(
    <div
      className="almasa-print-portal fixed inset-0 z-50 bg-[#0A1F4D]/65 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={`فاتورة ${invoice.invoiceCode}`}
      onClick={onClose}
    >
      <div
        className="almasa-print-portal-card bg-white border border-[#D9E4F5] rounded-2xl w-full max-w-2xl max-h-[92dvh] flex flex-col shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal toolbar (hidden on print) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[#D9E4F5] bg-[#F8FAFF]">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-[#0A1F4D]">
            <FileText className="w-4 h-4 text-[#0B57C2]" />
            <span>معاينة الفاتورة</span>
            <span dir="ltr" className="text-[#0B57C2] tabular-nums">
              {invoice.invoiceCode}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={printing}
              onClick={() => void handlePrint()}
              className="h-9 px-3.5 rounded-lg bg-[#0B57C2] hover:bg-[#0D2F62] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {printing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Printer className="w-3.5 h-3.5" />
              )}
              <span>طباعة الفاتورة</span>
            </button>
            <button
              type="button"
              onClick={() =>
                void downloadInvoiceImage(invoice, !isCustomerView).catch(() =>
                  window.alert('تعذر حفظ الصورة. حاول مرة أخرى.')
                )
              }
              className="h-9 px-3.5 rounded-lg border border-[#0B57C2] text-[#0B57C2] text-xs font-bold cursor-pointer"
            >
              حفظ كصورة
            </button>
            {!isCustomerView && (
            <a
              href={buildPartnerInvoiceWhatsAppUrl(invoice)}
              target="_blank"
              rel="noopener noreferrer"
              className="h-9 px-3 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>واتساب</span>
            </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="w-9 h-9 rounded-lg hover:bg-[#D9E4F5] flex items-center justify-center text-[#5B626D] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Invoice Area (STRICTLY ZERO commission mention!) */}
        <div
          id="printable-invoice"
          className="flex-1 overflow-y-auto p-5 sm:p-8 space-y-6 text-[#0A1F4D] bg-white"
        >
          <div className="print-keep-together flex flex-wrap print:flex-nowrap items-start justify-between gap-4 border-b-2 border-[#0A1F4D]/15 pb-4">
            <div className="flex items-center gap-3">
              <img src="/logo.png" alt="شعار الماسة" width={80} height={80} className="shrink-0" />
              <div className="space-y-1">
              <div className="text-lg sm:text-2xl font-display font-extrabold text-[#0A1F4D]">
                {invoice.shopName}
              </div>
              <p className="text-xs text-[#5B626D]">
                أحد المعارض المعتمدة لدى شركة الماسة للخدمات الفنية
              </p>
              {invoice.shopPhone && (
                <p className="text-xs text-[#5B626D] tabular-nums" dir="ltr">
                  {invoice.shopPhone}
                </p>
              )}
              </div>
            </div>
            <div className="text-left sm:text-right space-y-1">
              <div className="text-sm font-extrabold text-[#0B57C2]">فاتورة بيع للعميل</div>
              <div dir="ltr" className="text-sm font-bold tabular-nums text-[#0A1F4D]">
                {invoice.invoiceCode}
              </div>
              <div className="text-[11px] text-[#5B626D]">{dateLabel}</div>
            </div>
          </div>

          {!isCustomerView && (
          <div className="print-keep-together grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-3 bg-[#F8FAFF] border border-[#D9E4F5] rounded-xl p-3.5 text-xs">
            <div>
              <span className="text-[#5B626D] block mb-0.5">اسم العميل</span>
              <strong className="text-sm text-[#0A1F4D]">{invoice.customerName}</strong>
            </div>
            <div>
              <span className="text-[#5B626D] block mb-0.5">رقم الهاتف</span>
              <strong dir="ltr" className="text-sm text-[#0A1F4D] tabular-nums">
                {invoice.customerPhone || '—'}
              </strong>
            </div>
            <div>
              <span className="text-[#5B626D] block mb-0.5">طريقة الدفع</span>
              <strong className="text-sm text-[#0A1F4D]">
                {STORE_PAYMENT_METHOD_LABELS[invoice.paymentMethod]}
              </strong>
            </div>
          </div>
          )}

          <div className="print-table-wrap border border-[#D9E4F5] rounded-xl overflow-hidden">
            <table className="w-full text-xs sm:text-sm text-right border-collapse">
              <thead className="bg-[#F1F6FD] text-[#0A1F4D]">
                <tr>
                  <th className="py-2.5 px-3 font-extrabold w-10">#</th>
                  <th className="py-2.5 px-3 font-extrabold">الصنف</th>
                  <th className="py-2.5 px-3 font-extrabold text-center">الكمية</th>
                  <th className="py-2.5 px-3 font-extrabold text-center">سعر الوحدة</th>
                  <th className="py-2.5 px-3 font-extrabold text-left">الإجمالي</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D9E4F5]">
                {invoice.items.map((item, idx) => (
                  <tr key={`${item.title}_${idx}`}>
                    <td className="py-2.5 px-3 tabular-nums text-[#5B626D]">{idx + 1}</td>
                    <td className="py-2.5 px-3 font-bold text-[#0A1F4D]">{item.title}</td>
                    <td className="py-2.5 px-3 text-center tabular-nums">
                      {item.quantity} {item.unit}
                    </td>
                    <td className="py-2.5 px-3 text-center tabular-nums">
                      {item.unitPrice.toLocaleString('ar-EG')} ج.م
                    </td>
                    <td className="py-2.5 px-3 text-left font-extrabold tabular-nums">
                      {item.lineTotal.toLocaleString('ar-EG')} ج.م
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="print-keep-together flex flex-wrap print:flex-nowrap items-center justify-between gap-4 pt-2 border-t-2 border-[#0A1F4D]/15">
            <div className="text-xs text-[#5B626D] space-y-1 max-w-md">
              {invoice.notes && (
                <p>
                  <strong className="text-[#0A1F4D]">ملاحظات:</strong> {invoice.notes}
                </p>
              )}
              <p>شكراً لتعاملكم مع {invoice.shopName} عبر منصة الماسة للخدمات الفنية.</p>
            </div>
            <div className="bg-[#0A1F4D] text-white rounded-xl px-5 py-3 text-center min-w-[180px]">
              <div className="text-[11px] text-white/75">الإجمالي النهائي</div>
              <div className="text-xl sm:text-2xl font-extrabold tabular-nums">
                {invoice.totalAmount.toLocaleString('ar-EG')} ج.م
              </div>
            </div>
          </div>

          {isAdminView && (
            <div className="no-print p-3 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E] flex flex-wrap items-center justify-between gap-2">
              <span>
                عدد مرات الطباعة: <strong>{invoice.printedCount}</strong>
              </span>
              {invoice.lastPrintedAt && (
                <span>
                  آخر طباعة:{' '}
                  <strong>
                    {new Date(invoice.lastPrintedAt).toLocaleString('ar-EG', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </strong>
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

interface PartnerInvoiceTabProps {
  partner: Partner;
  products: MerchantProduct[];
  invoices: PartnerInvoice[];
  onInvoiceCreated: (invoice: PartnerInvoice) => void;
  onInvoicePrinted: (invoiceId: string) => void;
}

export function PartnerInvoiceTab({
  partner,
  products,
  invoices,
  onInvoiceCreated,
  onInvoicePrinted,
}: PartnerInvoiceTabProps) {
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<StorePaymentMethod>('cod');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<PartnerInvoiceLine[]>([]);

  // Quick picker from catalog
  const [catalogSearch, setCatalogSearch] = useState('');

  // Custom manual line
  const [manualTitle, setManualTitle] = useState('');
  const [manualUnit, setManualUnit] = useState<string>(PRODUCT_UNITS[0]);
  const [manualQty, setManualQty] = useState('1');
  const [manualNetPrice, setManualNetPrice] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [previewInvoice, setPreviewInvoice] = useState<PartnerInvoice | null>(null);

  const matchingCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    const available = products.filter((p) => p.available);
    if (!q) return available.slice(0, 12);
    return available
      .filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
      )
      .slice(0, 20);
  }, [products, catalogSearch]);

  const invoiceTotal = useMemo(
    () => lines.reduce((sum, l) => sum + l.lineTotal, 0),
    [lines]
  );

  const handleAddCatalogProduct = (product: MerchantProduct) => {
    setError(null);
    setSuccessMsg(null);
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.productId === product.id);
      if (idx !== -1) {
        const next = [...prev];
        const qty = Math.min(1000, next[idx].quantity + 1);
        next[idx] = {
          ...next[idx],
          quantity: qty,
          lineTotal: Math.round(qty * next[idx].unitPrice),
        };
        return next;
      }
      // في المحل البيع بسعر المعرض من غير إضافة التطبيق
      const shopPrice = Math.round(
        extractBaseAndMarkup(product.price, partner.commissionRate).baseAmount
      );
      return [
        ...prev,
        {
          productId: product.id,
          title: product.title,
          unit: product.unit,
          quantity: 1,
          unitPrice: shopPrice,
          lineTotal: shopPrice,
        },
      ];
    });
  };

  const handleAddManualLine = () => {
    setError(null);
    const title = manualTitle.trim();
    const netNum = Number(manualNetPrice) || 0;
    const qty = Math.max(1, Math.min(1000, Math.round(Number(manualQty) || 1)));
    if (title.length < 2) {
      setError('أدخل اسم الصنف اليدوي أولاً.');
      return;
    }
    if (netNum <= 0) {
      setError('أدخل سعر البيع للصنف اليدوي.');
      return;
    }
    const customerUnitPrice = Math.round(netNum);
    setLines((prev) => [
      ...prev,
      {
        title,
        unit: manualUnit,
        quantity: qty,
        unitPrice: customerUnitPrice,
        lineTotal: Math.round(qty * customerUnitPrice),
      },
    ]);
    setManualTitle('');
    setManualQty('1');
    setManualNetPrice('');
  };

  const updateLineQty = (idx: number, nextQty: number) => {
    const safeQty = Math.max(1, Math.min(1000, Math.round(nextQty)));
    setLines((prev) =>
      prev.map((l, i) =>
        i === idx
          ? { ...l, quantity: safeQty, lineTotal: Math.round(safeQty * l.unitPrice) }
          : l
      )
    );
  };

  const removeLine = (idx: number) => {
    setLines((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleIssueInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    if (customerName.trim().length < 2) {
      setError('أدخل اسم العميل.');
      return;
    }
    if (lines.length === 0) {
      setError('أضف صنفاً واحداً على الأقل للفاتورة.');
      return;
    }

    setSubmitting(true);
    try {
      const { invoice } = await createPartnerDirectInvoice({
        partner,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        paymentMethod,
        notes: notes.trim(),
        items: lines,
      });
      onInvoiceCreated(invoice);
      setPreviewInvoice(invoice);
      setCustomerName('');
      setCustomerPhone('');
      setNotes('');
      setLines([]);
      setSuccessMsg(
        `تم إصدار الفاتورة ${invoice.invoiceCode} وحفظها بنجاح — يمكنك طباعتها الآن.`
      );
    } catch {
      setError('تعذر إصدار الفاتورة حالياً. تأكد من تفعيل حساب المعرض وحاول مرة أخرى.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={(e) => void handleIssueInvoice(e)}
        className="p-4 sm:p-5 rounded-2xl bg-[#F8FAFF] border border-[#D9E4F5] space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-[#0A1F4D] inline-flex items-center gap-2">
            <Printer className="w-5 h-5 text-[#0B57C2]" />
            إنشاء وطباعة فاتورة مباشرة للعميل
          </h2>
          <span className="text-xs text-[#5B626D]">
            تُحفظ الفاتورة وتُطبع فوراً بدون انتظار الإدارة — وتظهر للإدارة تلقائياً للمتابعة
          </span>
        </div>

        {/* Customer info */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            required
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="اسم العميل"
            className="h-10 px-3 bg-white border border-[#D9E4F5] rounded-lg text-sm"
          />
          <input
            type="tel"
            dir="ltr"
            value={customerPhone}
            onChange={(e) => setCustomerPhone(e.target.value)}
            placeholder="هاتف العميل (اختياري)"
            className="h-10 px-3 bg-white border border-[#D9E4F5] rounded-lg text-sm text-right"
          />
          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as StorePaymentMethod)}
            className="h-10 px-3 bg-white border border-[#D9E4F5] rounded-lg text-sm"
          >
            <option value="cod">كاش / عند الاستلام</option>
            <option value="vodafone_cash">فودافون كاش</option>
            <option value="instapay">إنستاباي</option>
          </select>
        </div>

        {/* Quick pick from catalog */}
        <div className="bg-white border border-[#D9E4F5] rounded-xl p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-[#0A1F4D]">
              اختر أصنافاً من معرضك (بضغطة واحدة):
            </span>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#5B626D] absolute right-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="ابحث في أصناف معرضك..."
                className="w-full h-8 pr-8 pl-2.5 bg-[#F8FAFF] border border-[#D9E4F5] rounded-lg text-xs"
              />
            </div>
          </div>

          {matchingCatalog.length === 0 ? (
            <p className="text-xs text-[#5B626D]">
              لا توجد أصناف متاحة مطابقة — يمكنك إضافة صنف يدوي بالأسفل.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
              {matchingCatalog.map((prod) => (
                <button
                  key={prod.id}
                  type="button"
                  onClick={() => handleAddCatalogProduct(prod)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#F8FAFF] hover:bg-[#0B57C2]/10 border border-[#D9E4F5] hover:border-[#0B57C2]/40 text-xs font-bold text-[#0A1F4D] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3 h-3 text-[#0B57C2]" />
                  <span>{prod.title}</span>
                  <span className="text-[#0B57C2] tabular-nums">
                    ({Math.round(extractBaseAndMarkup(prod.price, partner.commissionRate).baseAmount).toLocaleString('ar-EG')} ج.م)
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Manual custom line */}
        <div className="bg-white border border-[#D9E4F5] rounded-xl p-3.5 space-y-2.5">
          <div className="text-xs font-extrabold text-[#0A1F4D]">
            أو إضافة صنف يدوي (فاتورة المحل من غير أي نسبة):
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_95px_80px_135px_auto] gap-2">
            <input
              type="text"
              value={manualTitle}
              onChange={(e) => setManualTitle(e.target.value)}
              placeholder="اسم الصنف"
              className="h-9 px-2.5 bg-[#F8FAFF] border border-[#D9E4F5] rounded-lg text-xs"
            />
            <select
              value={manualUnit}
              onChange={(e) => setManualUnit(e.target.value)}
              className="h-9 px-2 bg-[#F8FAFF] border border-[#D9E4F5] rounded-lg text-xs"
            >
              {PRODUCT_UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              max={1000}
              value={manualQty}
              onChange={(e) => setManualQty(e.target.value)}
              placeholder="الكمية"
              className="h-9 px-2 bg-[#F8FAFF] border border-[#D9E4F5] rounded-lg text-xs text-center tabular-nums"
            />
            <input
              type="number"
              min={1}
              value={manualNetPrice}
              onChange={(e) => setManualNetPrice(e.target.value)}
              placeholder="سعر البيع"
              className="h-9 px-2.5 bg-[#F8FAFF] border border-[#D9E4F5] rounded-lg text-xs tabular-nums"
            />
            <button
              type="button"
              onClick={handleAddManualLine}
              className="h-9 px-3 rounded-lg bg-[#0A1F4D] text-white text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              إضافة
            </button>
          </div>
        </div>

        {/* Invoice lines */}
        {lines.length > 0 && (
          <div className="bg-white border border-[#D9E4F5] rounded-xl divide-y divide-[#F1EEE6]">
            {lines.map((line, idx) => (
              <div
                key={`${line.title}_${idx}`}
                className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-[#0A1F4D]">{line.title}</div>
                  <div className="text-[#5B626D] tabular-nums">
                    سعر الوحدة: {line.unitPrice.toLocaleString('ar-EG')} ج.م / {line.unit}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateLineQty(idx, line.quantity - 1)}
                    className="w-7 h-7 rounded-lg bg-[#F1F6FD] flex items-center justify-center cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-7 text-center font-extrabold tabular-nums">
                    {line.quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateLineQty(idx, line.quantity + 1)}
                    className="w-7 h-7 rounded-lg bg-[#F1F6FD] flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="font-extrabold text-[#0B57C2] tabular-nums min-w-[72px] text-left">
                  {line.lineTotal.toLocaleString('ar-EG')} ج.م
                </div>
                <button
                  type="button"
                  onClick={() => removeLine(idx)}
                  aria-label={`حذف ${line.title}`}
                  className="w-7 h-7 rounded-lg text-[#B91C1C] hover:bg-red-50 flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}

            <div className="p-3 bg-[#0A1F4D]/5 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
              <div className="text-[#5B626D]">فاتورة محل: من غير نسبة للتطبيق</div>
              <div className="text-sm font-extrabold text-[#0A1F4D]">
                الإجمالي: {invoiceTotal.toLocaleString('ar-EG')} ج.م
              </div>
            </div>
          </div>
        )}

        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="ملاحظات إضافية على الفاتورة (اختياري)"
          className="w-full h-10 px-3 bg-white border border-[#D9E4F5] rounded-lg text-sm"
        />

        {error && (
          <p role="alert" className="text-xs font-bold text-[#B91C1C]">
            {error}
          </p>
        )}
        {successMsg && (
          <div className="p-3 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs font-bold text-[#065F46] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting || lines.length === 0}
            className="h-11 px-5 rounded-xl bg-[#0B57C2] hover:bg-[#0D2F62] disabled:opacity-55 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Printer className="w-4 h-4" />
            )}
            <span>إصدار الفاتورة ومعاينة الطباعة</span>
          </button>
        </div>
      </form>

      {/* Issued Invoices History */}
      <div className="space-y-3">
        <h3 className="text-sm font-extrabold text-[#0A1F4D]">
          سجل الفواتير الصادرة ({invoices.length})
        </h3>
        {invoices.length === 0 ? (
          <div className="text-center py-8 text-xs text-[#5B626D] border border-dashed border-[#D9E4F5] rounded-xl">
            لم تصدر أي فواتير مباشرة بعد.
          </div>
        ) : (
          <div className="border border-[#D9E4F5] rounded-2xl divide-y divide-[#F1EEE6] bg-white overflow-hidden">
            {invoices.map((inv) => (
              <div
                key={inv.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span dir="ltr" className="font-extrabold text-[#0B57C2] tabular-nums">
                      {inv.invoiceCode}
                    </span>
                    <span>·</span>
                    <span className="text-[#5B626D]">
                      {new Date(inv.createdAt).toLocaleString('ar-EG', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </span>
                    <span>·</span>
                    <span
                      className={`font-bold ${
                        inv.printedCount > 0 ? 'text-[#047857]' : 'text-[#B45309]'
                      }`}
                    >
                      {inv.printedCount > 0
                        ? `طُبعت ${inv.printedCount} مرة`
                        : 'لم تُطبع بعد'}
                    </span>
                  </div>
                  <div className="text-sm font-extrabold text-[#0A1F4D]">
                    العميل: {inv.customerName} —{' '}
                    <span className="text-[#0B57C2] tabular-nums">
                      {inv.totalAmount.toLocaleString('ar-EG')} ج.م
                    </span>
                  </div>
                  <div className="text-xs text-[#5B626D] truncate">
                    {inv.items.map((it) => `${it.title} ×${it.quantity}`).join('، ')}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPreviewInvoice(inv)}
                    className="h-9 px-3 rounded-lg bg-[#0B57C2] hover:bg-[#0D2F62] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    عرض / طباعة
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <PrintablePartnerInvoiceModal
        invoice={previewInvoice}
        onClose={() => setPreviewInvoice(null)}
        onInvoicePrinted={(invId) => {
          onInvoicePrinted(invId);
          setPreviewInvoice((prev) =>
            prev && prev.id === invId
              ? {
                  ...prev,
                  printedCount: prev.printedCount + 1,
                  lastPrintedAt: new Date().toISOString(),
                }
              : prev
          );
        }}
      />
    </div>
  );
}
