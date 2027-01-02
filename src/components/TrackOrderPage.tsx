import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  MessageCircle,
  Search,
  Star,
  Store,
  UserCheck,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  canCustomerCancelOrder,
  OrderBid,
  OrderTrackingInfo,
  RequestStatus,
  ServiceRequest,
  STATUS_LABELS,
  STORE_ORDER_STATUS_LABELS,
  StoreOrderStatus,
  StoreOrderTracking,
  WHATSAPP_DISPLAY,
} from '../data/services';
import {
  acceptTechnicianBid,
  buildWhatsAppDirectUrl,
  cancelServiceRequestByCustomer,
  fetchBidsForOrder,
  fetchOrderTracking,
  fetchOwnedOrderByRefCode,
  fetchStoreOrderTracking,
  submitMerchantReview,
  submitTechnicianReview,
} from '../services/requestsApi';
import { fetchTechnicianPhotosMap } from '../services/techExtrasApi';

const SERVICE_STEPS: { id: RequestStatus; label: string }[] = [
  { id: 'pending', label: 'تم استلام الطلب' },
  { id: 'assigned', label: 'تم التوجيه لفني' },
  { id: 'confirmed', label: 'تم تأكيد الموعد' },
  { id: 'completed', label: 'تم التنفيذ' },
];

const STORE_STEPS: { id: StoreOrderStatus; label: string }[] = [
  { id: 'new', label: 'طلب جديد' },
  { id: 'confirmed', label: 'تم التأكيد والتجهيز' },
  { id: 'delivered', label: 'تم التسليم' },
];

function getServiceStepIndex(status: RequestStatus): number {
  if (status === 'pending') return 0;
  if (status === 'assigned') return 1;
  if (status === 'confirmed') return 2;
  if (status === 'completed') return 3;
  return -1;
}

function getStoreStepIndex(status: StoreOrderStatus): number {
  if (status === 'new') return 0;
  if (status === 'confirmed') return 1;
  if (status === 'delivered') return 2;
  return -1;
}

interface TrackOrderPageProps {
  initialCode?: string;
  onOrderCancelled?: (requestId: string) => void;
}

