import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  CheckCheck,
  CheckCircle2,
  MessageCircle,
  RotateCcw,
  Send,
  Wrench,
  X,
} from 'lucide-react';
import {
  generateRefCode,
  ServiceRequest,
  TIME_SLOTS,
} from '../data/services';
import {
  buildSaveReferenceWhatsAppUrl,
  buildWhatsAppDirectUrl,
  buildWhatsAppOrderUrl,
  saveServiceRequestToFirestore,
} from '../services/requestsApi';

interface ChatMessage {
  role: 'user' | 'model';
  text: string;
  time: string;
}

interface BookingDraft {
  customerName: string;
  phone: string;
  area: string;
  address: string;
  serviceId: string;
  serviceTitle: string;
  preferredDate: string;
  preferredSlot: string;
  notes: string;
}

interface AssistantApiResponse {
  reply: string;
  readyToBook: boolean;
  suggestedPriceRange?: string;
  booking: BookingDraft;
  error?: string;
}

interface AIBookingAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOrderCreated: (order: ServiceRequest) => void;
  onTrackOrder: (referenceCode: string) => void;
  onOpenRegularBooking?: () => void;
}

function nowTimeLabel(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function createInitialGreeting(): ChatMessage {
  return {
    role: 'model',
    text: 'أهلاً بيك في الماسة للخدمات الفنية 👋\nقولي إيه المشكلة ومنطقتك، وهقولك السعر التقريبي وأسجلك الطلب فوراً للفنيين.',
    time: nowTimeLabel(),
  };
}

const QUICK_PROMPTS = [
  'عندي تسريب مياه في الحمام',
  'عايز أركب سخان كهرباء',
  'البلاعة مسدودة النهاردة',
  'تغيير شمعات فلتر 7 مراحل',
];

function formatEgyptDateToday(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeArabicDigits(input: string): string {
  return (input || '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function isNotFoundText(value?: string): boolean {
  const clean = (value ?? '').trim().toLowerCase();
  return clean === 'not found' || clean === 'no found' || clean.includes('not found');
}

export function AIBookingAssistantModal({
  isOpen,
  onClose,
  onOrderCreated,
  onTrackOrder,
  onOpenRegularBooking,
}: AIBookingAssistantModalProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(() => [createInitialGreeting()]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<BookingDraft | null>(null);
  const [priceRange, setPriceRange] = useState('');
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [createdOrder, setCreatedOrder] = useState<ServiceRequest | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      endRef.current?.scrollIntoView({ behavior: 'auto' });
    }
  }, [isOpen, messages.length, busy, createdOrder]);

  const whatsAppHandoffUrl = useMemo(() => {
    if (createdOrder) return buildWhatsAppOrderUrl(createdOrder);
    const userSummary = messages
      .filter((m) => m.role === 'user')
      .slice(-3)
      .map((m) => m.text)
      .join(' | ');
    const lines = [
      'السلام عليكم شركة الماسة للخدمات الفنية 👋',
      userSummary ? `تفاصيل طلبي: ${userSummary}` : 'أرغب في الاستفسار وحجز فني سباكة.',
      draft?.customerName ? `الاسم: ${draft.customerName}` : '',
      draft?.phone ? `الموبايل: ${draft.phone}` : '',
      draft?.area ? `المنطقة: ${draft.area}` : '',
      draft?.address ? `العنوان: ${draft.address}` : '',
    ].filter(Boolean);
    return buildWhatsAppDirectUrl(lines.join('\n'));
  }, [createdOrder, messages, draft]);

  if (!isOpen) return null;

  const commitOrderToFirestore = async (b: BookingDraft) => {
    if (createdOrder || submittingOrder) return;
    setSubmittingOrder(true);
    setError(null);
    try {
      const refCode = generateRefCode('MS');
      const requestId = `req_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;
      const cleanNotes = `[حجز عبر المساعد الذكي] ${b.notes || ''}`.trim().slice(0, 600);
      const cleanName = b.customerName.trim().slice(0, 100);
      const validPhone = normalizeArabicDigits(b.phone).replace(/[^0-9+\s-]/g, '').trim().slice(0, 20);
      const phoneDigits = validPhone.replace(/\D/g, '');
      const cleanArea = b.area.trim().slice(0, 80);
      const cleanAddress = b.address.trim().slice(0, 250);

      if (cleanName.length < 2) {
        setError('اكتب الاسم الكريم (حرفان على الأقل) لإتمام التسجيل.');
        return;
      }
      if (phoneDigits.length < 10) {
        setError('اكتب رقم موبايل مصري صحيح (11 رقم يبدأ بـ 01) لإتمام التسجيل.');
        return;
      }
      if (cleanArea.length < 2 || cleanAddress.length < 4) {
        setError('اكتب المنطقة والعنوان بالتفصيل لإتمام التسجيل.');
        return;
      }

      const validDate = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(normalizeArabicDigits(b.preferredDate))
        ? normalizeArabicDigits(b.preferredDate)
        : formatEgyptDateToday();
      const saved = await saveServiceRequestToFirestore({
        id: requestId,
        referenceCode: refCode,
        customerName: cleanName,
        phone: validPhone,
        area: cleanArea,
        address: cleanAddress,
        serviceId: /^[a-zA-Z0-9_-]+$/.test(b.serviceId || '')
          ? b.serviceId
          : 'emergency-maintenance',
        serviceTitle: (b.serviceTitle || 'الصيانة الدورية وطوارئ السباكة').slice(0, 140),
        preferredDate: validDate,
        preferredSlot: (b.preferredSlot || TIME_SLOTS[4]).slice(0, 60),
        notes: cleanNotes,
        source: 'web',
        estimateSummary: priceRange ? priceRange.slice(0, 200) : undefined,
      });
      setCreatedOrder(saved);
      onOrderCreated(saved);
      setMessages((prev) => [
        ...prev,
        {
          role: 'model',
          text: `تم تسجيل طلبك بنجاح ✅\nالرقم المرجعي: ${saved.referenceCode}\nطلبك ظهر دلوقتي للفنيين المعتمدين وإدارة الماسة.`,
          time: nowTimeLabel(),
        },
      ]);
    } catch {
      setError('حصلت مشكلة أثناء تسجيل الطلب تلقائياً. راجع رقم الهاتف والعنوان وجرب مرة أخرى.');
    } finally {
      setSubmittingOrder(false);
    }
  };

  const sendMessage = async (textOverride?: string) => {
    const cleanText = (textOverride ?? input).trim();
    if (!cleanText || busy || submittingOrder || createdOrder) return;

    const nextHistory: ChatMessage[] = [
      ...messages,
      { role: 'user', text: cleanText, time: nowTimeLabel() },
    ];
    setMessages(nextHistory);
    setInput('');
    setError(null);
    setBusy(true);

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 25_000);

    try {
      const resp = await fetch('/api/assistant-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          mode: 'chat',
          messages: nextHistory.slice(-10).map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const contentType = resp.headers.get('content-type') || '';
      let data: AssistantApiResponse | null = null;
      if (contentType.includes('application/json')) {
        try {
          data = (await resp.json()) as AssistantApiResponse;
        } catch {
          data = null;
        }
      }

      if (!resp.ok || !data || !data.booking) {
        const rawErr = data?.error;
        if (resp.status === 404 || isNotFoundText(rawErr)) {
          setError(
            'المساعد الذكي غير متاح على هذه النسخة مؤقتاً — يمكنك المتابعة على واتساب أو فتح نموذج الحجز المباشر.'
          );
        } else {
          setError(rawErr || 'تعذر الاتصال بالمساعد الذكي حالياً. حاول مرة أخرى.');
        }
        return;
      }

      const safeReply =
        !data.reply || isNotFoundText(data.reply)
          ? 'تمام، استلمت رسالتك. ممكن تكمل باقي البيانات (زي رقم الموبايل والعنوان) عشان أسجل الطلب فوراً؟'
          : data.reply;

      setMessages((prev) => [...prev, { role: 'model', text: safeReply, time: nowTimeLabel() }]);
      setDraft(data.booking);
      if (data.suggestedPriceRange) setPriceRange(data.suggestedPriceRange);

      if (data.readyToBook) {
        await commitOrderToFirestore(data.booking);
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setError('الرد أخذ وقتاً أطول من المعتاد — جرّب الإرسال مرة أخرى أو كمّل مباشرة على واتساب.');
      } else {
        setError('تعذر الاتصال بالخادم. تأكد من الإنترنت وحاول مرة أخرى.');
      }
    } finally {
      window.clearTimeout(timer);
      setBusy(false);
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  };

  const handleReset = () => {
    setMessages([createInitialGreeting()]);
    setDraft(null);
    setPriceRange('');
    setError(null);
    setCreatedOrder(null);
    setInput('');
  };

  const canManuallySubmit = Boolean(
    draft &&
      draft.customerName.trim().length >= 2 &&
      draft.phone.replace(/\D/g, '').length >= 10 &&
      draft.area.trim().length >= 2 &&
      draft.address.trim().length >= 4 &&
      !createdOrder
  );

  const summaryBits = draft
    ? [
        draft.customerName && `الاسم: ${draft.customerName}`,
        draft.phone && draft.phone,
        draft.area && draft.area,
      ].filter(Boolean)
    : [];

  return (
    <div
      className="fixed inset-0 z-50 bg-[#071E45]/60 flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="مساعد الماسة الذكي للحجز المباشر"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg bg-[#EFEAE2] sm:rounded-3xl rounded-t-3xl shadow-2xl overflow-hidden flex flex-col h-[92vh] sm:h-[82vh] max-h-[760px]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Lightweight WhatsApp-style header in Al-Masa Royal Blue */}
        <header className="almasa-hero-surface text-white px-4 py-3 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative w-10 h-10 rounded-full bg-white/15 flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5 text-white" aria-hidden="true" />
              <span
                className="w-2.5 h-2.5 rounded-full bg-[#22C55E] border-2 border-[#0A58CA] absolute bottom-0 left-0"
                aria-hidden="true"
              />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-extrabold text-sm sm:text-base leading-tight truncate">
                مساعد الماسة
              </h2>
              <p className="text-[11px] text-[#DBEAFE] truncate">
                {busy
                  ? 'يكتب الآن...'
                  : submittingOrder
                    ? 'يسجل الطلب...'
                    : 'متصل · رد فوري وحجز مباشر'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <a
              href={whatsAppHandoffUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="كمّل المحادثة على واتساب"
              className="h-9 px-2.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4" />
              <span>واتساب</span>
            </a>
            <button
              type="button"
              onClick={handleReset}
              aria-label="محادثة جديدة"
              title="محادثة جديدة"
              className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 inline-flex items-center justify-center cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق المساعد الذكي"
              className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Crisp WhatsApp-style messages stream */}
        <div className="flex-1 overflow-y-auto px-3 sm:px-4 py-3 space-y-2">
          {messages.map((msg, idx) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={idx}
                className={`flex ${isUser ? 'justify-start' : 'justify-end'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-[13px] sm:text-sm leading-relaxed whitespace-pre-wrap shadow-xs ${
                    isUser
                      ? 'bg-[#D9FDD3] text-[#111B21] rounded-tr-sm'
                      : 'bg-white text-[#111B21] rounded-tl-sm'
                  }`}
                >
                  <div>{msg.text}</div>
                  <div
                    className={`mt-1 flex items-center gap-1 text-[10px] text-[#667781] tabular-nums ${
                      isUser ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    <span>{msg.time}</span>
                    {isUser && <CheckCheck className="w-3.5 h-3.5 text-[#0A58CA]" />}
                  </div>
                </div>
              </div>
            );
          })}

          {messages.length === 1 && !busy && !createdOrder && (
            <div className="flex flex-wrap gap-1.5 pt-2">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void sendMessage(q)}
                  className="px-3 py-1.5 rounded-full bg-white border border-[#D1D7DB] hover:border-[#0A58CA] text-xs font-semibold text-[#0B2545] cursor-pointer shadow-xs"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          {(busy || submittingOrder) && (
            <div className="flex justify-end">
              <div className="inline-flex items-center gap-1.5 px-4 py-3 rounded-2xl rounded-tl-sm bg-white shadow-xs">
                <span className="w-2 h-2 rounded-full bg-[#0A58CA]/60 animate-bounce [animation-delay:0ms]" />
                <span className="w-2 h-2 rounded-full bg-[#0A58CA]/60 animate-bounce [animation-delay:120ms]" />
                <span className="w-2 h-2 rounded-full bg-[#0A58CA]/60 animate-bounce [animation-delay:240ms]" />
              </div>
            </div>
          )}

          {createdOrder && (
            <div className="rounded-2xl bg-white border border-[#A7F3D0] p-3.5 space-y-2.5 text-xs shadow-xs">
              <div className="flex items-center gap-1.5 font-extrabold text-[#065F46]">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>تم تسجيل الطلب وظهر للفنيين</span>
              </div>
              <div className="text-[#0B2545]">
                الرقم المرجعي:{' '}
                <strong dir="ltr" className="text-[#0A58CA] tabular-nums">
                  {createdOrder.referenceCode}
                </strong>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onTrackOrder(createdOrder.referenceCode);
                  }}
                  className="h-9 px-3 rounded-xl bg-[#0A58CA] hover:bg-[#084298] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>متابعة الطلب</span>
                </button>
                <a
                  href={buildSaveReferenceWhatsAppUrl(createdOrder)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-9 px-3 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white font-bold inline-flex items-center gap-1.5"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>حفظ على واتساب</span>
                </a>
                <button
                  type="button"
                  onClick={handleReset}
                  className="h-9 px-3 rounded-xl bg-[#EEF4FB] text-[#0B2545] font-semibold cursor-pointer"
                >
                  طلب جديد
                </button>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="text-xs font-semibold text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-3 py-2.5 space-y-2"
            >
              <p>{error}</p>
              <div className="flex flex-wrap gap-1.5">
                <a
                  href={whatsAppHandoffUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-8 px-3 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white font-bold inline-flex items-center gap-1.5"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>كمّل على واتساب</span>
                </a>
                {onOpenRegularBooking && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenRegularBooking();
                    }}
                    className="h-8 px-3 rounded-lg bg-[#0A58CA] hover:bg-[#084298] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    <span>نموذج الحجز المباشر</span>
                  </button>
                )}
              </div>
            </div>
          )}

          <div ref={endRef} />
        </div>

        {/* Compact draft strip (keeps chat stream uncluttered) */}
        {(summaryBits.length > 0 || priceRange) && !createdOrder && (
          <div className="px-3 py-2 bg-[#F8FAFC] border-t border-[#D7E2EE] flex items-center justify-between gap-2 text-[11px] shrink-0">
            <div className="min-w-0 truncate text-[#475B75]">
              {priceRange && (
                <span className="font-bold text-[#047857] ml-2">{priceRange}</span>
              )}
              <span>{summaryBits.join(' · ')}</span>
            </div>
            {canManuallySubmit && draft && (
              <button
                type="button"
                disabled={submittingOrder}
                onClick={() => void commitOrderToFirestore(draft)}
                className="h-7 px-3 rounded-lg bg-[#047857] hover:bg-[#065F46] text-white font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap disabled:opacity-60"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>تأكيد الحجز</span>
              </button>
            )}
          </div>
        )}

        {/* Lightweight input bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="px-2.5 py-2.5 bg-[#F0F2F5] border-t border-[#D1D7DB] flex items-center gap-2 shrink-0"
        >
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={busy || submittingOrder || Boolean(createdOrder)}
            placeholder={createdOrder ? 'تم تسجيل طلبك بنجاح' : 'اكتب رسالتك...'}
            className="flex-1 h-11 px-4 rounded-full bg-white border border-[#D1D7DB] focus:border-[#0A58CA] focus:outline-none text-sm text-[#111B21]"
          />
          <button
            type="submit"
            disabled={busy || submittingOrder || !input.trim() || Boolean(createdOrder)}
            aria-label="إرسال"
            className="w-11 h-11 rounded-full bg-[#0A58CA] hover:bg-[#084298] text-white inline-flex items-center justify-center cursor-pointer disabled:opacity-45 shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
