import { useEffect, useState } from 'react';
import {
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  MessageCircle,
  Sparkles,
  Star,
  UserCheck,
} from 'lucide-react';
import {
  generateRefCode,
  SERVICES,
  ServiceRequest,
  STATUS_LABELS,
  TIME_SLOTS,
} from '../data/services';
import { saveServiceRequestToFirestore } from '../services/requestsApi';
import { CustomerRatingRecord } from '../services/techExtrasApi';

interface ExtractedDraft {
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

interface AdminAIWhatsAppTabProps {
  orders: ServiceRequest[];
  customerRatings: CustomerRatingRecord[];
  onOrderCreated: (order: ServiceRequest) => void;
  onOpenOrdersTab: () => void;
}

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function AdminAIWhatsAppTab({
  orders,
  customerRatings,
  onOrderCreated,
  onOpenOrdersTab,
}: AdminAIWhatsAppTabProps) {
  const [status, setStatus] = useState<{
    geminiConfigured: boolean;
    whatsappConfigured: boolean;
  } | null>(null);
  const [rawChat, setRawChat] = useState('');
  const [extractBusy, setExtractBusy] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [extractNote, setExtractNote] = useState<string | null>(null);
  const [draft, setDraft] = useState<ExtractedDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedRef, setSavedRef] = useState<string | null>(null);
  const [copiedGreeting, setCopiedGreeting] = useState(false);

  const directAiLink =
    typeof window !== 'undefined' ? `${window.location.origin}/?ai=1` : '/?ai=1';
  const greetingText = [
    'أهلاً بيك في شركة الماسة للخدمات الفنية 👋',
    'علشان تعرف السعر التقريبي وتحجز فني سباكة معتمد في ثواني (وتوصلك عروض الأسعار فوراً)، ادخل كلم المساعد الذكي من الرابط ده:',
    directAiLink,
    '',
    'الطلب بيتسجل فوراً برقم مرجعي وبيظهر للفنيين في منطقتك، ولو عندك استفسار خاص سيب رسالتك وهنرد عليك في أقرب وقت 🔧',
  ].join('\n');

