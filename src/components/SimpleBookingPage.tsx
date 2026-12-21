import { useState, useEffect } from 'react';
import {
  ArrowLeft,
  Calculator,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  MessageCircle,
  Phone,
  X,
} from 'lucide-react';
import {
  BookingEstimate,
  PHONE_HREF,
  PHONE_SECONDARY_DISPLAY,
  PHONE_SECONDARY_HREF,
  SERVICE_AREAS,
  SERVICE_COVERAGE_SHORT,
  SERVICES,
  ServiceRequest,
  TIME_SLOTS,
  WHATSAPP_DISPLAY,
} from '../data/services';
import {
  buildOrderMessage,
  buildServiceInquiryWhatsAppUrl,
  buildWhatsAppDirectUrl,
  buildWhatsAppOrderUrl,
  saveServiceRequestToFirestore,
} from '../services/requestsApi';
import { PWAInstallButton } from './PWAInstallButton';

interface SimpleBookingPageProps {
  attachedEstimate: BookingEstimate | null;
  onClearEstimate: () => void;
  onOpenCalculator: () => void;
  onTrackOrder: (referenceCode: string) => void;
  onCreateRequest: (request: ServiceRequest) => void;
  onOpenRequests: () => void;
}

interface FormErrors {
  customerName?: string;
  phone?: string;
  address?: string;
}

