import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toBlob } from 'html-to-image';
import {
  CheckCircle2,
  Download,
  Loader2,
  MessageCircle,
  Printer,
  ShieldCheck,
  Tag,
  Wrench,
  X,
  AlertCircle,
} from 'lucide-react';
import {
  COMMON_ISSUE_CATEGORIES,
  COMMON_ISSUES_PRICES,
  CommonIssuePriceItem,
  WARRANTY_COVERED_POINTS,
  WARRANTY_DURATION_OPTIONS,
  WARRANTY_EXCLUSION_POINTS,
  WRITTEN_WARRANTY_TIERS,
} from '../data/commonIssuesPricing';
import { ALMASA_LOGO_SRC } from './BrandLogo';
import { PHONE_SECONDARY_DISPLAY, WHATSAPP_DISPLAY } from '../data/services';

export interface WarrantyPrefill {
  customerName?: string;
  customerPhone?: string;
  referenceCode?: string;
  serviceTitle?: string;
  technicianName?: string;
  date?: string;
  duration?: string;
}

interface PricesAndWarrantyModalProps {
  isOpen: boolean;
  initialTab?: 'prices' | 'warranty' | 'certificate';
  initialWarranty?: WarrantyPrefill | null;
  onClose: () => void;
  onBookService?: () => void;
}

function getTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function PricesAndWarrantyModal({
  isOpen,
  initialTab = 'prices',
  initialWarranty = null,
  onClose,
  onBookService,
}: PricesAndWarrantyModalProps) {
  const [tab, setTab] = useState<'prices' | 'warranty' | 'certificate'>(initialTab);
  const [category, setCategory] = useState<'الكل' | CommonIssuePriceItem['category']>('الكل');

  // Certificate fields
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [referenceCode, setReferenceCode] = useState('');
  const [serviceTitle, setServiceTitle] = useState('');
  const [technicianName, setTechnicianName] = useState('');
  const [workDate, setWorkDate] = useState(getTodayIso());
  const [duration, setDuration] = useState<string>(WARRANTY_DURATION_OPTIONS[1]);

  const [busy, setBusy] = useState<'download' | 'share' | null>(null);
  const [notice, setNotice] = useState<{ type: 'info' | 'error'; text: string } | null>(null);
  const certRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTab(initialTab);
    setNotice(null);
    if (initialWarranty) {
      setCustomerName(initialWarranty.customerName ?? '');
      setCustomerPhone(initialWarranty.customerPhone ?? '');
      setReferenceCode(initialWarranty.referenceCode ?? '');
      setServiceTitle(initialWarranty.serviceTitle ?? '');
      setTechnicianName(initialWarranty.technicianName ?? '');
      setWorkDate(initialWarranty.date ?? getTodayIso());
      if (initialWarranty.duration) setDuration(initialWarranty.duration);
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onAfterPrint = () => {
      document.body.classList.remove('is-printing-partner-invoice');
    };
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.classList.remove('is-printing-partner-invoice');
      window.removeEventListener('afterprint', onAfterPrint);
    };
  }, [isOpen, initialTab, initialWarranty]);

  const filteredItems = useMemo(() => {
    if (category === 'الكل') return COMMON_ISSUES_PRICES;
    return COMMON_ISSUES_PRICES.filter((item) => item.category === category);
  }, [category]);

  if (!isOpen) return null;

  const formattedDate = (() => {
    try {
      return new Date(`${workDate}T12:00:00`).toLocaleDateString('ar-EG', {
        dateStyle: 'long',
      });
    } catch {
      return workDate;
    }
  })();

  const handlePrintCert = () => {
    setNotice(null);
    document.body.classList.add('is-printing-partner-invoice');
    try {
      window.print();
    } catch {
      setNotice({
        type: 'error',
        text: 'المتصفح لا يدعم الطباعة المباشرة — اضغط «حفظ صورة» أو «إرسال واتساب».',
      });
    }
  };

  const captureCertBlob = async (): Promise<Blob> => {
    const node = certRef.current;
    if (!node) throw new Error('Certificate element missing');
    const imgs = Array.from(node.querySelectorAll('img'));
    await Promise.all(
      imgs.map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise<void>((resolve) => {
              img.addEventListener('load', () => resolve(), { once: true });
              img.addEventListener('error', () => resolve(), { once: true });
            })
      )
    );
    const width = Math.max(node.scrollWidth, node.offsetWidth, 640);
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
    if (!blob) throw new Error('Failed to create warranty image');
    return blob;
  };

  const downloadBlob = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const certFileName = `almasa-warranty-${referenceCode.trim() || 'cert'}.png`;

  const handleDownloadCert = async () => {
    setNotice(null);
    setBusy('download');
    try {
      const blob = await captureCertBlob();
      downloadBlob(blob, certFileName);
      setNotice({ type: 'info', text: 'تم حفظ شهادة الضمان كصورة على جهازك.' });
    } catch {
      setNotice({ type: 'error', text: 'تعذر إنشاء صورة الشهادة. جرّب الطباعة أو أعد المحاولة.' });
    } finally {
      setBusy(null);
    }
  };

  const handleShareCertWhatsApp = async () => {
    setNotice(null);
    setBusy('share');
    try {
      const blob = await captureCertBlob();
      const file = new File([blob], certFileName, { type: 'image/png' });
      const text = [
        '🛡️ *شهادة ضمان مكتوبة — الماسة للخدمات الفنية*',
        customerName ? `العميل: أ/ ${customerName}` : '',
        referenceCode ? `الرقم المرجعي: ${referenceCode}` : '',
        serviceTitle ? `الخدمة: ${serviceTitle}` : '',
        `مدة الضمان: ${duration}`,
        `تاريخ التنفيذ: ${formattedDate}`,
      ]
        .filter(Boolean)
        .join('\n');

      const canShareFiles =
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] });

      if (canShareFiles) {
        try {
          await navigator.share({
            files: [file],
            title: `شهادة ضمان الماسة ${referenceCode}`,
            text,
          });
          setNotice({ type: 'info', text: 'تم فتح المشاركة لإرسال شهادة الضمان على واتساب.' });
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') return;
        }
      }

      downloadBlob(blob, certFileName);
      setNotice({
        type: 'info',
        text: 'تم حفظ صورة شهادة الضمان — أرفقها في محادثة واتساب التي فُتحت الآن.',
      });
      const digits = customerPhone.replace(/\D/g, '');
      const waTarget =
        digits.length >= 8
          ? digits.startsWith('20')
            ? digits
            : digits.startsWith('0')
              ? `2${digits}`
              : `20${digits}`
          : '';
      const waUrl = `https://wa.me/${waTarget}?text=${encodeURIComponent(text)}`;
      const a = document.createElement('a');
      a.href = waUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      setNotice({ type: 'error', text: 'تعذر تجهيز شهادة الضمان للمشاركة.' });
    } finally {
      setBusy(null);
    }
  };

  return createPortal(
    <div
      className="partner-invoice-print-portal fixed inset-0 z-50 bg-[#071E45]/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="قائمة الأسعار والضمان المكتوب"
      onClick={onClose}
    >
      <div
        className="print-modal-card bg-white border border-[#D7E2EE] rounded-2xl w-full max-w-3xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="no-print px-4 sm:px-5 py-3.5 bg-[#F6F9FD] border-b border-[#D7E2EE] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={ALMASA_LOGO_SRC}
              alt="الماسة"
              className="w-8 h-8 rounded-lg object-cover bg-white border border-[#D7E2EE] shrink-0"
            />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-display font-extrabold text-[#0B2545] truncate">
                الأسعار الاسترشادية والضمان المكتوب
              </h2>
              <p className="text-[11px] text-[#4F637D]">
                شفافية كاملة قبل التنفيذ — الغربية والدقهلية
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-9 h-9 rounded-lg hover:bg-[#E6EEF7] flex items-center justify-center text-[#4F637D] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="no-print flex items-center gap-1 px-4 pt-2.5 border-b border-[#D7E2EE] bg-white overflow-x-auto">
          <button
            type="button"
            onClick={() => setTab('prices')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'prices'
                ? 'border-[#0A58CA] text-[#0A58CA] bg-[#EFF6FF]/60 rounded-t-lg'
                : 'border-transparent text-[#4F637D] hover:text-[#0B2545]'
            }`}
          >
            <Tag className="w-3.5 h-3.5" />
            قائمة الأسعار (من ـ إلى)
          </button>
          <button
            type="button"
            onClick={() => setTab('warranty')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'warranty'
                ? 'border-[#0A58CA] text-[#0A58CA] bg-[#EFF6FF]/60 rounded-t-lg'
                : 'border-transparent text-[#4F637D] hover:text-[#0B2545]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            سياسة الضمان المكتوب
          </button>
          <button
            type="button"
            onClick={() => setTab('certificate')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'certificate'
                ? 'border-[#0A58CA] text-[#0A58CA] bg-[#EFF6FF]/60 rounded-t-lg'
                : 'border-transparent text-[#4F637D] hover:text-[#0B2545]'
            }`}
          >
            <Printer className="w-3.5 h-3.5" />
            شهادة ضمان مكتوبة
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-[#EEF4FB]/35 print:block print:flex-none print:overflow-visible print:p-0 print:bg-white">
          {tab === 'prices' && (
            <div className="no-print space-y-4">
              <div className="flex flex-wrap items-center gap-1.5">
                {COMMON_ISSUE_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`h-8 px-3 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                      category === cat
                        ? 'bg-[#0A58CA] text-white border-[#0A58CA]'
                        : 'bg-white text-[#0B2545] border-[#CFDAE8] hover:border-[#0A58CA]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="bg-white border border-[#D7E2EE] rounded-2xl divide-y divide-[#E6EEF7] overflow-hidden">
                {filteredItems.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="text-sm font-extrabold text-[#0B2545] leading-snug">
                        {item.title}
                      </div>
                      <div className="text-xs text-[#4F637D]">{item.note}</div>
                      <div className="text-[11px] font-bold text-[#0A58CA]">
                        {item.category} · {item.warrantyLabel}
                      </div>
                    </div>
                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0 sm:min-w-[150px]">
                      <div className="text-sm sm:text-base font-extrabold text-[#0B2545] tabular-nums whitespace-nowrap">
                        {item.priceDisplayLabel ? (
                          item.priceDisplayLabel
                        ) : (
                          <>
                            {item.priceFrom.toLocaleString('ar-EG')} – {item.priceTo.toLocaleString('ar-EG')}{' '}
                            <span className="text-xs font-bold text-[#4F637D]">ج.م</span>
                          </>
                        )}
                      </div>
                      <div className="text-[11px] text-[#4F637D]">{item.unitLabel}</div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-3.5 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-xs text-[#0B2545] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="leading-relaxed">
                  <strong>ملاحظة شفافة:</strong> الأسعار استرشادية للمصنعية (أو الفحص) حسب حالة الموقع ونوع الخامة، ويتم الاتفاق معك على السعر النهائي قبل بدء أي عمل.
                </p>
                {onBookService && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onBookService();
                    }}
                    className="h-9 px-4 rounded-lg bg-[#0A58CA] hover:bg-[#084298] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    اطلب خدمة الآن
                  </button>
                )}
              </div>
            </div>
          )}

          {tab === 'warranty' && (
            <div className="no-print space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {WRITTEN_WARRANTY_TIERS.map((tier) => (
                  <div
                    key={tier.id}
                    className="bg-white border border-[#D7E2EE] rounded-2xl p-4 space-y-1.5"
                  >
                    <div className="text-xs font-extrabold text-[#0A58CA]">
                      مدة الضمان: {tier.duration}
                    </div>
                    <h3 className="text-sm font-extrabold text-[#0B2545]">{tier.title}</h3>
                    <p className="text-xs text-[#4F637D] leading-relaxed">{tier.details}</p>
                  </div>
                ))}
              </div>

              <div className="bg-white border border-[#D7E2EE] rounded-2xl p-4 space-y-2.5">
                <h3 className="text-sm font-extrabold text-[#047857] inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  ما يشمله الضمان المكتوب
                </h3>
                <ul className="space-y-1.5 text-xs text-[#0B2545] list-disc pr-5">
                  {WARRANTY_COVERED_POINTS.map((p, idx) => (
                    <li key={idx}>{p}</li>
                  ))}
                </ul>
              </div>

              <div className="bg-white border border-[#D7E2EE] rounded-2xl p-4 space-y-2.5">
                <h3 className="text-sm font-extrabold text-[#B45309] inline-flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4" />
                  ما لا يشمله الضمان (بنود عادلة وواضحة)
                </h3>
                <ul className="space-y-1.5 text-xs text-[#4F637D] list-disc pr-5">
                  {WARRANTY_EXCLUSION_POINTS.map((p, idx) => (
                    <li key={idx}>{p}</li>
                  ))}
                </ul>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setTab('certificate')}
                  className="h-10 px-4 rounded-xl bg-[#0A58CA] hover:bg-[#084298] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  إصدار شهادة ضمان مكتوبة
                </button>
              </div>
            </div>
          )}

          {tab === 'certificate' && (
            <div className="space-y-4">
              {/* Editable inputs (hidden on print) */}
              <div className="no-print bg-white border border-[#D7E2EE] rounded-2xl p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="اسم العميل"
                    className="h-9 px-3 bg-[#F6F9FD] border border-[#D7E2EE] rounded-lg text-xs"
                  />
                  <input
                    type="tel"
                    dir="ltr"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="رقم هاتف العميل"
                    className="h-9 px-3 bg-[#F6F9FD] border border-[#D7E2EE] rounded-lg text-xs text-right"
                  />
                  <input
                    type="text"
                    dir="ltr"
                    value={referenceCode}
                    onChange={(e) => setReferenceCode(e.target.value)}
                    placeholder="الرقم المرجعي (MS-2027-0001)"
                    className="h-9 px-3 bg-[#F6F9FD] border border-[#D7E2EE] rounded-lg text-xs text-right"
                  />
                  <input
                    type="date"
                    value={workDate}
                    onChange={(e) => setWorkDate(e.target.value)}
                    className="h-9 px-3 bg-[#F6F9FD] border border-[#D7E2EE] rounded-lg text-xs"
                  />
                  <input
                    type="text"
                    value={serviceTitle}
                    onChange={(e) => setServiceTitle(e.target.value)}
                    placeholder="وصف الخدمة المنفّذة"
                    className="h-9 px-3 bg-[#F6F9FD] border border-[#D7E2EE] rounded-lg text-xs"
                  />
                  <select
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    className="h-9 px-3 bg-[#F6F9FD] border border-[#D7E2EE] rounded-lg text-xs"
                  >
                    {WARRANTY_DURATION_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  value={technicianName}
                  onChange={(e) => setTechnicianName(e.target.value)}
                  placeholder="اسم الفني المنفّذ (اختياري)"
                  className="w-full h-9 px-3 bg-[#F6F9FD] border border-[#D7E2EE] rounded-lg text-xs"
                />
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handlePrintCert}
                    className="h-9 px-3.5 rounded-lg bg-[#0A58CA] hover:bg-[#084298] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    طباعة الشهادة
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void handleShareCertWhatsApp()}
                    className="h-9 px-3.5 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {busy === 'share' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <MessageCircle className="w-3.5 h-3.5" />
                    )}
                    إرسال صورة واتساب
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void handleDownloadCert()}
                    className="h-9 px-3.5 rounded-lg bg-white hover:bg-[#EEF4FB] border border-[#CFDAE8] text-[#0B2545] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {busy === 'download' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5 text-[#0A58CA]" />
                    )}
                    حفظ صورة
                  </button>
                </div>
                {notice && (
                  <p
                    role="status"
                    className={`text-xs font-bold ${
                      notice.type === 'error' ? 'text-[#B91C1C]' : 'text-[#0A58CA]'
                    }`}
                  >
                    {notice.text}
                  </p>
                )}
              </div>

              {/* Printable & Capturable Warranty Certificate */}
              <div
                ref={certRef}
                id="printable-invoice"
                dir="rtl"
                className="bg-white border-2 border-[#0A58CA] rounded-2xl overflow-hidden text-[#0B2545] print:border-[#0A58CA]"
              >
                <div className="bg-[#071E45] bg-gradient-to-l from-[#071E45] via-[#0C3473] to-[#0A58CA] px-5 py-4 text-white flex items-center justify-between gap-4 print-avoid-break">
                  <div className="flex items-center gap-3">
                    <img
                      src={ALMASA_LOGO_SRC}
                      alt="شعار الماسة"
                      className="w-12 h-12 rounded-xl bg-white object-cover ring-2 ring-white/40 shrink-0"
                    />
                    <div>
                      <div className="text-[11px] font-bold text-[#BAE6FD]">
                        الماسة للخدمات الفنية
                      </div>
                      <h3 className="text-lg sm:text-xl font-display font-extrabold text-white">
                        شهادة ضمان مكتوبة
                      </h3>
                    </div>
                  </div>
                  <div className="text-left text-xs space-y-0.5 shrink-0">
                    <div className="text-[#BAE6FD] font-bold">رقم مرجعي</div>
                    <div dir="ltr" className="font-extrabold tabular-nums text-white">
                      {referenceCode.trim() || 'MS-XXXX-XXXX'}
                    </div>
                  </div>
                </div>

                <div className="p-5 sm:p-6 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-3 bg-[#F6F9FD] border border-[#D7E2EE] rounded-xl p-3.5 text-xs">
                    <div>
                      <span className="text-[#4F637D] block">اسم العميل</span>
                      <strong className="text-sm text-[#0B2545]">
                        {customerName.trim() || '—'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#4F637D] block">تاريخ التنفيذ</span>
                      <strong className="text-sm text-[#0B2545]">{formattedDate}</strong>
                    </div>
                    <div>
                      <span className="text-[#4F637D] block">الخدمة المنفّذة</span>
                      <strong className="text-sm text-[#0B2545]">
                        {serviceTitle.trim() || '—'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#4F637D] block">مدة الضمان السارية</span>
                      <strong className="text-sm text-[#0A58CA]">{duration}</strong>
                    </div>
                    {technicianName.trim() && (
                      <div className="sm:col-span-2">
                        <span className="text-[#4F637D] block">الفني المنفّذ</span>
                        <strong className="text-sm text-[#0B2545]">{technicianName}</strong>
                      </div>
                    )}
                  </div>

                  <div className="text-xs text-[#0B2545] space-y-1.5 leading-relaxed">
                    <p className="font-bold">شروط الالتزام بالضمان:</p>
                    <ul className="list-disc pr-5 space-y-1 text-[#4F637D]">
                      <li>
                        تلتزم شركة الماسة للخدمات الفنية بمعاينة وإصلاح أي عطل ناتج عن مصنعية التنفيذ مجاناً خلال مدة الضمان الموضحة أعلاه.
                      </li>
                      <li>
                        يسري الضمان عند الاحتفاظ بهذه الشهادة والرقم المرجعي، ويُستثنى سوء الاستخدام أو الكسر الخارجي أو عيوب خامات خارج معارضنا المعتمدة أو أي تعديل بواسطة طرف ثالث.
                      </li>
                    </ul>
                  </div>

                  <div className="pt-3 border-t border-dashed border-[#CFDAE8] flex items-center justify-between gap-4 text-[11px] text-[#4F637D]">
                    <div>
                      للمتابعة وطلب خدمة الضمان:{' '}
                      <strong dir="ltr" className="text-[#0B2545] tabular-nums">
                        {WHATSAPP_DISPLAY}
                      </strong>{' '}
                      ·{' '}
                      <strong dir="ltr" className="text-[#0B2545] tabular-nums">
                        {PHONE_SECONDARY_DISPLAY}
                      </strong>
                    </div>
                    <div className="font-extrabold text-[#0A58CA] whitespace-nowrap">
                      الماسة للخدمات الفنية
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
