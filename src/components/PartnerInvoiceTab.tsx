import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toBlob } from 'html-to-image';
import {
  CheckCircle2,
  Download,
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
  calculateCustomerPriceWithMarkup,
  extractBaseAndMarkup,
  MerchantProduct,
  Partner,
  PartnerInvoice,
  PartnerInvoiceLine,
  PartnerSale,
  PRODUCT_UNITS,
  STORE_PAYMENT_METHOD_LABELS,
  StorePaymentMethod,
} from '../data/services';
import {
  buildPartnerInvoiceWhatsAppUrl,
  createPartnerInvoiceAndSale,
  markPartnerInvoicePrinted,
} from '../services/requestsApi';
import { ALMASA_LOGO_SRC } from './BrandLogo';

interface PrintablePartnerInvoiceModalProps {
  invoice: PartnerInvoice | null;
  onClose: () => void;
  onInvoicePrinted?: (invoiceId: string) => void;
  isAdminView?: boolean;
  skipPrintTracking?: boolean;
}

export function PrintablePartnerInvoiceModal({
  invoice,
  onClose,
  onInvoicePrinted,
  isAdminView = false,
  skipPrintTracking = false,
}: PrintablePartnerInvoiceModalProps) {
  const invoiceSheetRef = useRef<HTMLDivElement | null>(null);
  const [imageBusy, setImageBusy] = useState<'download' | 'share' | null>(null);
  const [actionNotice, setActionNotice] = useState<{
    type: 'info' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!invoice) return;
    setActionNotice(null);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onBeforePrint = () => {
      document.body.classList.add('is-printing-partner-invoice');
    };
    const onAfterPrint = () => {
      document.body.classList.remove('is-printing-partner-invoice');
    };
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.classList.remove('is-printing-partner-invoice');
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
    };
  }, [invoice]);

  if (!invoice) return null;

  const dateLabel = new Date(invoice.createdAt).toLocaleString('ar-EG', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const handlePrint = () => {
    setActionNotice(null);
    document.body.classList.add('is-printing-partner-invoice');
    // Track print count asynchronously WITHOUT awaiting before window.print()
    // so the browser preserves transient user activation and opens the print dialog reliably.
    if (!skipPrintTracking) {
      void markPartnerInvoicePrinted(invoice.id)
        .then(() => onInvoicePrinted?.(invoice.id))
        .catch(() => {
          // Ignore transient tracking error so printing still succeeds
        });
    }
    try {
      window.print();
    } catch {
      setActionNotice({
        type: 'error',
        text: 'المتصفح الحالي لا يدعم الطباعة المباشرة — اضغط «حفظ صورة» أو «صورة واتساب» لإرسال نسخة طبق الأصل.',
      });
    }
  };

  const captureInvoiceBlob = async (): Promise<Blob> => {
    const node = invoiceSheetRef.current;
    if (!node) throw new Error('Invoice element missing');
    // Ensure the Al-Masa logo inside the invoice sheet has finished loading
    const imgs = Array.from(node.querySelectorAll('img'));
    await Promise.all(
      imgs.map(
        (img) =>
          img.complete
            ? Promise.resolve()
            : new Promise<void>((resolve) => {
                img.addEventListener('load', () => resolve(), { once: true });
                img.addEventListener('error', () => resolve(), { once: true });
              })
      )
    );
    const width = Math.max(node.scrollWidth, node.offsetWidth, 680);
    const height = Math.max(node.scrollHeight, node.offsetHeight);
    const blob = await toBlob(node, {
      backgroundColor: '#FFFFFF',
      pixelRatio: 2,
      cacheBust: false,
      fontEmbedCSS: '',
      width,
      height,
      style: {
        width: `${width}px`,
        height: `${height}px`,
        maxHeight: 'none',
        overflow: 'visible',
      },
    });
    if (!blob) throw new Error('Failed to render invoice image');
    return blob;
  };

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const fileName = `almasa-invoice-${invoice.invoiceCode}.png`;

  const handleDownloadImage = async () => {
    setActionNotice(null);
    setImageBusy('download');
    try {
      const blob = await captureInvoiceBlob();
      triggerBlobDownload(blob, fileName);
      setActionNotice({
        type: 'info',
        text: 'تم حفظ صورة الفاتورة طبق الأصل على جهازك.',
      });
    } catch {
      setActionNotice({
        type: 'error',
        text: 'تعذر إنشاء صورة الفاتورة. جرّب زر الطباعة أو أعد المحاولة.',
      });
    } finally {
      setImageBusy(null);
    }
  };

  const handleShareWhatsAppImage = async () => {
    setActionNotice(null);
    setImageBusy('share');
    try {
      const blob = await captureInvoiceBlob();
      const file = new File([blob], fileName, { type: 'image/png' });
      const caption = `فاتورة شراء رقم ${invoice.invoiceCode} — ${invoice.shopName} (عبر منصة الماسة للخدمات الفنية) — الإجمالي: ${invoice.totalAmount.toLocaleString('ar-EG')} ج.م`;

      const canShareFiles =
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] });

      if (canShareFiles) {
        try {
          await navigator.share({
            files: [file],
            title: `فاتورة ${invoice.invoiceCode}`,
            text: caption,
          });
          setActionNotice({
            type: 'info',
            text: 'تم فتح المشاركة لإرسال صورة الفاتورة مباشرة على واتساب.',
          });
          return;
        } catch (err) {
          // User closed share sheet without erroring
          if (err instanceof DOMException && err.name === 'AbortError') return;
        }
      }

      // Desktop / fallback: save the exact PNG image AND open WhatsApp chat so user can attach it
      triggerBlobDownload(blob, fileName);
      setActionNotice({
        type: 'info',
        text: 'تم تحميل صورة الفاتورة طبق الأصل على جهازك — أرفقها داخل محادثة واتساب لإرسالها كصورة.',
      });
      const waUrl = buildPartnerInvoiceWhatsAppUrl(invoice);
      const a = document.createElement('a');
      a.href = waUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      setActionNotice({
        type: 'error',
        text: 'تعذر تجهيز صورة الفاتورة للمشاركة. يمكنك استخدام زر حفظ الصورة أو الطباعة.',
      });
    } finally {
      setImageBusy(null);
    }
  };

  const totalQty = invoice.items.reduce((sum, item) => sum + item.quantity, 0);

  return createPortal(
    <div
      className="partner-invoice-print-portal fixed inset-0 z-50 bg-[#071E45]/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={`فاتورة ${invoice.invoiceCode}`}
      onClick={onClose}
    >
      <div
        className="print-modal-card bg-white border border-[#D7E2EE] rounded-2xl w-full max-w-2xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal toolbar (hidden on print) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[#D7E2EE] bg-[#F6F9FD]">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-[#0B2545]">
            <FileText className="w-4 h-4 text-[#0A58CA]" />
            <span>معاينة الفاتورة</span>
            <span dir="ltr" className="text-[#0A58CA] tabular-nums">
              {invoice.invoiceCode}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="h-9 px-3 rounded-lg bg-[#0A58CA] hover:bg-[#084298] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>طباعة</span>
            </button>
            <button
              type="button"
              disabled={imageBusy !== null}
              onClick={() => void handleShareWhatsAppImage()}
              className="h-9 px-3 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {imageBusy === 'share' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <MessageCircle className="w-3.5 h-3.5" />
              )}
              <span>صورة واتساب</span>
            </button>
            <button
              type="button"
              disabled={imageBusy !== null}
              onClick={() => void handleDownloadImage()}
              className="h-9 px-3 rounded-lg bg-white hover:bg-[#EEF4FB] border border-[#CFDAE8] text-[#0B2545] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {imageBusy === 'download' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5 text-[#0A58CA]" />
              )}
              <span>حفظ صورة</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="w-9 h-9 rounded-lg hover:bg-[#E6EEF7] flex items-center justify-center text-[#4F637D] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {actionNotice && (
          <div
            role="status"
            className={`no-print px-4 py-2 text-xs font-bold border-b ${
              actionNotice.type === 'error'
                ? 'bg-red-50 border-red-200 text-[#B91C1C]'
                : 'bg-[#EFF6FF] border-[#BFDBFE] text-[#0B2545]'
            }`}
          >
            {actionNotice.text}
          </div>
        )}

        {/* Scroll wrapper */}
        <div className="flex-1 overflow-y-auto bg-[#EEF4FB]/55 p-3 sm:p-5 print:block print:flex-none print:overflow-visible print:p-0 print:bg-white">
          {/* Branded Printable & Capturable Invoice Sheet (STRICTLY ZERO commission mention!) */}
          <div
            ref={invoiceSheetRef}
            id="printable-invoice"
            dir="rtl"
            className="bg-white border border-[#D7E2EE] rounded-2xl overflow-hidden shadow-sm text-[#0B2545] print:border-none print:rounded-none print:shadow-none print:overflow-visible"
          >
            {/* Top royal-blue branded strip */}
            <div className="bg-[#071E45] bg-gradient-to-l from-[#071E45] via-[#0C3473] to-[#0A58CA] px-5 sm:px-7 py-5 text-white print-avoid-break">
              <div className="flex flex-wrap print:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <img
                    src={ALMASA_LOGO_SRC}
                    alt="شعار الماسة"
                    className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white object-cover ring-2 ring-white/40 shadow-md shrink-0"
                  />
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-[11px] font-bold text-[#BAE6FD]">
                      منصة الماسة للخدمات الفنية
                    </div>
                    <h2 className="text-lg sm:text-2xl font-display font-extrabold text-white leading-tight break-words">
                      {invoice.shopName}
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-white/85">
                      <span>معرض وشريك معتمد لدى الماسة</span>
                      {invoice.shopPhone && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span dir="ltr" className="tabular-nums font-semibold">
                            {invoice.shopPhone}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="text-left sm:text-left space-y-1 shrink-0 bg-white/10 border border-white/20 rounded-xl px-3.5 py-2.5">
                  <div className="text-[11px] font-bold text-[#BAE6FD]">
                    فاتورة بيع للعميل
                  </div>
                  <div dir="ltr" className="text-sm sm:text-base font-extrabold tabular-nums text-white">
                    {invoice.invoiceCode}
                  </div>
                  <div className="text-[11px] text-white/85">{dateLabel}</div>
                </div>
              </div>
            </div>

            <div className="p-5 sm:p-7 space-y-5 print:p-5">
              {/* Customer metadata strip */}
              <div className="print-avoid-break grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-3 bg-[#F6F9FD] border border-[#D7E2EE] rounded-xl p-3.5 text-xs">
                <div>
                  <span className="text-[#4F637D] block mb-0.5">اسم العميل</span>
                  <strong className="text-sm text-[#0B2545]">{invoice.customerName}</strong>
                </div>
                <div>
                  <span className="text-[#4F637D] block mb-0.5">رقم الهاتف</span>
                  <strong dir="ltr" className="text-sm text-[#0B2545] tabular-nums">
                    {invoice.customerPhone || '—'}
                  </strong>
                </div>
                <div>
                  <span className="text-[#4F637D] block mb-0.5">طريقة الدفع</span>
                  <strong className="text-sm text-[#0B2545]">
                    {STORE_PAYMENT_METHOD_LABELS[invoice.paymentMethod]}
                  </strong>
                </div>
              </div>

              {/* Items table */}
              <div className="border border-[#D7E2EE] rounded-xl overflow-hidden print:overflow-visible print:rounded-lg">
                <table className="w-full text-xs sm:text-sm text-right border-collapse">
                  <thead className="bg-[#0B2545] text-white">
                    <tr>
                      <th className="py-2.5 px-3 font-extrabold w-10 text-center text-white">#</th>
                      <th className="py-2.5 px-3 font-extrabold text-white">الصنف</th>
                      <th className="py-2.5 px-3 font-extrabold text-center text-white">الكمية</th>
                      <th className="py-2.5 px-3 font-extrabold text-center text-white">سعر الوحدة</th>
                      <th className="py-2.5 px-3 font-extrabold text-left text-white">الإجمالي</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D7E2EE]">
                    {invoice.items.map((item, idx) => (
                      <tr
                        key={`${item.title}_${idx}`}
                        className="print-avoid-break bg-white even:bg-[#F6F9FD]"
                      >
                        <td className="py-2.5 px-3 text-center tabular-nums text-[#4F637D] font-semibold">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-[#0B2545]">{item.title}</td>
                        <td className="py-2.5 px-3 text-center tabular-nums whitespace-nowrap">
                          {item.quantity} {item.unit}
                        </td>
                        <td className="py-2.5 px-3 text-center tabular-nums whitespace-nowrap">
                          {item.unitPrice.toLocaleString('ar-EG')} ج.م
                        </td>
                        <td className="py-2.5 px-3 text-left font-extrabold tabular-nums text-[#0A58CA] whitespace-nowrap">
                          {item.lineTotal.toLocaleString('ar-EG')} ج.م
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Totals & Notes */}
              <div className="print-avoid-break flex flex-wrap print:flex-row items-stretch justify-between gap-4 pt-3 border-t-2 border-[#0A58CA]/20">
                <div className="text-xs text-[#4F637D] space-y-1.5 max-w-md flex-1">
                  {invoice.notes && (
                    <div className="p-2.5 rounded-lg bg-[#F6F9FD] border border-[#D7E2EE] text-[#0B2545]">
                      <strong>ملاحظات:</strong> {invoice.notes}
                    </div>
                  )}
                  <p className="font-semibold text-[#0B2545]">
                    عدد الأصناف: {invoice.items.length} · إجمالي القطع: {totalQty}
                  </p>
                  <p>
                    شكراً لتعاملكم مع <strong>{invoice.shopName}</strong> عبر منصة الماسة للخدمات الفنية.
                  </p>
                </div>
                <div className="bg-[#0A58CA] bg-gradient-to-l from-[#071E45] to-[#0A58CA] text-white rounded-xl px-5 py-3.5 text-center min-w-[200px] flex flex-col justify-center">
                  <div className="text-[11px] font-bold text-[#BAE6FD]">
                    الإجمالي النهائي المطلوب
                  </div>
                  <div className="text-2xl font-extrabold tabular-nums text-white mt-0.5">
                    {invoice.totalAmount.toLocaleString('ar-EG')} ج.م
                  </div>
                </div>
              </div>

              {/* Branded merchant + platform signature footer */}
              <div className="print-avoid-break pt-3 border-t border-dashed border-[#CFDAE8] flex flex-wrap print:flex-row items-center justify-between gap-4 text-[11px] text-[#4F637D]">
                <div className="space-y-1">
                  <div>
                    توقيع / ختم المعرض:{' '}
                    <strong className="text-[#0B2545]">{invoice.shopName}</strong>
                  </div>
                  <div className="w-36 border-b border-[#CFDAE8] pt-3" />
                </div>
                <div className="flex items-center gap-2 text-left">
                  <img
                    src={ALMASA_LOGO_SRC}
                    alt="الماسة"
                    className="w-7 h-7 rounded-lg object-cover border border-[#D7E2EE] bg-white"
                  />
                  <div className="leading-tight">
                    <div className="font-extrabold text-[#0B2545]">
                      الماسة للخدمات الفنية
                    </div>
                    <div className="text-[10px] text-[#4F637D]">
                      فاتورة إلكترونية موثقة عبر المنصة
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {isAdminView && (
            <div className="no-print mt-3 p-3 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E] flex flex-wrap items-center justify-between gap-2">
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
  onInvoiceCreated: (invoice: PartnerInvoice, sale: PartnerSale) => void;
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

  const { baseAmount: totalShopNet, appShare: totalAppShare } = extractBaseAndMarkup(
    invoiceTotal,
    partner.commissionRate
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
      return [
        ...prev,
        {
          productId: product.id,
          title: product.title,
          unit: product.unit,
          quantity: 1,
          unitPrice: product.price,
          lineTotal: Math.round(product.price),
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
      setError('أدخل سعر المعرض الصافي للصنف اليدوي.');
      return;
    }
    const customerUnitPrice = calculateCustomerPriceWithMarkup(
      netNum,
      partner.commissionRate
    );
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
      const { invoice, sale } = await createPartnerInvoiceAndSale({
        partner,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        paymentMethod,
        notes: notes.trim(),
        items: lines,
      });
      onInvoiceCreated(invoice, sale);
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
        className="p-4 sm:p-5 rounded-2xl bg-[#F6F9FD] border border-[#D7E2EE] space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-[#0B2545] inline-flex items-center gap-2">
            <Printer className="w-5 h-5 text-[#0A58CA]" />
            إنشاء وطباعة فاتورة مباشرة للعميل
          </h2>
          <span className="text-xs text-[#4F637D]">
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
            className="h-10 px-3 bg-white border border-[#D7E2EE] rounded-lg text-sm"
          />
          <input
            type="tel"
            dir="ltr"
            value={customerPhone}
            onChange={(e) => setCustomerPhone(e.target.value)}
            placeholder="هاتف العميل (اختياري)"
            className="h-10 px-3 bg-white border border-[#D7E2EE] rounded-lg text-sm text-right"
          />
          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as StorePaymentMethod)}
            className="h-10 px-3 bg-white border border-[#D7E2EE] rounded-lg text-sm"
          >
            <option value="cod">كاش / عند الاستلام</option>
            <option value="vodafone_cash">فودافون كاش</option>
            <option value="instapay">إنستاباي</option>
          </select>
        </div>

        {/* Quick pick from catalog */}
        <div className="bg-white border border-[#D7E2EE] rounded-xl p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-[#0B2545]">
              اختر أصنافاً من معرضك (بضغطة واحدة):
            </span>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#4F637D] absolute right-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="ابحث في أصناف معرضك..."
                className="w-full h-8 pr-8 pl-2.5 bg-[#F6F9FD] border border-[#D7E2EE] rounded-lg text-xs"
              />
            </div>
          </div>

          {matchingCatalog.length === 0 ? (
            <p className="text-xs text-[#4F637D]">
              لا توجد أصناف متاحة مطابقة — يمكنك إضافة صنف يدوي بالأسفل.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
              {matchingCatalog.map((prod) => (
                <button
                  key={prod.id}
                  type="button"
                  onClick={() => handleAddCatalogProduct(prod)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#F6F9FD] hover:bg-[#0A58CA]/10 border border-[#D7E2EE] hover:border-[#0A58CA]/40 text-xs font-bold text-[#0B2545] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3 h-3 text-[#0A58CA]" />
                  <span>{prod.title}</span>
                  <span className="text-[#0A58CA] tabular-nums">
                    ({prod.price.toLocaleString('ar-EG')} ج.م)
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Manual custom line */}
        <div className="bg-white border border-[#D7E2EE] rounded-xl p-3.5 space-y-2.5">
          <div className="text-xs font-extrabold text-[#0B2545]">
            أو إضافة صنف يدوي (اكتب سعرك الصافي وتُضاف {partner.commissionRate}% تلقائياً للعميل):
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_95px_80px_135px_auto] gap-2">
            <input
              type="text"
              value={manualTitle}
              onChange={(e) => setManualTitle(e.target.value)}
              placeholder="اسم الصنف"
              className="h-9 px-2.5 bg-[#F6F9FD] border border-[#D7E2EE] rounded-lg text-xs"
            />
            <select
              value={manualUnit}
              onChange={(e) => setManualUnit(e.target.value)}
              className="h-9 px-2 bg-[#F6F9FD] border border-[#D7E2EE] rounded-lg text-xs"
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
              className="h-9 px-2 bg-[#F6F9FD] border border-[#D7E2EE] rounded-lg text-xs text-center tabular-nums"
            />
            <input
              type="number"
              min={1}
              value={manualNetPrice}
              onChange={(e) => setManualNetPrice(e.target.value)}
              placeholder="سعرك الصافي"
              className="h-9 px-2.5 bg-[#F6F9FD] border border-[#D7E2EE] rounded-lg text-xs tabular-nums"
            />
            <button
              type="button"
              onClick={handleAddManualLine}
              className="h-9 px-3 rounded-lg bg-[#0B2545] text-white text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              إضافة
            </button>
          </div>
        </div>

        {/* Invoice lines */}
        {lines.length > 0 && (
          <div className="bg-white border border-[#D7E2EE] rounded-xl divide-y divide-[#E6EEF7]">
            {lines.map((line, idx) => (
              <div
                key={`${line.title}_${idx}`}
                className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-[#0B2545]">{line.title}</div>
                  <div className="text-[#4F637D] tabular-nums">
                    سعر العميل للوحدة: {line.unitPrice.toLocaleString('ar-EG')} ج.م / {line.unit}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateLineQty(idx, line.quantity - 1)}
                    className="w-7 h-7 rounded-lg bg-[#EEF4FB] flex items-center justify-center cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-7 text-center font-extrabold tabular-nums">
                    {line.quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateLineQty(idx, line.quantity + 1)}
                    className="w-7 h-7 rounded-lg bg-[#EEF4FB] flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="font-extrabold text-[#0A58CA] tabular-nums min-w-[72px] text-left">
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

            <div className="p-3 bg-[#0B2545]/5 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
              <div className="text-[#4F637D]">
                صافي المعرض (لك كاملاً):{' '}
                <strong className="text-[#047857]">
                  {totalShopNet.toLocaleString('ar-EG')} ج.م
                </strong>{' '}
                · إضافة التطبيق ({partner.commissionRate}%):{' '}
                <strong className="text-[#B45309]">
                  {totalAppShare.toLocaleString('ar-EG')} ج.م
                </strong>
              </div>
              <div className="text-sm font-extrabold text-[#0B2545]">
                إجمالي العميل: {invoiceTotal.toLocaleString('ar-EG')} ج.م
              </div>
            </div>
          </div>
        )}

        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="ملاحظات إضافية على الفاتورة (اختياري)"
          className="w-full h-10 px-3 bg-white border border-[#D7E2EE] rounded-lg text-sm"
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
            className="h-11 px-5 rounded-xl bg-[#0A58CA] hover:bg-[#084298] disabled:opacity-55 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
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
        <h3 className="text-sm font-extrabold text-[#0B2545]">
          سجل الفواتير الصادرة ({invoices.length})
        </h3>
        {invoices.length === 0 ? (
          <div className="text-center py-8 text-xs text-[#4F637D] border border-dashed border-[#D7E2EE] rounded-xl">
            لم تصدر أي فواتير مباشرة بعد.
          </div>
        ) : (
          <div className="border border-[#D7E2EE] rounded-2xl divide-y divide-[#E6EEF7] bg-white overflow-hidden">
            {invoices.map((inv) => (
              <div
                key={inv.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span dir="ltr" className="font-extrabold text-[#0A58CA] tabular-nums">
                      {inv.invoiceCode}
                    </span>
                    <span>·</span>
                    <span className="text-[#4F637D]">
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
                  <div className="text-sm font-extrabold text-[#0B2545]">
                    العميل: {inv.customerName} —{' '}
                    <span className="text-[#0A58CA] tabular-nums">
                      {inv.totalAmount.toLocaleString('ar-EG')} ج.م
                    </span>
                  </div>
                  <div className="text-xs text-[#4F637D] truncate">
                    {inv.items.map((it) => `${it.title} ×${it.quantity}`).join('، ')}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPreviewInvoice(inv)}
                    className="h-9 px-3 rounded-lg bg-[#0A58CA] hover:bg-[#084298] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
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