function getDateOffsetIso(daysOffset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + daysOffset);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function SimpleBookingPage({
  attachedEstimate,
  onClearEstimate,
  onOpenCalculator,
  onTrackOrder,
  onCreateRequest,
  onOpenRequests,
}: SimpleBookingPageProps) {
  const [serviceId, setServiceId] = useState(SERVICES[0].id);
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [area, setArea] = useState(SERVICE_AREAS[0]);
  const [address, setAddress] = useState('');
  const [preferredDate, setPreferredDate] = useState(getDateOffsetIso(0));
  const [preferredSlot, setPreferredSlot] = useState(TIME_SLOTS[4]);
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmedRequest, setConfirmedRequest] = useState<ServiceRequest | null>(null);
  const [copiedMessage, setCopiedMessage] = useState(false);

  const selectedService = SERVICES.find((s) => s.id === serviceId) ?? SERVICES[0];
  const todayIso = getDateOffsetIso(0);
  const tomorrowIso = getDateOffsetIso(1);

  useEffect(() => {
    if (attachedEstimate) {
      setServiceId(attachedEstimate.serviceId);
      setConfirmedRequest(null);
      setSubmitError(null);
    }
  }, [attachedEstimate]);

  const validate = (): FormErrors => {
    const next: FormErrors = {};
    if (customerName.trim().length < 2) {
      next.customerName = 'يرجى كتابة الاسم.';
    }
    const cleanPhone = phone.replace(/[\s-]/g, '');
    if (!/^\+?[0-9]{8,15}$/.test(cleanPhone)) {
      next.phone = 'أدخل رقم موبايل صحيح (مثال: 01097482071).';
    }
    if (address.trim().length < 4) {
      next.address = 'اكتب العنوان المختصر (الشارع أو المنطقة).';
    }
    return next;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    const validationErrors = validate();
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) return;

    const randomNum = Math.floor(1000 + Math.random() * 9000);
    const referenceCode = `MS-${new Date().getFullYear()}-${randomNum}`;
    const docId = `req_${Date.now()}_${randomNum}`;

    setIsSubmitting(true);
    try {
      const saved = await saveServiceRequestToFirestore({
        id: docId,
        referenceCode,
        customerName: customerName.trim(),
        phone: phone.trim(),
        area,
        address: address.trim(),
        serviceId: selectedService.id,
        serviceTitle: selectedService.title,
        preferredDate,
        preferredSlot: selectedService.hasCalculator ? preferredSlot : TIME_SLOTS[4],
        notes: notes.trim(),
        source: attachedEstimate ? 'estimator' : 'web',
        estimateSummary: attachedEstimate?.summaryText,
      });

      onCreateRequest(saved);
      setConfirmedRequest(saved);
      setCustomerName('');
      setPhone('');
      setAddress('');
      setNotes('');
      setErrors({});
      onClearEstimate();
    } catch {
      setSubmitError(
        'تعذر حفظ الطلب حالياً. يمكنك إرساله مباشرة على واتساب 01097482071.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyMessage = async () => {
    if (!confirmedRequest) return;
    try {
      await navigator.clipboard.writeText(buildOrderMessage(confirmedRequest));
      setCopiedMessage(true);
      setTimeout(() => setCopiedMessage(false), 2000);
    } catch {
      // Clipboard may be restricted in sandbox
    }
  };

  return (
    <main className="flex-1 py-8 sm:py-12 px-4 sm:px-6">
      <div className="max-w-2xl mx-auto space-y-6">
        {/* Clean minimal heading */}
        <div className="text-center space-y-2">
          <p className="text-xs sm:text-sm font-medium text-[#0369A1]">
            {SERVICE_COVERAGE_SHORT}
          </p>
          <h1
            className="font-display font-extrabold text-[#0B192C] leading-tight"
            style={{ fontSize: 'clamp(1.7rem, 3.2vw, 2.35rem)', textWrap: 'balance' }}
          >
            تسجيل طلب خدمة
          </h1>
          <p className="text-sm sm:text-base text-[#526071] max-w-md mx-auto leading-relaxed">
            سجّل طلبك مباشرة وسيتواصل معك فريق الماسة لتأكيد الموعد.
          </p>
        </div>

        {/* Dedicated Calculator Icon Shortcut (opens separate page) */}
        <button
          type="button"
          onClick={onOpenCalculator}
          className="w-full flex items-center justify-between gap-4 p-4 bg-white hover:bg-[#F8FAFC] border border-[#CBD5E1] hover:border-[#0369A1] rounded-xl transition-colors text-right cursor-pointer"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-lg bg-[#EFF6FF] text-[#0369A1] flex items-center justify-center shrink-0">
              <Calculator className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-sm sm:text-base text-[#0B192C]">
                حاسبة تكلفة التأسيس والتشطيب
              </div>
              <div className="text-xs text-[#526071]">
                للحمامات والمطابخ فقط · افتح صفحة الحاسبة المستقلة
              </div>
            </div>
          </div>
          <ArrowLeft className="w-5 h-5 text-[#0369A1] shrink-0" aria-hidden="true" />
        </button>

        {/* Main Simple Order Card */}
        <section className="bg-white border border-[#E2E8F0] rounded-2xl p-5 sm:p-8 shadow-[0_1px_2px_rgba(11,25,44,0.03)]">
          {confirmedRequest ? (
            <div className="text-center space-y-5 py-4">
              <CheckCircle2
                className="w-12 h-12 text-[#15803D] mx-auto"
                strokeWidth={1.6}
                aria-hidden="true"
              />

              <div className="space-y-1.5">
                <h2 className="font-display text-2xl font-extrabold text-[#0B192C]">
                  تم تسجيل طلبك بنجاح
                </h2>
                <p className="text-sm text-[#526071]">
                  تم حفظ الطلب في قاعدة البيانات برقم مرجعي:
                </p>
              </div>

              <div className="inline-block px-5 py-2.5 bg-[#F7F8FA] border border-[#E2E8F0] rounded-lg">
                <span
                  className="font-display text-xl font-extrabold text-[#0369A1] tabular-nums"
                  dir="ltr"
                >
                  {confirmedRequest.referenceCode}
                </span>
              </div>

              <div className="max-w-sm mx-auto space-y-3 pt-1">
                <a
                  href={buildWhatsAppOrderUrl(confirmedRequest)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-5 text-sm sm:text-base font-bold text-white bg-[#15803D] hover:bg-[#166534] rounded-xl transition-colors"
                >
                  <MessageCircle className="w-5 h-5" aria-hidden="true" />
                  <span>إرسال الطلب على واتساب ({WHATSAPP_DISPLAY})</span>
                </a>
                <p className="text-xs text-[#526071]">
                  لباقي التفاصيل وتأكيد الموعد والتكلفة النهائية اضغط للإرسال على واتساب.
                </p>
              </div>

              <div className="pt-4 border-t border-[#E2E8F0] flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={handleCopyMessage}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#0B192C] bg-[#F7F8FA] border border-[#CBD5E1] hover:bg-[#EEF2F6] rounded-lg cursor-pointer"
                >
                  {copiedMessage ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#15803D]" />
                      <span>تم النسخ</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>نسخ رسالة الطلب</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onTrackOrder(confirmedRequest.referenceCode)}
                  className="px-4 py-2 text-xs font-semibold text-[#0369A1] bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded-lg cursor-pointer"
                >
                  متابعة حالة الطلب
                </button>
                <button
                  type="button"
                  onClick={onOpenRequests}
                  className="px-4 py-2 text-xs font-medium text-[#0B192C] hover:bg-[#F1F5F9] rounded-lg cursor-pointer"
                >
                  عرض طلباتي
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmedRequest(null)}
                  className="px-4 py-2 text-xs font-medium text-[#526071] hover:text-[#0B192C] rounded-lg cursor-pointer"
                >
                  طلب جديد
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-6">
              {attachedEstimate && (
                <div className="p-4 rounded-xl bg-[#F0F9FF] border border-[#BAE6FD] flex items-start justify-between gap-3">
                  <div className="text-xs sm:text-sm space-y-1">
                    <div className="font-display font-bold text-[#0369A1]">
                      التكلفة التقديرية المرفقة من الحاسبة
                    </div>
                    <p className="text-[#0B192C] tabular-nums">
                      {attachedEstimate.summaryText}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onClearEstimate}
                    aria-label="إزالة التقدير"
                    className="p-1 text-[#526071] hover:text-[#0B192C] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* 1. Service picker */}
              <div>
                <span className="block font-display text-sm font-bold text-[#0B192C] mb-2.5">
                  اختر الخدمة المطلوبة
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {SERVICES.map((service) => {
                    const active = service.id === serviceId;
                    return (
                      <button
                        key={service.id}
                        type="button"
                        onClick={() => setServiceId(service.id)}
                        className={`px-3 py-3 text-right rounded-xl border text-xs sm:text-sm font-semibold transition-colors cursor-pointer leading-snug ${
                          active
                            ? 'bg-[#0B192C] text-white border-[#0B192C]'
                            : 'bg-[#F7F8FA] text-[#0B192C] border-[#E2E8F0] hover:border-[#0369A1]'
                        }`}
                      >
                        {service.shortTitle}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-[#526071] mt-2">{selectedService.summary}</p>
              </div>

              {/* Context message based on whether service uses calculator or direct contact */}
              {selectedService.hasCalculator ? (
                <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-[#F7F8FA] border border-[#E2E8F0]">
                  <span className="text-xs sm:text-sm text-[#334155]">
                    يمكنك معرفة نطاق التكلفة المبدئي قبل التسجيل من حاسبة التأسيس والتشطيب.
                  </span>
                  <button
                    type="button"
                    onClick={onOpenCalculator}
                    className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#0369A1] hover:underline whitespace-nowrap cursor-pointer"
                  >
                    <Calculator className="w-4 h-4" aria-hidden="true" />
                    <span>افتح الحاسبة</span>
                  </button>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0]">
                  <div className="space-y-0.5">
                    <div className="font-display text-sm font-bold text-[#14532D]">
                      يتم تحديد الموعد والتكلفة بالتواصل المباشر
                    </div>
                    <p className="text-xs text-[#166534]">
                      سجّل طلبك بالأسفل أو راسلني مباشرة على واتساب للاتفاق على الموعد والتكلفة.
                    </p>
                  </div>
                  <a
                    href={buildServiceInquiryWhatsAppUrl(selectedService.title)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <MessageCircle className="w-4 h-4" aria-hidden="true" />
                    <span>راسلني واتساب</span>
                  </a>
                </div>
              )}

              {/* 2. Simple essential inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="booking-name"
                    className="block text-xs font-medium text-[#526071] mb-1.5"
                  >
                    الاسم
                  </label>
                  <input
                    id="booking-name"
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="اكتب اسمك"
                    className="w-full h-11 px-3.5 bg-[#F7F8FA] border border-[#CBD5E1] rounded-lg text-sm text-[#0B192C] placeholder:text-[#94A3B8] focus:bg-white focus:border-[#0369A1]"
                  />
                  {errors.customerName && (
                    <p className="text-xs text-[#B91C1C] mt-1">{errors.customerName}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="booking-phone"
                    className="block text-xs font-medium text-[#526071] mb-1.5"
                  >
                    رقم الموبايل / واتساب
                  </label>
                  <input
                    id="booking-phone"
                    type="tel"
                    dir="ltr"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="01012345678"
                    className="w-full h-11 px-3.5 bg-[#F7F8FA] border border-[#CBD5E1] rounded-lg text-sm text-[#0B192C] text-right placeholder:text-[#94A3B8] focus:bg-white focus:border-[#0369A1] tabular-nums"
                  />
                  {errors.phone && (
                    <p className="text-xs text-[#B91C1C] mt-1">{errors.phone}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="booking-area"
                    className="block text-xs font-medium text-[#526071] mb-1.5"
                  >
                    المحافظة / المدينة
                  </label>
                  <select
                    id="booking-area"
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    className="w-full h-11 px-3 bg-[#F7F8FA] border border-[#CBD5E1] rounded-lg text-sm text-[#0B192C] focus:bg-white focus:border-[#0369A1] cursor-pointer"
                  >
                    {SERVICE_AREAS.map((areaName) => (
                      <option key={areaName} value={areaName}>
                        {areaName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="booking-address"
                    className="block text-xs font-medium text-[#526071] mb-1.5"
                  >
                    العنوان المختصر
                  </label>
                  <input
                    id="booking-address"
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="اسم الشارع أو الحي"
                    className="w-full h-11 px-3.5 bg-[#F7F8FA] border border-[#CBD5E1] rounded-lg text-sm text-[#0B192C] placeholder:text-[#94A3B8] focus:bg-white focus:border-[#0369A1]"
                  />
                  {errors.address && (
                    <p className="text-xs text-[#B91C1C] mt-1">{errors.address}</p>
                  )}
                </div>
              </div>

              {/* Date / Slot for rough-in & finishing */}
              {selectedService.hasCalculator && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="booking-date"
                      className="block text-xs font-medium text-[#526071] mb-1.5"
                    >
                      موعد المعاينة المبدئي
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPreferredDate(todayIso)}
                        className={`h-11 px-3 text-xs font-medium rounded-lg border cursor-pointer whitespace-nowrap ${
                          preferredDate === todayIso
                            ? 'bg-[#0369A1] text-white border-[#0369A1]'
                            : 'bg-[#F7F8FA] text-[#0B192C] border-[#CBD5E1]'
                        }`}
                      >
                        اليوم
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreferredDate(tomorrowIso)}
                        className={`h-11 px-3 text-xs font-medium rounded-lg border cursor-pointer whitespace-nowrap ${
                          preferredDate === tomorrowIso
                            ? 'bg-[#0369A1] text-white border-[#0369A1]'
                            : 'bg-[#F7F8FA] text-[#0B192C] border-[#CBD5E1]'
                        }`}
                      >
                        غداً
                      </button>
                      <input
                        id="booking-date"
                        type="date"
                        min={todayIso}
                        value={preferredDate}
                        onChange={(e) => setPreferredDate(e.target.value)}
                        className="flex-1 min-w-0 h-11 px-2 bg-[#F7F8FA] border border-[#CBD5E1] rounded-lg text-xs text-[#0B192C] tabular-nums"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="booking-slot"
                      className="block text-xs font-medium text-[#526071] mb-1.5"
                    >
                      الفترة المناسبة
                    </label>
                    <select
                      id="booking-slot"
                      value={preferredSlot}
                      onChange={(e) => setPreferredSlot(e.target.value)}
                      className="w-full h-11 px-3 bg-[#F7F8FA] border border-[#CBD5E1] rounded-lg text-sm text-[#0B192C] cursor-pointer"
                    >
                      {TIME_SLOTS.map((slot) => (
                        <option key={slot} value={slot}>
                          {slot}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="booking-notes"
                  className="block text-xs font-medium text-[#526071] mb-1.5"
                >
                  تفاصيل أو ملاحظات (اختياري)
                </label>
                <textarea
                  id="booking-notes"
                  rows={2}
                  maxLength={600}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="اكتب أي تفاصيل تساعدنا قبل التواصل معك..."
                  className="w-full p-3.5 bg-[#F7F8FA] border border-[#CBD5E1] rounded-lg text-sm text-[#0B192C] placeholder:text-[#94A3B8] focus:bg-white focus:border-[#0369A1] resize-y"
                />
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] space-y-1.5"
                >
                  <p>{submitError}</p>
                  <a
                    href={buildWhatsAppDirectUrl(
                      `طلب خدمة: ${selectedService.title} - الاسم: ${customerName} - الهاتف: ${phone} - العنوان: ${area} ${address}`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#15803D] hover:underline"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>إرسال مباشرة عبر واتساب {WHATSAPP_DISPLAY}</span>
                  </a>
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-6 text-sm sm:text-base font-bold text-white bg-[#0369A1] hover:bg-[#075985] disabled:opacity-60 rounded-xl transition-colors cursor-pointer disabled:cursor-wait"
              >
                {isSubmitting && (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                )}
                <span>{isSubmitting ? 'جاري تسجيل الطلب...' : 'تسجيل الطلب'}</span>
              </button>
            </form>
          )}
        </section>

        {/* Quiet direct contact & install strip */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2 text-xs sm:text-sm text-[#526071]">
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            <a
              href={PHONE_HREF}
              className="inline-flex items-center gap-1.5 font-medium text-[#0B192C] hover:text-[#0369A1] tabular-nums"
            >
              <Phone className="w-3.5 h-3.5" aria-hidden="true" />
              <span dir="ltr">{WHATSAPP_DISPLAY}</span>
            </a>
            <span aria-hidden="true" className="text-[#CBD5E1]">
              ·
            </span>
            <a
              href={PHONE_SECONDARY_HREF}
              className="inline-flex items-center gap-1.5 font-medium text-[#0B192C] hover:text-[#0369A1] tabular-nums"
            >
              <Phone className="w-3.5 h-3.5" aria-hidden="true" />
              <span dir="ltr">{PHONE_SECONDARY_DISPLAY}</span>
            </a>
          </div>

          <PWAInstallButton variant="hero" />
        </div>
      </div>
    </main>
  );
}