export function TrackOrderPage({
  initialCode = '',
  onOrderCancelled,
}: TrackOrderPageProps) {
  const [code, setCode] = useState(initialCode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [currentUid, setCurrentUid] = useState<string | null>(
    auth.currentUser?.uid ?? null
  );

  // Service order state (MS-)
  const [tracking, setTracking] = useState<OrderTrackingInfo | null>(null);
  const [ownedOrder, setOwnedOrder] = useState<ServiceRequest | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [bids, setBids] = useState<OrderBid[]>([]);
  const [techPhotos, setTechPhotos] = useState<Record<string, string>>({});
  const [acceptingBidId, setAcceptingBidId] = useState<string | null>(null);
  const [bidError, setBidError] = useState<string | null>(null);
  const [bidSuccess, setBidSuccess] = useState<string | null>(null);

  // Store order state (ST-)
  const [storeTracking, setStoreTracking] = useState<StoreOrderTracking | null>(null);

  // Rating state (shared for technician or merchant)
  const [score, setScore] = useState(5);
  const [comment, setComment] = useState('');
  const [reviewerName, setReviewerName] = useState('');
  const [ratingBusy, setRatingBusy] = useState(false);
  const [ratingError, setRatingError] = useState<string | null>(null);
  const [ratingDone, setRatingDone] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCurrentUid(user?.uid ?? null);
    });
    return unsub;
  }, []);

  const refreshOwnership = useCallback(async (refCode: string, uid: string | null) => {
    if (!uid) {
      setOwnedOrder(null);
      return;
    }
    try {
      const mine = await fetchOwnedOrderByRefCode(refCode, uid);
      setOwnedOrder(mine);
    } catch {
      setOwnedOrder(null);
    }
  }, []);

  useEffect(() => {
    if (!tracking) {
      setOwnedOrder(null);
      return;
    }
    void refreshOwnership(tracking.referenceCode, currentUid);
  }, [tracking?.referenceCode, currentUid, refreshOwnership]);

  const runLookup = async (rawCode: string) => {
    const clean = rawCode.trim().toUpperCase();
    setError(null);
    setNotFound(false);
    setTracking(null);
    setOwnedOrder(null);
    setConfirmCancel(false);
    setCancelError(null);
    setStoreTracking(null);
    setBids([]);
    setBidError(null);
    setBidSuccess(null);
    setRatingDone(false);
    setRatingError(null);
    setComment('');
    setScore(5);

    const isServiceCode = /^MS-[0-9]{4}-[0-9]{4,8}$/.test(clean);
    const isStoreCode = /^ST-[0-9]{4}-[0-9]{4,8}$/.test(clean);

    if (!isServiceCode && !isStoreCode) {
      setError('أدخل رقم الطلب بالصيغة الصحيحة (مثال: MS-2026-123456 للخدمات أو ST-2026-123456 للمعرض).');
      return;
    }

    setLoading(true);
    try {
      if (isServiceCode) {
        const result = await fetchOrderTracking(clean);
        if (!result) {
          setNotFound(true);
        } else {
          setTracking(result);
          if (auth.currentUser?.uid) {
            void refreshOwnership(clean, auth.currentUser.uid);
          }
          if (result.status === 'pending' || result.acceptedBidId) {
            try {
              const incomingBids = await fetchBidsForOrder(clean);
              setBids(incomingBids);
              const ids = [
                ...incomingBids.map((b) => b.technicianId),
                ...(result.assignedTechnicianId ? [result.assignedTechnicianId] : []),
              ];
              if (ids.length > 0) {
                void fetchTechnicianPhotosMap(ids).then((map) => setTechPhotos(map));
              }
            } catch {
              setBids([]);
            }
          } else if (result.assignedTechnicianId) {
            void fetchTechnicianPhotosMap([result.assignedTechnicianId]).then((map) =>
              setTechPhotos(map)
            );
          }
        }
      } else {
        const result = await fetchStoreOrderTracking(clean);
        if (!result) {
          setNotFound(true);
        } else {
          setStoreTracking(result);
        }
      }
    } catch {
      setError('تعذر البحث عن الطلب حالياً. حاول مرة أخرى.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialCode && initialCode.trim().length >= 8) {
      setCode(initialCode);
      void runLookup(initialCode);
    }
  }, [initialCode]);

  useEffect(() => {
    if (!tracking || tracking.status !== 'completed') return;
    try {
      const wantsRate = new URLSearchParams(window.location.search).get('rate') === '1';
      if (!wantsRate) return;
      const el = document.getElementById('rating-section');
      if (el) {
        setTimeout(() => {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 120);
      }
    } catch {
      // ignore URL parsing errors
    }
  }, [tracking]);

  const handleConfirmCancelOrder = async () => {
    if (!ownedOrder || !tracking) return;
    setCancelling(true);
    setCancelError(null);
    try {
      await cancelServiceRequestByCustomer({
        id: ownedOrder.id,
        referenceCode: ownedOrder.referenceCode,
        customerUid: ownedOrder.customerUid,
        status: tracking.status,
        acceptedByTech: tracking.acceptedByTech,
      });
      setTracking((prev) => (prev ? { ...prev, status: 'cancelled' } : prev));
      setOwnedOrder((prev) => (prev ? { ...prev, status: 'cancelled' } : prev));
      setBids([]);
      setConfirmCancel(false);
      onOrderCancelled?.(ownedOrder.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'AUTH_REQUIRED') {
        setCancelError('يجب تسجيل الدخول بالحساب صاحب الطلب لإلغائه.');
      } else if (msg === 'NOT_OWNER') {
        setCancelError('لا يمكنك إلغاء طلب يخص حساباً آخر.');
      } else if (msg === 'CANNOT_CANCEL_STARTED') {
        setCancelError('لا يمكن إلغاء الطلب إلا وهو قيد المراجعة فقط.');
      } else {
        setCancelError('تعذر إلغاء الطلب حالياً. حاول مرة أخرى.');
      }
    } finally {
      setCancelling(false);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    await runLookup(code);
  };

  const handleAcceptBid = async (bid: OrderBid) => {
    if (!tracking) return;
    setAcceptingBidId(bid.id);
    setBidError(null);
    setBidSuccess(null);
    try {
      await acceptTechnicianBid({
        referenceCode: tracking.referenceCode,
        bid,
        allBids: bids,
      });
      setTracking((prev) =>
        prev
          ? {
              ...prev,
              status: 'assigned',
              assignedTechnicianId: bid.technicianId,
              assignedTechnicianAuthUid: bid.technicianAuthUid,
              assignedTechnicianName: bid.technicianName,
              acceptedBidId: bid.id,
              agreedPrice: bid.proposedPrice,
            }
          : prev
      );
      setBids((prev) =>
        prev.map((b) => ({
          ...b,
          status: b.id === bid.id ? 'accepted' : b.status === 'pending' ? 'rejected' : b.status,
        }))
      );
      setBidSuccess(
        `تم قبول عرض الفني ${bid.technicianName} بسعر ${bid.proposedPrice.toLocaleString('ar-EG')} ج.م.`
      );
    } catch {
      setBidError('تعذر قبول العرض حالياً. يرجى المحاولة مرة أخرى.');
    } finally {
      setAcceptingBidId(null);
    }
  };

  const handleRateTechnician = async (e: React.FormEvent) => {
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

  const handleRateMerchant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeTracking) return;
    setRatingBusy(true);
    setRatingError(null);
    try {
      await submitMerchantReview({
        referenceCode: storeTracking.referenceCode,
        partnerId: storeTracking.partnerId,
        partnerAuthUid: storeTracking.partnerAuthUid,
        shopName: storeTracking.shopName,
        reviewerName: reviewerName.trim() || 'عميل',
        score,
        comment: comment.trim(),
      });
      setRatingDone(true);
      setStoreTracking((prev) => (prev ? { ...prev, ratingSubmitted: true } : prev));
    } catch {
      setRatingError('تعذر حفظ تقييم المعرض حالياً. حاول مرة أخرى.');
    } finally {
      setRatingBusy(false);
    }
  };

  const stepIdx = tracking ? getServiceStepIndex(tracking.status) : -1;
  const storeStepIdx = storeTracking ? getStoreStepIndex(storeTracking.status) : -1;

  return (
    <main className="flex-1 py-8 sm:py-12 px-4 sm:px-6">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="text-center space-y-2">
          <h1
            className="font-extrabold text-[#0B2545]"
            style={{ fontSize: 'clamp(1.6rem, 3vw, 2.2rem)', textWrap: 'balance' }}
          >
            متابعة الطلب، العروض، والتقييم
          </h1>
          <p className="text-sm text-[#4F637D] leading-relaxed">
            أدخل رقم طلب الخدمة (MS) لمراجعة عروض الفنيين وتقييم الفني، أو رقم طلب المعرض (ST)
            لمتابعة التوصيل وتقييم التاجر.
          </p>
        </div>

        <form
          onSubmit={(e) => void handleSearch(e)}
          className="bg-white border border-[#D7E2EE] rounded-2xl p-5 sm:p-6 space-y-3.5 shadow-xs"
        >
          <label
            htmlFor="track-code"
            className="block text-sm font-bold text-[#0B2545]"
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
              placeholder="MS-2026-123456  أو  ST-2026-123456"
              className="flex-1 h-12 px-4 bg-[#F6F9FD] border border-[#D7E2EE] rounded-xl text-sm text-[#0B2545] text-center sm:text-right placeholder:text-[#9AA6A8] focus:bg-white focus:border-[#0A58CA] tabular-nums"
            />
            <button
              type="submit"
              disabled={loading}
              className="h-12 px-6 inline-flex items-center justify-center gap-2 text-sm font-bold text-white bg-[#0A58CA] hover:bg-[#084298] rounded-xl cursor-pointer disabled:opacity-60 whitespace-nowrap"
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
            <p className="text-xs text-[#B91C1C] font-semibold" role="alert">
              {error}
            </p>
          )}
        </form>

        {notFound && (
          <div className="bg-white border border-[#D7E2EE] rounded-2xl p-6 text-center space-y-3">
            <p className="font-bold text-[#0B2545]">
              لم يتم العثور على طلب بهذا الرقم
            </p>
            <p className="text-xs sm:text-sm text-[#4F637D]">
              تأكد من كتابة الرقم المرجعي الصحيح أو تواصل معنا مباشرة عبر واتساب.
            </p>
            <a
              href={buildWhatsAppDirectUrl(`أرغب في الاستفسار عن الطلب رقم: ${code}`)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-bold text-[#15803D] hover:underline"
            >
              <MessageCircle className="w-4 h-4" />
              <span>واتساب {WHATSAPP_DISPLAY}</span>
            </a>
          </div>
        )}

        {/* SERVICE ORDER RESULT (MS-) */}
        {tracking && (
          <section className="bg-white border border-[#D7E2EE] rounded-2xl p-6 sm:p-8 space-y-6 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#D7E2EE] pb-4">
              <div>
                <div className="text-xs text-[#4F637D] tabular-nums" dir="ltr">
                  {tracking.referenceCode}
                </div>
                <h2 className="text-xl font-extrabold text-[#0B2545] mt-1">
                  {tracking.serviceTitle}
                </h2>
                <p className="text-xs sm:text-sm text-[#4F637D] mt-1">
                  {tracking.area} ·{' '}
                  <span className="tabular-nums">{tracking.preferredDate}</span> ·{' '}
                  {tracking.preferredSlot}
                </p>
              </div>
              <div className="text-sm font-bold text-[#0A58CA]">
                {STATUS_LABELS[tracking.status]}
              </div>
            </div>

            {tracking.status === 'cancelled' ? (
              <p className="text-sm text-[#B91C1C] font-medium">
                تم إلغاء هذا الطلب. يمكنك تسجيل طلب جديد أو التواصل معنا.
              </p>
            ) : (
              <ol className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {SERVICE_STEPS.map((step, idx) => {
                  const done = stepIdx >= idx;
                  return (
                    <li
                      key={step.id}
                      className={`p-3 rounded-xl border text-center space-y-1.5 ${
                        done
                          ? 'bg-[#0A58CA]/8 border-[#0A58CA]/25 text-[#0B2545]'
                          : 'bg-[#F6F9FD] border-[#D7E2EE] text-[#9AA6A8]'
                      }`}
                    >
                      <div className="text-xs font-bold tabular-nums">0{idx + 1}</div>
                      <div className="text-xs font-semibold">{step.label}</div>
                    </li>
                  );
                })}
              </ol>
            )}

            {/* Owner-only order cancellation before execution starts */}
            {ownedOrder &&
              canCustomerCancelOrder(tracking) &&
              canCustomerCancelOrder(ownedOrder) && (
                <div className="pt-2 border-t border-[#D7E2EE] space-y-3">
                  {cancelError && (
                    <p
                      role="alert"
                      className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2"
                    >
                      {cancelError}
                    </p>
                  )}

                  {confirmCancel ? (
                    <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] space-y-3">
                      <div className="flex items-start gap-2 text-xs sm:text-sm text-[#991B1B]">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                        <span className="leading-relaxed font-medium">
                          تأكيد إلغاء الطلب نهائياً؟ سيتم تحديث حالته إلى «ملغي» لدى الإدارة
                          والفنيين.
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={cancelling}
                          onClick={() => void handleConfirmCancelOrder()}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg cursor-pointer disabled:opacity-60"
                        >
                          {cancelling && (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          )}
                          <span>تأكيد الإلغاء</span>
                        </button>
                        <button
                          type="button"
                          disabled={cancelling}
                          onClick={() => {
                            setConfirmCancel(false);
                            setCancelError(null);
                          }}
                          className="px-4 py-2 text-xs font-semibold text-[#334155] bg-white border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-lg cursor-pointer disabled:opacity-60"
                        >
                          تراجع
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-[#4F637D]">
                        يمكنك إلغاء طلبك قبل بدء التنفيذ.
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setCancelError(null);
                          setConfirmCancel(true);
                        }}
                        className="h-9 px-4 text-xs font-bold text-[#B91C1C] bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] rounded-lg cursor-pointer"
                      >
                        إلغاء الطلب
                      </button>
                    </div>
                  )}
                </div>
              )}

            {bidSuccess && (
              <div className="p-3.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs sm:text-sm font-bold text-[#065F46] flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <span>{bidSuccess}</span>
              </div>
            )}

            {bidError && (
              <p className="text-xs font-semibold text-[#B91C1C]" role="alert">
                {bidError}
              </p>
            )}

            {/* Incoming Technician Price Offers (Negotiation) */}
            {tracking.status === 'pending' && (
              <div className="space-y-3 pt-2 border-t border-[#D7E2EE]">
                <div>
                  <h3 className="text-base font-extrabold text-[#0B2545]">
                    عروض أسعار الفنيين ({bids.length})
                  </h3>
                  <p className="text-xs text-[#4F637D]">
                    قارن بين الأسعار وتقييمات الفنيين، ثم اختر العرض المناسب أو تفاوض عبر واتساب.
                  </p>
                </div>

                {bids.length === 0 ? (
                  <div className="p-5 rounded-xl bg-[#F6F9FD] border border-dashed border-[#D7E2EE] text-center text-xs sm:text-sm text-[#4F637D]">
                    طلبك ظاهر الآن للفنيين المعتمدين، وستظهر عروض الأسعار هنا فور تقديمها.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {bids.map((bid) => (
                      <div
                        key={bid.id}
                        className="p-4 rounded-xl bg-[#F6F9FD] border border-[#D7E2EE] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-3">
                          {techPhotos[bid.technicianId] ? (
                            <img
                              src={techPhotos[bid.technicianId]}
                              alt={bid.technicianName}
                              className="w-12 h-12 rounded-xl object-cover border border-[#D7E2EE] shrink-0"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-xl bg-[#0A58CA]/10 text-[#0A58CA] font-extrabold text-sm flex items-center justify-center shrink-0">
                              {bid.technicianName.trim().slice(0, 1) || 'ف'}
                            </div>
                          )}
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-extrabold text-[#0B2545]">
                                {bid.technicianName}
                              </span>
                              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#B45309]">
                                <Star className="w-3.5 h-3.5 fill-[#B45309]" />
                                <span className="tabular-nums">
                                  {bid.ratingCount > 0
                                    ? `${bid.avgRating} (${bid.ratingCount})`
                                    : 'جديد'}
                                </span>
                              </span>
                            </div>
                            <p className="text-xs text-[#4F637D]">{bid.specialty}</p>
                            {bid.message && (
                              <p className="text-xs text-[#0B2545] bg-white border border-[#D7E2EE] rounded-lg px-2.5 py-1.5 mt-1">
                                {bid.message}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-row sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                          <div className="text-lg font-extrabold text-[#0A58CA] tabular-nums">
                            {bid.proposedPrice.toLocaleString('ar-EG')} ج.م
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={acceptingBidId === bid.id}
                              onClick={() => void handleAcceptBid(bid)}
                              className="h-9 px-3.5 text-xs font-bold text-white bg-[#0A58CA] hover:bg-[#084298] rounded-lg cursor-pointer disabled:opacity-60 inline-flex items-center gap-1"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              {acceptingBidId === bid.id ? 'جاري القبول...' : 'قبول العرض'}
                            </button>
                            <a
                              href={buildWhatsAppDirectUrl(
                                `مرحباً إدارة الماسة، أود التفاوض على عرض الفني ${bid.technicianName} بسعر ${bid.proposedPrice} ج.م لطلب رقم ${tracking.referenceCode}.`
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="h-9 px-2.5 text-xs font-bold text-[#15803D] bg-white border border-[#D7E2EE] rounded-lg inline-flex items-center gap-1"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              تفاوض
                            </a>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tracking.assignedTechnicianName && (
              <div className="p-4 rounded-xl bg-[#F6F9FD] border border-[#D7E2EE] space-y-2.5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    {tracking.assignedTechnicianId &&
                      techPhotos[tracking.assignedTechnicianId] && (
                        <img
                          src={techPhotos[tracking.assignedTechnicianId]}
                          alt={tracking.assignedTechnicianName}
                          className="w-10 h-10 rounded-xl object-cover border border-[#D7E2EE] shrink-0"
                        />
                      )}
                    <div>
                      <span className="text-[#4F637D]">الفني المكلّف: </span>
                      <strong className="text-[#0B2545]">{tracking.assignedTechnicianName}</strong>
                    </div>
                  </div>
                  {typeof tracking.agreedPrice === 'number' && tracking.agreedPrice > 0 && (
                    <div className="font-extrabold text-[#0A58CA] tabular-nums">
                      السعر المتفق عليه: {tracking.agreedPrice.toLocaleString('ar-EG')} ج.م
                    </div>
                  )}
                </div>
                {tracking.acceptedByTech && tracking.status !== 'cancelled' ? (
                  <div className="flex items-center gap-2 p-2.5 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-xs sm:text-sm font-bold text-[#047857]">
                    <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>
                      قبل الفني {tracking.assignedTechnicianName} طلبك وجاري التنسيق معك على الموعد.
                    </span>
                  </div>
                ) : (
                  tracking.status === 'assigned' &&
                  tracking.acceptedBidId && (
                    <div className="flex items-center gap-2 p-2.5 rounded-lg bg-[#0A58CA]/8 border border-[#0A58CA]/20 text-xs sm:text-sm font-semibold text-[#0B2545]">
                      <CheckCircle2 className="w-4 h-4 shrink-0 text-[#0A58CA]" aria-hidden="true" />
                      <span>
                        تم إرسال طلبك مباشرة إلى الفني {tracking.assignedTechnicianName} وإلى الإدارة للتواصل معك وتأكيد الموعد.
                      </span>
                    </div>
                  )
                )}
              </div>
            )}

            {/* Technician Rating after completion */}
            {tracking.status === 'completed' &&
              tracking.assignedTechnicianId &&
              tracking.assignedTechnicianName && (
                <div
                  id="rating-section"
                  className="p-4 sm:p-5 rounded-2xl bg-[#FFFBEB]/60 border border-[#FDE68A]"
                >
                  {tracking.ratingSubmitted || ratingDone ? (
                    <div className="flex items-center gap-2.5 text-sm font-semibold text-[#15803D]">
                      <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                      <span>شكراً لك! تم تسجيل تقييمك للفني بنجاح.</span>
                    </div>
                  ) : (
                    <form onSubmit={(e) => void handleRateTechnician(e)} className="space-y-4">
                      <div>
                        <h3 className="text-base font-bold text-[#0B2545]">
                          قيّم أداء الفني ({tracking.assignedTechnicianName})
                        </h3>
                        <p className="text-xs text-[#4F637D] mt-0.5">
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
                            className="p-1.5 rounded-lg hover:bg-[#FEF3C7] cursor-pointer"
                          >
                            <Star
                              className={`w-7 h-7 ${
                                value <= score
                                  ? 'fill-[#B45309] text-[#B45309]'
                                  : 'text-[#D6D0C4]'
                              }`}
                            />
                          </button>
                        ))}
                        <span className="text-sm font-bold text-[#0B2545] tabular-nums mr-2">
                          {score} / 5
                        </span>
                      </div>

                      <textarea
                        rows={2}
                        maxLength={400}
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        placeholder="اكتب رأيك في الخدمة والالتزام بالموعد (اختياري)"
                        className="w-full p-3 bg-[#F6F9FD] border border-[#D7E2EE] rounded-xl text-sm text-[#0B2545] focus:bg-white focus:border-[#0A58CA]"
                      />

                      {ratingError && (
                        <p className="text-xs text-[#B91C1C]" role="alert">
                          {ratingError}
                        </p>
                      )}

                      <button
                        type="submit"
                        disabled={ratingBusy}
                        className="px-6 py-2.5 text-sm font-bold text-white bg-[#0A58CA] hover:bg-[#084298] rounded-xl cursor-pointer disabled:opacity-60"
                      >
                        {ratingBusy ? 'جاري الإرسال...' : 'إرسال التقييم'}
                      </button>
                    </form>
                  )}
                </div>
              )}
          </section>
        )}

        {/* STORE ORDER RESULT (ST-) */}
        {storeTracking && (
          <section className="bg-white border border-[#D7E2EE] rounded-2xl p-6 sm:p-8 space-y-6 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#D7E2EE] pb-4">
              <div>
                <div className="text-xs text-[#4F637D] tabular-nums" dir="ltr">
                  {storeTracking.referenceCode}
                </div>
                <h2 className="text-xl font-extrabold text-[#0B2545] mt-1">
                  {storeTracking.productTitle}
                </h2>
                <p className="text-xs sm:text-sm text-[#4F637D] mt-1 inline-flex flex-wrap items-center gap-1.5">
                  <Store className="w-3.5 h-3.5 text-[#0A58CA]" />
                  <span>{storeTracking.shopName}</span>
                  <span>·</span>
                  <span className="tabular-nums">الكمية: {storeTracking.quantity}</span>
                  <span>·</span>
                  <strong className="text-[#0B2545] tabular-nums">
                    الإجمالي: {storeTracking.totalAmount.toLocaleString('ar-EG')} ج.م
                  </strong>
                </p>
              </div>
              <div className="text-sm font-bold text-[#0A58CA]">
                {STORE_ORDER_STATUS_LABELS[storeTracking.status]}
              </div>
            </div>

            {storeTracking.status === 'cancelled' ? (
              <p className="text-sm text-[#B91C1C] font-medium">
                تم إلغاء هذا الطلب. يمكنك الطلب مجدداً من معرض التجار أو التواصل معنا.
              </p>
            ) : (
              <ol className="grid grid-cols-3 gap-3">
                {STORE_STEPS.map((step, idx) => {
                  const done = storeStepIdx >= idx;
                  return (
                    <li
                      key={step.id}
                      className={`p-3 rounded-xl border text-center space-y-1.5 ${
                        done
                          ? 'bg-[#0A58CA]/8 border-[#0A58CA]/25 text-[#0B2545]'
                          : 'bg-[#F6F9FD] border-[#D7E2EE] text-[#9AA6A8]'
                      }`}
                    >
                      <div className="text-xs font-bold tabular-nums">0{idx + 1}</div>
                      <div className="text-xs font-semibold">{step.label}</div>
                    </li>
                  );
                })}
              </ol>
            )}

            {/* Merchant Rating after confirmed/delivered */}
            {(storeTracking.status === 'confirmed' ||
              storeTracking.status === 'delivered') && (
              <div className="pt-4 border-t border-[#D7E2EE]">
                {storeTracking.ratingSubmitted || ratingDone ? (
                  <div className="flex items-center gap-2.5 text-sm font-semibold text-[#15803D]">
                    <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                    <span>شكراً لك! تم تسجيل تقييمك للمعرض بنجاح.</span>
                  </div>
                ) : (
                  <form onSubmit={(e) => void handleRateMerchant(e)} className="space-y-4">
                    <div>
                      <h3 className="text-base font-bold text-[#0B2545]">
                        قيّم المعرض / التاجر ({storeTracking.shopName})
                      </h3>
                      <p className="text-xs text-[#4F637D] mt-0.5">
                        تقييمك يساعد باقي العملاء في اختيار المعارض الموثوقة وجودة الخامات.
                      </p>
                    </div>

                    <div className="flex items-center gap-2" role="radiogroup" aria-label="تقييم المعرض من 1 إلى 5 نجوم">
                      {[1, 2, 3, 4, 5].map((value) => (
                        <button
                          key={value}
                          type="button"
                          aria-label={`${value} من 5`}
                          onClick={() => setScore(value)}
                          className="p-1.5 rounded-lg hover:bg-[#FEF3C7] cursor-pointer"
                        >
                          <Star
                            className={`w-7 h-7 ${
                              value <= score
                                ? 'fill-[#B45309] text-[#B45309]'
                                : 'text-[#D6D0C4]'
                            }`}
                          />
                        </button>
                      ))}
                      <span className="text-sm font-bold text-[#0B2545] tabular-nums mr-2">
                        {score} / 5
                      </span>
                    </div>

                    <input
                      type="text"
                      value={reviewerName}
                      onChange={(e) => setReviewerName(e.target.value)}
                      placeholder="اسمك الأول (اختياري)"
                      className="w-full h-11 px-3 bg-[#F6F9FD] border border-[#D7E2EE] rounded-xl text-sm text-[#0B2545] focus:bg-white focus:border-[#0A58CA]"
                    />

                    <textarea
                      rows={2}
                      maxLength={400}
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="اكتب رأيك في جودة الأصناف والأسعار وسرعة التوصيل (اختياري)"
                      className="w-full p-3 bg-[#F6F9FD] border border-[#D7E2EE] rounded-xl text-sm text-[#0B2545] focus:bg-white focus:border-[#0A58CA]"
                    />

                    {ratingError && (
                      <p className="text-xs text-[#B91C1C]" role="alert">
                        {ratingError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={ratingBusy}
                      className="px-6 py-2.5 text-sm font-bold text-white bg-[#0A58CA] hover:bg-[#084298] rounded-xl cursor-pointer disabled:opacity-60"
                    >
                      {ratingBusy ? 'جاري الإرسال...' : 'إرسال تقييم المعرض'}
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
