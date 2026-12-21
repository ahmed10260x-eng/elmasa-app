import { useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  MessageCircle,
  Search,
  Star,
} from 'lucide-react';
import {
  OrderTrackingInfo,
  RequestStatus,
  STATUS_LABELS,
  WHATSAPP_DISPLAY,
} from '../data/services';
import {
  buildWhatsAppDirectUrl,
  fetchOrderTracking,
  submitTechnicianReview,
} from '../services/requestsApi';

const STEPS: { id: RequestStatus; label: string }[] = [
  { id: 'pending', label: 'تم استلام الطلب' },
  { id: 'assigned', label: 'تم التوجيه لفني' },
  { id: 'confirmed', label: 'تم تأكيد الموعد' },
  { id: 'completed', label: 'تم التنفيذ' },
];

function getStepIndex(status: RequestStatus): number {
  if (status === 'pending') return 0;
  if (status === 'assigned') return 1;
  if (status === 'confirmed') return 2;
  if (status === 'completed') return 3;
  return -1;
}

interface TrackOrderPageProps {
  initialCode?: string;
}

export function TrackOrderPage({ initialCode = '' }: TrackOrderPageProps) {
  const [code, setCode] = useState(initialCode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tracking, setTracking] = useState<OrderTrackingInfo | null>(null);
  const [notFound, setNotFound] = useState(false);

  // Rating state
  const [score, setScore] = useState(5);
  const [comment, setComment] = useState('');
  const [ratingBusy, setRatingBusy] = useState(false);
  const [ratingError, setRatingError] = useState<string | null>(null);
  const [ratingDone, setRatingDone] = useState(false);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = code.trim().toUpperCase();
    setError(null);
    setNotFound(false);
    setTracking(null);
    setRatingDone(false);
    setRatingError(null);

    if (!/^MS-[0-9]{4}-[0-9]{4}$/.test(clean)) {
      setError('أدخل رقم الطلب بالصيغة الصحيحة (مثال: MS-2026-1234).');
      return;
    }

    setLoading(true);
    try {
      const result = await fetchOrderTracking(clean);
      if (!result) {
        setNotFound(true);
      } else {
        setTracking(result);
      }
    } catch {
      setError('تعذر البحث عن الطلب حالياً. حاول مرة أخرى.');
    } finally {
      setLoading(false);
    }
  };

  const handleRate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tracking || !tracking.assignedTechnicianId || !tracking.assignedTechnicianName) {
      return;
    }
    setRatingBusy(true);
    setRatingError(null);
    try {
      await submitTechnicianReview({
        referenceCode: tracking.referenceCode,
        technicianId: tracking.assignedTechnicianId,
        technicianAuthUid: tracking.assignedTechnicianAuthUid,
        technicianName: tracking.assignedTechnicianName,
        score,
        comment: comment.trim(),
      });
      setRatingDone(true);
      setTracking((prev) => (prev ? { ...prev, ratingSubmitted: true } : prev));
    } catch {
      setRatingError('تعذر حفظ التقييم حالياً. حاول مرة أخرى.');
    } finally {
      setRatingBusy(false);
    }
  };

  const stepIdx = tracking ? getStepIndex(tracking.status) : -1;

  return (
    <main className="flex-1 py-8 sm:py-12 px-4 sm:px-6">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="text-center space-y-2">
          <h1
            className="font-display font-extrabold text-[#0B192C]"
            style={{ fontSize: 'clamp(1.65rem, 3vw, 2.25rem)', textWrap: 'balance' }}
          >
            متابعة حالة الطلب وتقييم الفني
          </h1>
          <p className="text-sm sm:text-base text-[#526071] leading-relaxed">
            أدخل رقم الطلب المرجعي لمتابعة مراحله وتقييم الفني بعد انتهاء الخدمة.
          </p>
        </div>

        <form
          onSubmit={(e) => void handleSearch(e)}
          className="bg-white border border-[#E2E8F0] rounded-2xl p-5 sm:p-6 space-y-4"
        >
          <label
            htmlFor="track-code"
            className="block font-display text-sm font-bold text-[#0B192C]"
          >
            رقم الطلب المرجعي
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              id="track-code"
              type="text"
              dir="ltr"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="MS-2026-1234"
              className="flex-1 h-12 px-4 bg-[#F7F8FA] border border-[#CBD5E1] rounded-lg text-sm text-[#0B192C] text-center sm:text-right placeholder:text-[#94A3B8] focus:bg-white focus:border-[#0369A1] tabular-nums"
            />
            <button
              type="submit"
              disabled={loading}
              className="h-12 px-6 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#0369A1] hover:bg-[#075985] rounded-lg cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Search className="w-4 h-4" />
              )}
              <span>بحث</span>
            </button>
          </div>
          {error && (
            <p className="text-xs text-[#B91C1C]" role="alert">
              {error}
            </p>
          )}
        </form>

        {notFound && (
          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 text-center space-y-3">
            <p className="font-display font-bold text-[#0B192C]">
              لم يتم العثور على طلب بهذا الرقم
            </p>
            <p className="text-xs sm:text-sm text-[#526071]">
              تأكد من كتابة الرقم المرجعي الصحيح أو تواصل معنا مباشرة عبر واتساب.
            </p>
            <a
              href={buildWhatsAppDirectUrl(`أرغب في الاستفسار عن الطلب رقم: ${code}`)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#15803D] hover:underline"
            >
              <MessageCircle className="w-4 h-4" />
              <span>واتساب {WHATSAPP_DISPLAY}</span>
            </a>
          </div>
        )}

        {tracking && (
          <section className="bg-white border border-[#E2E8F0] rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2E8F0] pb-4">
              <div>
                <div className="text-xs text-[#526071] tabular-nums" dir="ltr">
                  {tracking.referenceCode}
                </div>
                <h2 className="font-display text-xl font-extrabold text-[#0B192C] mt-1">
                  {tracking.serviceTitle}
                </h2>
                <p className="text-xs sm:text-sm text-[#526071] mt-1">
                  {tracking.area} ·{' '}
                  <span className="tabular-nums">{tracking.preferredDate}</span> ·{' '}
                  {tracking.preferredSlot}
                </p>
              </div>
              <div className="text-sm font-bold text-[#0369A1]">
                {STATUS_LABELS[tracking.status]}
              </div>
            </div>

            {tracking.status === 'cancelled' ? (
              <p className="text-sm text-[#B91C1C] font-medium">
                تم إلغاء هذا الطلب. إذا كنت بحاجة لإعادة الحجز يمكنك تسجيل طلب جديد أو
                التواصل معنا.
              </p>
            ) : (
              <ol className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {STEPS.map((step, idx) => {
                  const done = stepIdx >= idx;
                  return (
                    <li
                      key={step.id}
                      className={`p-3 rounded-xl border text-center space-y-1.5 ${
                        done
                          ? 'bg-[#F0F9FF] border-[#BAE6FD] text-[#0B192C]'
                          : 'bg-[#F7F8FA] border-[#E2E8F0] text-[#94A3B8]'
                      }`}
                    >
                      <div className="text-xs font-bold tabular-nums">0{idx + 1}</div>
                      <div className="text-xs font-semibold">{step.label}</div>
                    </li>
                  );
                })}
              </ol>
            )}

            {tracking.assignedTechnicianName && (
              <div className="p-4 rounded-xl bg-[#F7F8FA] border border-[#E2E8F0] text-sm">
                <span className="text-[#526071]">الفني المكلّف: </span>
                <strong className="text-[#0B192C]">{tracking.assignedTechnicianName}</strong>
              </div>
            )}

            {/* Technician Rating after completion */}
            {tracking.status === 'completed' &&
              tracking.assignedTechnicianId &&
              tracking.assignedTechnicianName && (
                <div className="pt-4 border-t border-[#E2E8F0]">
                  {tracking.ratingSubmitted || ratingDone ? (
                    <div className="flex items-center gap-2.5 text-sm font-semibold text-[#15803D]">
                      <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                      <span>شكراً لك! تم تسجيل تقييمك للفني بنجاح.</span>
                    </div>
                  ) : (
                    <form onSubmit={(e) => void handleRate(e)} className="space-y-4">
                      <div>
                        <h3 className="font-display text-base font-bold text-[#0B192C]">
                          قيّم أداء الفني ({tracking.assignedTechnicianName})
                        </h3>
                        <p className="text-xs text-[#526071] mt-0.5">
                          تقييمك يساعدنا في الحفاظ على جودة الخدمة وحقوق العملاء.
                        </p>
                      </div>

                      <div className="flex items-center gap-2" role="radiogroup" aria-label="تقييم من 1 إلى 5 نجوم">
                        {[1, 2, 3, 4, 5].map((value) => (
                          <button
                            key={value}
                            type="button"
                            aria-label={`${value} من 5`}
                            onClick={() => setScore(value)}
                            className="p-1.5 rounded-lg hover:bg-[#FEF9C3] cursor-pointer"
                          >
                            <Star
                              className={`w-7 h-7 ${
                                value <= score
                                  ? 'fill-[#F59E0B] text-[#F59E0B]'
                                  : 'text-[#CBD5E1]'
                              }`}
                            />
                          </button>
                        ))}
                        <span className="text-sm font-bold text-[#0B192C] tabular-nums mr-2">
                          {score} / 5
                        </span>
                      </div>

                      <textarea
                        rows={2}
                        maxLength={400}
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        placeholder="اكتب رأيك في الخدمة والالتزام بالموعد (اختياري)"
                        className="w-full p-3 bg-[#F7F8FA] border border-[#CBD5E1] rounded-lg text-sm text-[#0B192C] placeholder:text-[#94A3B8] focus:bg-white focus:border-[#0369A1]"
                      />

                      {ratingError && (
                        <p className="text-xs text-[#B91C1C]" role="alert">
                          {ratingError}
                        </p>
                      )}

                      <button
                        type="submit"
                        disabled={ratingBusy}
                        className="px-6 py-2.5 text-sm font-semibold text-white bg-[#0369A1] hover:bg-[#075985] rounded-lg cursor-pointer disabled:opacity-60"
                      >
                        {ratingBusy ? 'جاري الإرسال...' : 'إرسال التقييم'}
                      </button>
                    </form>
                  )}
                </div>
              )}
          </section>
        )}
      </div>
    </main>
  );
}