  const handleCopyGreeting = async () => {
    try {
      await navigator.clipboard.writeText(greetingText);
      setCopiedGreeting(true);
      setTimeout(() => setCopiedGreeting(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  useEffect(() => {
    let active = true;
    fetch('/api/whatsapp/status')
      .then((r) => r.json())
      .then((d: { geminiConfigured?: boolean; whatsappConfigured?: boolean }) => {
        if (active) {
          setStatus({
            geminiConfigured: Boolean(d.geminiConfigured),
            whatsappConfigured: Boolean(d.whatsappConfigured),
          });
        }
      })
      .catch(() => {
        if (active) setStatus({ geminiConfigured: false, whatsappConfigured: false });
      });
    return () => {
      active = false;
    };
  }, []);

  const handleExtract = async () => {
    const clean = rawChat.trim();
    if (!clean) {
      setExtractError('الصق نص محادثة الواتساب أولاً.');
      return;
    }
    setExtractBusy(true);
    setExtractError(null);
    setExtractNote(null);
    setSavedRef(null);
    try {
      const resp = await fetch('/api/assistant-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'extract',
          messages: [{ role: 'user', text: clean }],
        }),
      });
      const contentType = resp.headers.get('content-type') || '';
      let data: {
        reply?: string;
        booking?: ExtractedDraft;
        error?: string;
      } | null = null;
      if (contentType.includes('application/json')) {
        try {
          data = await resp.json();
        } catch {
          data = null;
        }
      }
      if (!resp.ok || !data || !data.booking) {
        const rawErr = (data?.error ?? '').trim();
        if (resp.status === 404 || rawErr.toLowerCase().includes('not found')) {
          setExtractError('خدمة المساعد الذكي غير متاحة على هذه النسخة مؤقتاً — أعد نشر التحديث.');
        } else {
          setExtractError(rawErr || 'تعذر استخراج بيانات الطلب من النص.');
        }
        return;
      }
      setDraft({
        ...data.booking,
        preferredDate: data.booking.preferredDate || todayIso(),
        preferredSlot: data.booking.preferredSlot || TIME_SLOTS[4],
      });
      setExtractNote(data.reply || 'تم استخراج البيانات — راجعها وعدّل ما يلزم قبل الحفظ.');
    } catch {
      setExtractError('تعذر الاتصال بالمساعد الذكي حالياً.');
    } finally {
      setExtractBusy(false);
    }
  };

  const handleCreateFromDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    if (draft.customerName.trim().length < 2) {
      setExtractError('أدخل اسم العميل.');
      return;
    }
    if (draft.phone.replace(/\D/g, '').length < 10) {
      setExtractError('أدخل رقم موبايل صحيح.');
      return;
    }
    if (draft.area.trim().length < 2 || draft.address.trim().length < 4) {
      setExtractError('أدخل المنطقة والعنوان بالتفصيل.');
      return;
    }
    setSaving(true);
    setExtractError(null);
    try {
      const refCode = generateRefCode('MS');
      const requestId = `req_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;
      const selectedService = SERVICES.find((s) => s.id === draft.serviceId);
      const saved = await saveServiceRequestToFirestore({
        id: requestId,
        referenceCode: refCode,
        customerName: draft.customerName.trim(),
        phone: draft.phone.trim(),
        area: draft.area.trim(),
        address: draft.address.trim(),
        serviceId: selectedService?.id ?? 'emergency-maintenance',
        serviceTitle: draft.serviceTitle.trim() || selectedService?.title || 'الصيانة الدورية وطوارئ السباكة',
        preferredDate: draft.preferredDate,
        preferredSlot: draft.preferredSlot,
        notes: `[واتساب AI] ${draft.notes.trim()}`.trim().slice(0, 600),
        source: 'web',
      });
      onOrderCreated(saved);
      setSavedRef(saved.referenceCode);
      setDraft(null);
      setRawChat('');
      setExtractNote(null);
    } catch {
      setExtractError('تعذر حفظ الطلب. راجع البيانات وحاول مرة أخرى.');
    } finally {
      setSaving(false);
    }
  };

  const aiOrders = orders.filter(
    (o) => o.notes.includes('[حجز عبر المساعد الذكي]') || o.notes.includes('[واتساب AI]')
  );

  return (
    <div className="space-y-6">
      {/* Integration readiness summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="p-4 rounded-xl bg-[#F6F9FD] border border-[#D7E2EE] flex items-start gap-3">
          <Bot
            className={`w-5 h-5 shrink-0 mt-0.5 ${
              status?.geminiConfigured ? 'text-[#047857]' : 'text-[#B45309]'
            }`}
          />
          <div className="space-y-1 text-xs">
            <div className="font-bold text-[#0B2545]">
              المساعد الذكي داخل التطبيق (حجز مباشر)
            </div>
            <div className="text-[#475B75]">
              {status === null
                ? 'جاري التحقق...'
                : status.geminiConfigured
                  ? 'مفعّل — يرد على العملاء ويسجل الطلب مباشرة ليظهر للفنيين.'
                  : 'غير مفعّل — يحتاج ضبط مفتاح الذكاء الاصطناعي في الإعدادات.'}
            </div>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#F6F9FD] border border-[#D7E2EE] flex items-start gap-3">
          <MessageCircle
            className={`w-5 h-5 shrink-0 mt-0.5 ${
              status?.whatsappConfigured ? 'text-[#047857]' : 'text-[#B45309]'
            }`}
          />
          <div className="space-y-1 text-xs">
            <div className="font-bold text-[#0B2545]">
              ربط واتساب الرسمي (Webhook 24/7)
            </div>
            <div className="text-[#475B75]">
              {status === null
                ? 'جاري التحقق...'
                : status.whatsappConfigured
                  ? 'مفعّل بالكامل للرد التلقائي على رسائل واتساب الواردة.'
                  : 'جاهز للربط عند إضافة بيانات Meta WhatsApp في إعدادات Secrets (الرابط: /api/whatsapp/webhook).'}
            </div>
          </div>
        </div>
      </div>

      {/* Ready-to-copy WhatsApp Business greeting message */}
      <section className="rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5]/60 p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-sm sm:text-base font-bold text-[#065F46] inline-flex items-center gap-2">
            <MessageCircle className="w-4 h-4" />
            <span>رسالة الترحيب التلقائية جاهزة للنسخ في WhatsApp Business</span>
          </h2>
          <button
            type="button"
            onClick={() => void handleCopyGreeting()}
            className="h-9 px-3.5 rounded-lg bg-[#047857] hover:bg-[#065F46] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copiedGreeting ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedGreeting ? 'تم النسخ!' : 'نسخ الرسالة'}</span>
          </button>
        </div>
        <pre className="whitespace-pre-wrap font-sans text-xs sm:text-sm text-[#0B2545] bg-white border border-[#A7F3D0] rounded-xl p-3 leading-relaxed select-all">
          {greetingText}
        </pre>
        <p className="text-[11px] text-[#065F46]">
          الرابط بيفتح شاشة شات المساعد الذكي فوراً للعميل أول ما يضغط عليه، والطلب بيتسجل مباشرة في التطبيق بدون أي تدخل.
        </p>
      </section>

      {/* Paste WhatsApp chat -> AI extract -> edit -> publish */}
      <section className="rounded-2xl border border-[#D7E2EE] bg-white p-4 sm:p-5 space-y-4">
        <div>
          <h2 className="font-display text-base font-bold text-[#0B2545] inline-flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#0A58CA]" />
            <span>تحويل محادثة واتساب إلى طلب صيانة بالذكاء الاصطناعي</span>
          </h2>
          <p className="text-xs text-[#475B75] mt-1">
            الصق أي رسالة أو محادثة جاءتك على واتساب وسيستخرج المساعد كل البيانات — راجعها وعدّل ما تريد ثم انشرها للفنيين فوراً.
          </p>
        </div>

        <textarea
          rows={4}
          value={rawChat}
          onChange={(e) => setRawChat(e.target.value)}
          placeholder="مثال: السلام عليكم، أنا أحمد من طنطا شارع البحر عمارة 12 الدور الثالث، الموبايل 01012345678، عندي تسريب تحت حوض المطبخ ومحتاج فني بكرة العصر."
          className="w-full p-3.5 rounded-xl bg-[#F6F9FD] border border-[#D7E2EE] focus:bg-white focus:border-[#0A58CA] text-sm text-[#0B2545]"
        />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={extractBusy}
            onClick={() => void handleExtract()}
            className="h-10 px-5 rounded-xl bg-[#0A58CA] hover:bg-[#084298] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {extractBusy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>استخراج البيانات بالذكاء الاصطناعي</span>
          </button>
          {rawChat && (
            <button
              type="button"
              onClick={() => {
                setRawChat('');
                setDraft(null);
                setExtractNote(null);
                setExtractError(null);
              }}
              className="h-10 px-3 text-xs font-semibold text-[#475B75] cursor-pointer"
            >
              مسح
            </button>
          )}
        </div>

        {extractError && (
          <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
            {extractError}
          </p>
        )}

        {savedRef && (
          <div className="p-3 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs font-bold text-[#065F46] flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              تم إنشاء الطلب {savedRef} ونشره للفنيين المعتمدين بنجاح!
            </span>
            <button
              type="button"
              onClick={onOpenOrdersTab}
              className="text-[#0A58CA] hover:underline cursor-pointer"
            >
              عرض في الطلبات
            </button>
          </div>
        )}

        {draft && (
          <form
            onSubmit={(e) => void handleCreateFromDraft(e)}
            className="rounded-xl bg-[#F6F9FD] border border-[#BFDBFE] p-4 space-y-3"
          >
            {extractNote && (
              <p className="text-xs font-semibold text-[#0A58CA]">{extractNote}</p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#475B75] mb-1">
                  اسم العميل
                </label>
                <input
                  type="text"
                  required
                  value={draft.customerName}
                  onChange={(e) => setDraft({ ...draft, customerName: e.target.value })}
                  className="w-full h-10 px-3 bg-white border border-[#D7E2EE] rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#475B75] mb-1">
                  رقم الهاتف
                </label>
                <input
                  type="text"
                  dir="ltr"
                  required
                  value={draft.phone}
                  onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                  className="w-full h-10 px-3 bg-white border border-[#D7E2EE] rounded-lg text-sm text-right tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#475B75] mb-1">
                  المنطقة / المركز
                </label>
                <input
                  type="text"
                  required
                  value={draft.area}
                  onChange={(e) => setDraft({ ...draft, area: e.target.value })}
                  className="w-full h-10 px-3 bg-white border border-[#D7E2EE] rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#475B75] mb-1">
                  الخدمة
                </label>
                <select
                  value={draft.serviceId}
                  onChange={(e) => {
                    const s = SERVICES.find((x) => x.id === e.target.value);
                    setDraft({
                      ...draft,
                      serviceId: e.target.value,
                      serviceTitle: s?.title ?? draft.serviceTitle,
                    });
                  }}
                  className="w-full h-10 px-3 bg-white border border-[#D7E2EE] rounded-lg text-sm"
                >
                  {SERVICES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-[#475B75] mb-1">
                  العنوان بالتفصيل
                </label>
                <input
                  type="text"
                  required
                  value={draft.address}
                  onChange={(e) => setDraft({ ...draft, address: e.target.value })}
                  className="w-full h-10 px-3 bg-white border border-[#D7E2EE] rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#475B75] mb-1">
                  التاريخ المفضل
                </label>
                <input
                  type="date"
                  value={draft.preferredDate}
                  onChange={(e) => setDraft({ ...draft, preferredDate: e.target.value })}
                  className="w-full h-10 px-3 bg-white border border-[#D7E2EE] rounded-lg text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#475B75] mb-1">
                  الفترة
                </label>
                <select
                  value={draft.preferredSlot}
                  onChange={(e) => setDraft({ ...draft, preferredSlot: e.target.value })}
                  className="w-full h-10 px-3 bg-white border border-[#D7E2EE] rounded-lg text-sm"
                >
                  {TIME_SLOTS.map((slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-[#475B75] mb-1">
                  ملاحظات المشكلة
                </label>
                <input
                  type="text"
                  value={draft.notes}
                  onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                  className="w-full h-10 px-3 bg-white border border-[#D7E2EE] rounded-lg text-sm"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="h-9 px-4 rounded-lg border border-[#D7E2EE] bg-white text-xs font-semibold text-[#475B75] cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-9 px-5 rounded-lg bg-[#047857] hover:bg-[#065F46] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>إنشاء الطلب ونشره للفنيين</span>
              </button>
            </div>
          </form>
        )}

        <p className="text-[11px] text-[#475B75] leading-relaxed bg-[#FFFBEB] border border-[#FDE68A] rounded-xl p-3">
          ملاحظة صريحة: المساعد الذكي داخل التطبيق يسجل الطلبات مباشرة في قاعدة البيانات فوراً بدون أي تدخل. أما ربط رقم واتساب الرسمي (Webhook 24/7) ليرد تلقائياً على مدار الساعة فيعمل فور إضافة مفاتيح Meta WhatsApp في إعدادات Secrets، ولكي يكتب السيرفر نفسه مباشرة في قاعدة البيانات من خارج المتصفح يلزم تفعيل صلاحيات Google Cloud / Blaze لاحقاً.
        </p>
      </section>

      {/* AI-registered orders oversight */}
      <section className="rounded-2xl border border-[#D7E2EE] bg-white p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold text-[#0B2545]">
            طلبات سُجّلت عبر الذكاء الاصطناعي وواتساب ({aiOrders.length})
          </h3>
          <button
            type="button"
            onClick={onOpenOrdersTab}
            className="text-xs font-bold text-[#0A58CA] hover:underline cursor-pointer"
          >
            تعديل / إدارة في تبويب الطلبات
          </button>
        </div>
        {aiOrders.length === 0 ? (
          <p className="text-xs text-[#475B75] py-4 text-center border border-dashed border-[#D7E2EE] rounded-xl">
            لم يتم تسجيل طلبات عبر المساعد الذكي حتى الآن.
          </p>
        ) : (
          <div className="divide-y divide-[#D7E2EE] border border-[#D7E2EE] rounded-xl px-4">
            {aiOrders.slice(0, 20).map((o) => (
              <div
                key={o.id}
                className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div>
                  <span dir="ltr" className="font-bold text-[#0A58CA] tabular-nums">
                    {o.referenceCode}
                  </span>{' '}
                  — <strong className="text-[#0B2545]">{o.customerName}</strong> · {o.serviceTitle} ({o.area})
                </div>
                <span className="font-bold text-[#0B2545]">{STATUS_LABELS[o.status]}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Technician ratings of customers */}
      <section className="rounded-2xl border border-[#D7E2EE] bg-white p-4 sm:p-5 space-y-3">
        <h3 className="font-display text-base font-bold text-[#0B2545] inline-flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-[#0A58CA]" />
          <span>تقييمات الفنيين للعملاء ({customerRatings.length})</span>
        </h3>
        {customerRatings.length === 0 ? (
          <p className="text-xs text-[#475B75] py-4 text-center border border-dashed border-[#D7E2EE] rounded-xl">
            لا توجد تقييمات للعملاء من الفنيين حتى الآن.
          </p>
        ) : (
          <div className="divide-y divide-[#D7E2EE] border border-[#D7E2EE] rounded-xl px-4">
            {customerRatings.slice(0, 30).map((r) => (
              <div key={r.requestId} className="py-3 space-y-1 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span dir="ltr" className="font-bold text-[#0B2545] tabular-nums">
                    {r.phone}
                  </span>
                  <span className="inline-flex items-center gap-1 font-bold text-[#B45309] tabular-nums">
                    <Star className="w-3.5 h-3.5 fill-[#B45309] text-[#B45309]" />
                    {r.stars} / 5
                  </span>
                </div>
                {r.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {r.tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-2 py-0.5 rounded-md bg-[#F6F9FD] border border-[#D7E2EE] text-[11px] font-semibold text-[#0B2545]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
