import { useState, useEffect } from 'react';
import { loadGuest } from '../services/guestProfile';
import {
  ArrowRight,
  Calculator,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  MessageCircle,
  X,
} from 'lucide-react';
import {
  BookingEstimate,
  CustomerAccount,
  generateRefCode,
  SERVICE_AREAS,
  SERVICES,
  ServiceRequest,
  TIME_SLOTS,
  WHATSAPP_DISPLAY,
} from '../data/services';
import {
  buildOrderMessage,
  buildSaveReferenceWhatsAppUrl,
  buildServiceInquiryWhatsAppUrl,
  buildWhatsAppDirectUrl,
  buildWhatsAppOrderUrl,
  saveServiceRequestToFirestore,
} from '../services/requestsApi';
import { AreaVillageSelect } from './AreaVillageSelect';

interface SimpleBookingPageProps {
  attachedEstimate: BookingEstimate | null;
  signedInCustomer?: CustomerAccount | null;
  onBackHome: () => void;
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
  signedInCustomer,
  onBackHome,
  onClearEstimate,
  onOpenCalculator,
  onTrackOrder,
  onCreateRequest,
  onOpenRequests,
}: SimpleBookingPageProps) {
  const [serviceId, setServiceId] = useState(SERVICES[0].id);
  const [customerName, setCustomerName] = useState(signedInCustomer?.name ?? loadGuest()?.name ?? '');
  const [phone, setPhone] = useState(signedInCustomer?.phone ?? loadGuest()?.phone ?? '');
  const [area, setArea] = useState(signedInCustomer?.area || loadGuest()?.area || SERVICE_AREAS[0]);
  const [address, setAddress] = useState(signedInCustomer?.address ?? loadGuest()?.address ?? '');
  const [preferredDate, setPreferredDate] = useState(getDateOffsetIso(0));
  const [preferredSlot, setPreferredSlot] = useState(TIME_SLOTS[4]);
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmedRequest, setConfirmedRequest] = useState<ServiceRequest | null>(null);
  const [copiedMessage, setCopiedMessage] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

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

  useEffect(() => {
    if (signedInCustomer) {
      setCustomerName((prev) => prev || signedInCustomer.name);
      setPhone((prev) => prev || signedInCustomer.phone);
      setArea((prev) =>
        prev === SERVICE_AREAS[0] && signedInCustomer.area
          ? signedInCustomer.area
          : prev
      );
      setAddress((prev) => prev || signedInCustomer.address);
    }
  }, [signedInCustomer]);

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

    const referenceCode = generateRefCode('MS');
    const suffix = referenceCode.split('-')[2] ?? String(Math.floor(100000 + Math.random() * 900000));
    const docId = `req_${Date.now()}_${suffix}`;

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
      if (!signedInCustomer) {
        setCustomerName('');
        setPhone('');
        setAddress('');
      }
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
      // Clipboard may be restricted
    }
  };

  const handleCopyCode = async () => {
    if (!confirmedRequest) return;
    try {
      await navigator.clipboard.writeText(confirmedRequest.referenceCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Clipboard may be restricted
    }
  };

  return (
    <main className="flex-1 py-6 sm:py-10 px-4 sm:px-6">
      <div className="max-w-2xl mx-auto space-y-5">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#525963] hover:text-[#0A1F4D] cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
            <span>العودة للرئيسية</span>
          </button>

          <button
            type="button"
            onClick={onOpenCalculator}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#0B57C2] hover:underline cursor-pointer"
          >
            <Calculator className="w-4 h-4" aria-hidden="true" />
            <span>حاسبة التكلفة</span>
          </button>
        </div>

        <section className="almasa-glass-card border border-[#D6E2F4] rounded-2xl p-5 sm:p-8 shadow-[0_8px_24px_rgba(10, 31, 77,0.05)]">
          {confirmedRequest ? (
            <div className="text-center space-y-5 py-4">
              <CheckCircle2
                className="w-12 h-12 text-[#15803D] mx-auto"
                strokeWidth={1.6}
                aria-hidden="true"
              />

              <div className="space-y-1.5">
                <h1 className="font-display text-2xl font-extrabold text-[#0A1F4D]">
                  تم تسجيل طلبك بنجاح
                </h1>
                <p className="text-sm text-[#525963]">
                  الرقم المرجعي لمتابعة الطلب:
                </p>
              </div>

              <div className="inline-block px-5 py-2.5 bg-[#F1F6FD] border border-[#D6E2F4] rounded-lg">
                <span
                  className="font-display text-xl font-extrabold text-[#0B57C2] tabular-nums"
                  dir="ltr"
                >
                  {confirmedRequest.referenceCode}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleCopyCode()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#0B57C2] bg-[#F1F6FD] border border-[#D4D0C7] hover:bg-[#EAE7DF] rounded-xl cursor-pointer"
                >
                  {copiedCode ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#15803D]" aria-hidden="true" />
                      <span>تم نسخ الرقم</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>نسخ الرقم المرجعي</span>
                    </>
                  )}
                </button>
                <a
                  href={buildSaveReferenceWhatsAppUrl(confirmedRequest)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] hover:bg-[#DCFCE7] rounded-xl"
                >
                  <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>حفظه على واتساب</span>
                </a>
              </div>

              {confirmedRequest.customerUid ? (
                <p className="text-xs text-[#525963]">
                  تم ربط الطلب تلقائياً وسيظهر في «طلباتي» على هذا الجهاز مباشرة دون الحاجة
                  لإدخال الرقم المرجعي.
                </p>
              ) : (
                <p className="text-xs text-[#92400E] bg-[#FEF3C7] border border-[#F59E0B] rounded-lg px-3 py-2 max-w-md mx-auto leading-relaxed">
                  تم حفظ الطلب برقم مرجعي، لكن تعذر ربطه تلقائياً بجلسة ضيف على هذا
                  المتصفح حالياً (يرجى التأكد من تفعيل الدخول المجهول Anonymous في إعدادات
                  Firebase). احتفظ بالرقم المرجعي أعلاه أو تواصل عبر واتساب لأي تعديل أو
                  إلغاء.
                </p>
              )}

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
              </div>

              <div className="pt-4 border-t border-[#D6E2F4] flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={handleCopyMessage}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#0A1F4D] bg-[#F1F6FD] border border-[#D4D0C7] hover:bg-[#EAE7DF] rounded-lg cursor-pointer"
                >
                  {copiedMessage ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#15803D]" />
                      <span>تم النسخ</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>نسخ الرسالة</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onTrackOrder(confirmedRequest.referenceCode)}
                  className="px-4 py-2 text-xs font-semibold text-[#0B57C2] bg-[#CCDFFB] hover:bg-[#99BEF6] rounded-lg cursor-pointer"
                >
                  متابعة حالة الطلب
                </button>
                <button
                  type="button"
                  onClick={onOpenRequests}
                  className="px-4 py-2 text-xs font-medium text-[#0A1F4D] hover:bg-[#F1F6FD] rounded-lg cursor-pointer"
                >
                  عرض طلباتي
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmedRequest(null)}
                  className="px-4 py-2 text-xs font-medium text-[#525963] hover:text-[#0A1F4D] rounded-lg cursor-pointer"
                >
                  طلب جديد
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              <div className="text-center space-y-1 pb-1">
                <h1 className="font-display text-2xl font-extrabold text-[#0A1F4D]">
                  طلب خدمة
                </h1>
                <p className="text-xs sm:text-sm text-[#525963]">
                  {signedInCustomer
                    ? `مسجّل الدخول باسم ${signedInCustomer.name} · بياناتك جاهزة`
                    : 'سجّل طلبك مباشرة بدون حساب وسنتواصل معك فوراً'}
                </p>
              </div>

              {attachedEstimate && (
                <div className="p-3.5 rounded-xl bg-[#F0F5FD] border border-[#99BEF6] flex items-start justify-between gap-3">
                  <div className="text-xs sm:text-sm space-y-0.5">
                    <div className="font-display font-bold text-[#0B57C2]">
                      التقدير المرفق من الحاسبة
                    </div>
                    <p className="text-[#0A1F4D] tabular-nums">
                      {attachedEstimate.summaryText}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onClearEstimate}
                    aria-label="إزالة التقدير"
                    className="p-1 text-[#525963] hover:text-[#0A1F4D] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              <div>
                <span className="block font-display text-sm font-bold text-[#0A1F4D] mb-2">
                  اختر الخدمة
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {SERVICES.map((service) => {
                    const active = service.id === serviceId;
                    return (
                      <button
                        key={service.id}
                        type="button"
                        onClick={() => setServiceId(service.id)}
                        className={`px-3 py-2.5 text-right rounded-xl border text-xs sm:text-sm font-semibold transition-colors cursor-pointer leading-snug ${
                          active
                            ? 'bg-[#0A1F4D] text-white border-[#0A1F4D]'
                            : 'bg-[#F8FAFF] text-[#0A1F4D] border-[#D6E2F4] hover:border-[#0B57C2]'
                        }`}
                      >
                        {service.shortTitle}
                      </button>
                    );
                  })}
                </div>
              </div>

              {!selectedService.hasCalculator && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0]">
                  <p className="text-xs text-[#166534]">
                    يتم تحديد الموعد والتكلفة بالتواصل المباشر أو عبر واتساب.
                  </p>
                  <a
                    href={buildServiceInquiryWhatsAppUrl(selectedService.title)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg whitespace-nowrap shrink-0"
                  >
                    <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>راسلني واتساب</span>
                  </a>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="booking-name"
                    className="block text-xs font-medium text-[#525963] mb-1"
                  >
                    الاسم
                  </label>
                  <input
                    id="booking-name"
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="اكتب اسمك"
                    className="w-full h-11 px-3.5 bg-[#F8FAFF] border border-[#D4D0C7] rounded-xl text-sm text-[#0A1F4D] focus:bg-white focus:border-[#0B57C2]"
                  />
                  {errors.customerName && (
                    <p className="text-xs text-[#B91C1C] mt-1">{errors.customerName}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="booking-phone"
                    className="block text-xs font-medium text-[#525963] mb-1"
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
                    className="w-full h-11 px-3.5 bg-[#F8FAFF] border border-[#D4D0C7] rounded-xl text-sm text-[#0A1F4D] text-right focus:bg-white focus:border-[#0B57C2] tabular-nums"
                  />
                  {errors.phone && (
                    <p className="text-xs text-[#B91C1C] mt-1">{errors.phone}</p>
                  )}
                </div>
              </div>

              <div className="space-y-3.5">
                <AreaVillageSelect
                  idPrefix="booking-area"
                  value={area}
                  onChange={setArea}
                  labelClassName="block text-xs font-medium text-[#525963] mb-1"
                  selectClassName="w-full min-w-0 h-11 px-3 bg-[#F8FAFF] border border-[#D4D0C7] rounded-xl text-sm text-[#0A1F4D] focus:bg-white focus:border-[#0B57C2] cursor-pointer box-border"
                />

                <div>
                  <label
                    htmlFor="booking-address"
                    className="block text-xs font-medium text-[#525963] mb-1"
                  >
                    العنوان بالتفصيل (الشارع / المعلم المميز)
                  </label>
                  <input
                    id="booking-address"
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="اسم الشارع أو الحي أو أقرب علامة مميزة"
                    className="w-full h-11 px-3.5 bg-[#F8FAFF] border border-[#D4D0C7] rounded-xl text-sm text-[#0A1F4D] focus:bg-white focus:border-[#0B57C2]"
                  />
                  {errors.address && (
                    <p className="text-xs text-[#B91C1C] mt-1">{errors.address}</p>
                  )}
                </div>
              </div>

              {selectedService.hasCalculator && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="booking-date"
                      className="block text-xs font-medium text-[#525963] mb-1"
                    >
                      موعد المعاينة
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPreferredDate(todayIso)}
                        className={`h-11 px-3 text-xs font-medium rounded-xl border cursor-pointer whitespace-nowrap ${
                          preferredDate === todayIso
                            ? 'bg-[#0B57C2] text-white border-[#0B57C2]'
                            : 'bg-[#F8FAFF] text-[#0A1F4D] border-[#D4D0C7]'
                        }`}
                      >
                        اليوم
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreferredDate(tomorrowIso)}
                        className={`h-11 px-3 text-xs font-medium rounded-xl border cursor-pointer whitespace-nowrap ${
                          preferredDate === tomorrowIso
                            ? 'bg-[#0B57C2] text-white border-[#0B57C2]'
                            : 'bg-[#F8FAFF] text-[#0A1F4D] border-[#D4D0C7]'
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
                        className="flex-1 min-w-0 h-11 px-2 bg-[#F8FAFF] border border-[#D4D0C7] rounded-xl text-xs text-[#0A1F4D] tabular-nums"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="booking-slot"
                      className="block text-xs font-medium text-[#525963] mb-1"
                    >
                      الفترة المناسبة
                    </label>
                    <select
                      id="booking-slot"
                      value={preferredSlot}
                      onChange={(e) => setPreferredSlot(e.target.value)}
                      className="w-full h-11 px-3 bg-[#F8FAFF] border border-[#D4D0C7] rounded-xl text-sm text-[#0A1F4D] cursor-pointer"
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
                  className="block text-xs font-medium text-[#525963] mb-1"
                >
                  ملاحظات (اختياري)
                </label>
                <textarea
                  id="booking-notes"
                  rows={2}
                  maxLength={600}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="أي تفاصيل إضافية..."
                  className="w-full p-3 bg-[#F8FAFF] border border-[#D4D0C7] rounded-xl text-sm text-[#0A1F4D] focus:bg-white focus:border-[#0B57C2] resize-y"
                />
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] space-y-1"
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
                    <span>إرسال عبر واتساب {WHATSAPP_DISPLAY}</span>
                  </a>
                </div>
              )}

              <p className="text-xs text-[#5B626D]">بإرسال الطلب بتوافق إننا نتواصل معاك ونبعتلك عروض على رقمك، وتقدر توقفها في أي وقت.</p>
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full h-12 inline-flex items-center justify-center gap-2 px-6 text-sm sm:text-base font-bold text-white bg-[#0B57C2] hover:bg-[#08459C] disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
              >
                {isSubmitting && (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                )}
                <span>{isSubmitting ? 'جاري تسجيل الطلب...' : 'تأكيد وإرسال الطلب'}</span>
              </button>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}
