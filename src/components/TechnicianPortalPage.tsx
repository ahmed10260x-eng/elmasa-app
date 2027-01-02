import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  Bell,
  Briefcase,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Gavel,
  ImagePlus,
  KeyRound,
  Loader2,
  LogOut,
  MessageCircle,
  Phone,
  Printer,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Star,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import {
  auth,
  isValidUsernameFormat,
  mapAuthErrorMessage,
  normalizeUsername,
  resolveAuthEmailForUsername,
} from '../firebase';
import {
  calculateCustomerPriceWithMarkup,
  extractBaseAndMarkup,
  OrderBid,
  PAYMENT_PROOF_STATUS_LABELS,
  PublicOrder,
  REGISTRATION_STATUS_LABELS,
  RequestStatus,
  ServiceRequest,
  STATUS_LABELS,
  Technician,
  TechnicianReview,
  WHATSAPP_DISPLAY,
} from '../data/services';
import {
  acceptAssignedOrderByTechnician,
  buildPlainWhatsAppUrl,
  buildTechnicianInvoiceWhatsAppUrl,
  buildWhatsAppDirectUrl,
  completeOrderByTechnician,
  compressReceiptImage,
  fetchBidsForOrder,
  fetchOpenPublicOrders,
  fetchOrdersForTechnician,
  fetchReviewsForTechnician,
  fetchTechnicianProfileByAuthUid,
  submitTechnicianBid,
  submitTechnicianPaymentProof,
  subscribeOpenPublicOrders,
  subscribeOrdersForTechnician,
  subscribeTechnicianProfile,
  toggleTechnicianOwnAvailability,
  updateServiceRequestStatusInFirestore,
} from '../services/requestsApi';
import { BrandLogo } from './BrandLogo';
import { ContractModal } from './ContractModal';
import { EmailPasswordSetupBanner } from './EmailPasswordSetupBanner';
import { ChangePasswordModal } from './ChangePasswordModal';
import { PricesAndWarrantyModal, WarrantyPrefill } from './PricesAndWarrantyModal';
import { buildCustomerRatingWhatsAppUrl } from '../services/ratingLink';
import {
  getTechNotificationPermission,
  isTechNotificationPrefEnabled,
  isWebPushConfigured,
  requestTechNotificationPermission,
  showTechOrderNotification,
  TechNotificationState,
} from '../services/notifications';
import {
  buildCustomerSummaryByPhone,
  CUSTOMER_RATING_TAGS,
  CustomerRatingRecord,
  CustomerRatingTag,
  ensureTechUidDoc,
  fetchCustomerRatings,
  fetchTechnicianPhoto,
  normalizePhoneKey,
  submitCustomerRating,
  uploadTechnicianPhoto,
} from '../services/techExtrasApi';

interface TechnicianPortalPageProps {
  onRegisterNew: () => void;
}

type TechTab = 'market' | 'assigned' | 'reviews';

export function TechnicianPortalPage({
  onRegisterNew,
}: TechnicianPortalPageProps) {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [authReady, setAuthReady] = useState(false);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [needsProviderSetup, setNeedsProviderSetup] = useState(false);

  const [profile, setProfile] = useState<Technician | null>(null);
  const [orders, setOrders] = useState<ServiceRequest[]>([]);
  const [openOrders, setOpenOrders] = useState<PublicOrder[]>([]);
  const [myBidsMap, setMyBidsMap] = useState<Record<string, OrderBid>>({});
  const [reviews, setReviews] = useState<TechnicianReview[]>([]);
  const [activeTab, setActiveTab] = useState<TechTab>('market');

  // Bid draft state per order
  const [activeBidOrderRef, setActiveBidOrderRef] = useState<string | null>(null);
  const [bidPrice, setBidPrice] = useState('');
  const [bidMessage, setBidMessage] = useState('');
  const [bidBusy, setBidBusy] = useState(false);
  const [bidNotice, setBidNotice] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [availBusy, setAvailBusy] = useState(false);
  const [showContract, setShowContract] = useState(false);

  // Invoice modal state (customer-facing, zero commission mention)
  const [invoiceOrder, setInvoiceOrder] = useState<ServiceRequest | null>(null);
  const [invoiceAmount, setInvoiceAmount] = useState('');
  const [invoiceNotes, setInvoiceNotes] = useState('');

  // Complete job drawer state
  const [completingOrderId, setCompletingOrderId] = useState<string | null>(null);
  const [collectedAmount, setCollectedAmount] = useState('');

  // Payment proof upload state
  const [proofOrderId, setProofOrderId] = useState<string | null>(null);
  const [proofPreview, setProofPreview] = useState<string | null>(null);
  const [proofNote, setProofNote] = useState('');
  const [proofBusy, setProofBusy] = useState(false);
  const [proofError, setProofError] = useState<string | null>(null);
  const [viewingProofImage, setViewingProofImage] = useState<string | null>(null);

  // Warranty certificate modal state
  const [warrantyOrder, setWarrantyOrder] = useState<WarrantyPrefill | null>(null);

  // Technician photo & customer ratings state
  const [techPhoto, setTechPhoto] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [customerRatings, setCustomerRatings] = useState<CustomerRatingRecord[]>([]);
  const [ratingCustomerOrder, setRatingCustomerOrder] = useState<ServiceRequest | null>(null);
  const [custRateStars, setCustRateStars] = useState(5);
  const [custRateTags, setCustRateTags] = useState<CustomerRatingTag[]>([]);
  const [custRateBusy, setCustRateBusy] = useState(false);
  const [custRateError, setCustRateError] = useState<string | null>(null);

  // Real-time OS / Service Worker notification state
  const [notifPerm, setNotifPerm] = useState<TechNotificationState>(() =>
    getTechNotificationPermission()
  );
  const [notifEnabled, setNotifEnabled] = useState<boolean>(() =>
    isTechNotificationPrefEnabled()
  );
  const [notifMessage, setNotifMessage] = useState<string | null>(null);
  const knownOrderIdsRef = useRef<Set<string> | null>(null);
  const knownOpenRefsRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const loadPortalData = useCallback(async (uid: string) => {
    setLoading(true);
    setError(null);
    try {
      const techProfile = await fetchTechnicianProfileByAuthUid(uid);
      setProfile(techProfile);
      if (
        techProfile &&
        techProfile.registrationStatus === 'approved' &&
        techProfile.accountActive !== false
      ) {
        const [techOrders, techReviews, marketOrders, photoUrl] = await Promise.all([
          fetchOrdersForTechnician(uid),
          fetchReviewsForTechnician(uid),
          fetchOpenPublicOrders(),
          fetchTechnicianPhoto(techProfile.id),
        ]);
        setOrders(techOrders);
        setReviews(techReviews);
        setOpenOrders(marketOrders);
        setTechPhoto(photoUrl);

        void ensureTechUidDoc(techProfile.id).then(async () => {
          const ratingsList = await fetchCustomerRatings();
          setCustomerRatings(ratingsList);
        });

        const bidEntries = await Promise.all(
          marketOrders.slice(0, 30).map(async (po) => {
            try {
              const bids = await fetchBidsForOrder(po.referenceCode);
              const mine = bids.find((b) => b.technicianAuthUid === uid);
              return mine ? ([po.referenceCode, mine] as const) : null;
            } catch {
              return null;
            }
          })
        );
        const nextMap: Record<string, OrderBid> = {};
        for (const entry of bidEntries) {
          if (entry) nextMap[entry[0]] = entry[1];
        }
        setMyBidsMap(nextMap);
      } else {
        setOrders([]);
        setReviews([]);
        setOpenOrders([]);
        setMyBidsMap({});
        setTechPhoto(null);
        setCustomerRatings([]);
      }
    } catch {
      setError('تعذر تحميل بياناتك حالياً. حاول مرة أخرى.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authReady && user && !user.isAnonymous) {
      void loadPortalData(user.uid);
    } else if (authReady && (!user || user.isAnonymous)) {
      setProfile(null);
      setOrders([]);
      setReviews([]);
      setOpenOrders([]);
      setMyBidsMap({});
    }
  }, [authReady, user, loadPortalData]);

  // Real-time listeners so technicians see order status and assignment updates immediately
  const techUid = user && !user.isAnonymous ? user.uid : '';
  const isTechApproved =
    profile?.registrationStatus === 'approved' && profile?.accountActive !== false;

  useEffect(() => {
    if (!authReady || !techUid) return;
    const unsubProfile = subscribeTechnicianProfile(
      techUid,
      (nextProfile) => {
        if (nextProfile) setProfile(nextProfile);
      },
      () => {}
    );
    return () => {
      unsubProfile();
    };
  }, [authReady, techUid]);

  useEffect(() => {
    if (!authReady || !techUid || !isTechApproved) return;
    knownOrderIdsRef.current = null;
    knownOpenRefsRef.current = null;
    const unsubOrders = subscribeOrdersForTechnician(
      techUid,
      (nextOrders) => {
        if (knownOrderIdsRef.current !== null && notifEnabled && notifPerm === 'granted') {
          for (const ord of nextOrders) {
            if (!knownOrderIdsRef.current.has(ord.id) && ord.status === 'assigned') {
              void showTechOrderNotification({
                title: 'تم توجيه طلب جديد إليك — الماسة',
                body: `${ord.serviceTitle} في ${ord.area} (${ord.referenceCode})`,
                tag: `almasa-assigned-${ord.id}`,
                url: '/',
              });
            }
          }
        }
        knownOrderIdsRef.current = new Set(nextOrders.map((o) => o.id));
        setOrders(nextOrders);
      },
      () => {}
    );
    const unsubOpen = subscribeOpenPublicOrders(
      (nextOpen) => {
        if (knownOpenRefsRef.current !== null && notifEnabled && notifPerm === 'granted') {
          for (const po of nextOpen) {
            if (!knownOpenRefsRef.current.has(po.referenceCode)) {
              void showTechOrderNotification({
                title: 'طلب جديد متاح لتقديم عرض سعر — الماسة',
                body: `${po.serviceTitle} في ${po.area} (${po.referenceCode})`,
                tag: `almasa-open-${po.referenceCode}`,
                url: '/',
              });
            }
          }
        }
        knownOpenRefsRef.current = new Set(nextOpen.map((o) => o.referenceCode));
        setOpenOrders(nextOpen);
      },
      () => {}
    );
    return () => {
      unsubOrders();
      unsubOpen();
    };
  }, [authReady, techUid, isTechApproved, notifEnabled, notifPerm]);

  const handleEnableTechNotifications = async () => {
    setNotifMessage(null);
    const next = await requestTechNotificationPermission();
    setNotifPerm(next);
    if (next === 'granted') {
      setNotifEnabled(true);
      await showTechOrderNotification({
        title: 'تم تفعيل إشعارات الماسة بنجاح',
        body: 'سيصلك تنبيه فوري عند نزول طلب جديد أو توجيه طلب إليك.',
        tag: 'almasa-notif-test',
        url: '/',
      });
      setNotifMessage(
        isWebPushConfigured()
          ? 'تم تفعيل الإشعارات والاشتراك في إشعارات الخلفية.'
          : 'الإشعارات شغّالة الآن أثناء فتح التطبيق أو تشغيله في الخلفية. لإشعارات والتطبيق مغلق تماماً يلزم تفعيل مفتاح Web Push / FCM.'
      );
    } else if (next === 'denied') {
      setNotifMessage('تم رفض الإشعارات من المتصفح — يمكنك تفعيلها من إعدادات الموقع في Chrome.');
    } else if (next === 'unsupported') {
      setNotifMessage('المتصفح الحالي لا يدعم إشعارات النظام.');
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNeedsProviderSetup(false);
    const cleanUser = normalizeUsername(username);
    if (!isValidUsernameFormat(cleanUser)) {
      setError('أدخل اسم مستخدم إنجليزي صحيح.');
      return;
    }
    if (password.length < 6) {
      setError('أدخل كلمة المرور.');
      return;
    }
    setAuthBusy(true);
    try {
      const authEmail = await resolveAuthEmailForUsername(cleanUser);
      await signInWithEmailAndPassword(auth, authEmail, password);
      setPassword('');
    } catch (err) {
      const msg = mapAuthErrorMessage(err);
      if (msg === 'OPERATION_NOT_ALLOWED') {
        setNeedsProviderSetup(true);
      } else {
        setError(msg);
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setProfile(null);
    setOrders([]);
    setReviews([]);
    setOpenOrders([]);
    setMyBidsMap({});
    setError(null);
  };

  const handleToggleAvailability = async () => {
    if (!profile) return;
    setAvailBusy(true);
    setError(null);
    try {
      await toggleTechnicianOwnAvailability(profile.id, !profile.available);
      setProfile((prev) => (prev ? { ...prev, available: !prev.available } : prev));
    } catch {
      setError('تعذر تحديث حالة التوفر.');
    } finally {
      setAvailBusy(false);
    }
  };

  const handleOrderStatus = async (order: ServiceRequest, next: RequestStatus) => {
    setBusyOrderId(order.id);
    setError(null);
    try {
      await updateServiceRequestStatusInFirestore(order, next);
      setOrders((prev) =>
        prev.map((o) => (o.id === order.id ? { ...o, status: next } : o))
      );
    } catch {
      setError('تعذر تحديث حالة الطلب.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleAcceptAssignedOrder = async (order: ServiceRequest) => {
    setBusyOrderId(order.id);
    setError(null);
    setBidNotice(null);
    try {
      await acceptAssignedOrderByTechnician(order);
      const nextStatus: RequestStatus =
        order.status === 'completed' ? 'completed' : 'confirmed';
      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? { ...o, acceptedByTech: true, status: nextStatus }
            : o
        )
      );
      setBidNotice(
        `تم قبول الطلب ${order.referenceCode} بنجاح وإخطار العميل والإدارة.`
      );
    } catch {
      setError('تعذر تسجيل قبول الطلب حالياً. حاول مرة أخرى.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const openInvoiceModal = (order: ServiceRequest) => {
    setInvoiceOrder(order);
    setInvoiceAmount(order.jobAmount && order.jobAmount > 0 ? String(order.jobAmount) : '');
    setInvoiceNotes('');
  };

  const openCompleteJobForm = (order: ServiceRequest) => {
    setCompletingOrderId(order.id);
    setCollectedAmount(
      order.jobAmount && order.jobAmount > 0 ? String(order.jobAmount) : ''
    );
    setError(null);
    setBidNotice(null);
  };

  const handleCompleteJobSubmit = async (
    e: React.FormEvent,
    order: ServiceRequest
  ) => {
    e.preventDefault();
    const amountNum = Math.round(Number(collectedAmount) || 0);
    if (amountNum <= 0) {
      setError('أدخل المبلغ الذي تم تحصيله من العميل.');
      return;
    }
    const rate = order.commissionRate ?? profile?.commissionRate ?? 15;
    setBusyOrderId(order.id);
    setError(null);
    setBidNotice(null);
    try {
      const saved = await completeOrderByTechnician(order, amountNum, rate);
      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? {
                ...o,
                status: 'completed',
                acceptedByTech: true,
                jobAmount: saved.jobAmount,
                commissionRate: saved.commissionRate,
                companyShare: saved.companyShare,
                paymentProofStatus:
                  o.paymentProofStatus === 'submitted' ||
                  o.paymentProofStatus === 'verified'
                    ? o.paymentProofStatus
                    : 'awaiting_transfer',
              }
            : o
        )
      );
      setCompletingOrderId(null);
      setCollectedAmount('');
      setProofOrderId(order.id);
      setProofPreview(null);
      setProofNote('');
      setProofError(null);
      setBidNotice(
        `تم إنهاء العمل للطلب ${order.referenceCode}. نسبة التطبيق المستحقة: ${saved.companyShare.toLocaleString('ar-EG')} ج.م — يرجى رفع صورة تأكيد التحويل.`
      );
    } catch {
      setError('تعذر حفظ إنهاء العمل والمبلغ. حاول مرة أخرى.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleSelectProofFile = async (
    orderId: string,
    file: File | undefined
  ) => {
    if (!file) return;
    setProofOrderId(orderId);
    setProofError(null);
    if (!file.type.startsWith('image/')) {
      setProofError('يرجى اختيار ملف صورة (JPG / PNG / WebP).');
      return;
    }
    try {
      const compressed = await compressReceiptImage(file);
      setProofPreview(compressed);
    } catch {
      setProofError('تعذر ضغط الصورة أو حجمها كبير جداً. جرّب لقطة شاشة أوضح.');
    }
  };

  const handleUploadPaymentProof = async (order: ServiceRequest) => {
    if (!proofPreview || proofOrderId !== order.id) {
      setProofError('اختر صورة إيصال التحويل أولاً.');
      return;
    }
    setProofBusy(true);
    setProofError(null);
    setBidNotice(null);
    try {
      await submitTechnicianPaymentProof(order.id, proofPreview, proofNote.trim());
      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? {
                ...o,
                paymentProofData: proofPreview,
                paymentProofNote: proofNote.trim(),
                paymentProofStatus: 'submitted',
              }
            : o
        )
      );
      setProofOrderId(null);
      setProofPreview(null);
      setProofNote('');
      setBidNotice(
        `تم رفع صورة إيصال التحويل للطلب ${order.referenceCode} وبانتظار مراجعة واعتماد الإدارة.`
      );
    } catch {
      setProofError('تعذر إرسال صورة الإيصال حالياً. حاول مرة أخرى.');
    } finally {
      setProofBusy(false);
    }
  };

  const openBidEditor = (po: PublicOrder) => {
    const existing = myBidsMap[po.referenceCode];
    const rate = profile?.commissionRate ?? 15;
    setActiveBidOrderRef(po.referenceCode);
    setBidPrice(
      existing
        ? String(Math.round(extractBaseAndMarkup(existing.proposedPrice, rate).baseAmount * 100) / 100)
        : ''
    );
    setBidMessage(existing ? existing.message : '');
    setBidNotice(null);
    setError(null);
  };

  const handleSubmitBid = async (e: React.FormEvent, po: PublicOrder) => {
    e.preventDefault();
    if (!profile) return;
    const priceNum = Number(bidPrice) || 0;
    if (priceNum <= 0) {
      setError('أدخل سعراً مقترحاً صحيحاً.');
      return;
    }
    const rate = profile.commissionRate ?? 15;
    const customerFinalPrice = calculateCustomerPriceWithMarkup(priceNum, rate);
    setBidBusy(true);
    setError(null);
    setBidNotice(null);
    try {
      const existing = myBidsMap[po.referenceCode] ?? null;
      const saved = await submitTechnicianBid({
        publicOrder: po,
        technician: profile,
        proposedPrice: customerFinalPrice,
        message: bidMessage.trim() || 'جاهز للتنفيذ بأعلى جودة والتزام بالموعد.',
        existingBid: existing,
      });
      setMyBidsMap((prev) => ({ ...prev, [po.referenceCode]: saved }));
      if (!existing) {
        setOpenOrders((prev) =>
          prev.map((o) =>
            o.referenceCode === po.referenceCode
              ? { ...o, bidsCount: (o.bidsCount ?? 0) + 1 }
              : o
          )
        );
      }
      setActiveBidOrderRef(null);
      setBidNotice(`تم إرسال عرضك للطلب ${po.referenceCode} بنجاح.`);
    } catch {
      setError('تعذر إرسال عرض السعر حالياً. حاول مرة أخرى.');
    } finally {
      setBidBusy(false);
    }
  };

  const financeSummary = useMemo(() => {
    let totalBilled = 0;
    let totalCommission = 0;
    let totalPaid = 0;
    let completedCount = 0;

    for (const o of orders) {
      if (o.status === 'completed') completedCount += 1;
      const amt = o.jobAmount ?? 0;
      const rate = o.commissionRate ?? profile?.commissionRate ?? 15;
      const share =
        typeof o.companyShare === 'number'
          ? o.companyShare
          : extractBaseAndMarkup(amt, rate).appShare;
      totalBilled += amt;
      totalCommission += share;
      if (o.commissionPaid) totalPaid += share;
    }

    return {
      completedCount,
      totalBilled,
      totalCommission,
      totalPaid,
      remaining: Math.max(0, Math.round((totalCommission - totalPaid) * 100) / 100),
      netEarned: Math.max(0, Math.round((totalBilled - totalCommission) * 100) / 100),
    };
  }, [orders, profile]);

  const avgRating = useMemo(() => {
    if (reviews.length === 0) return 0;
    const sum = reviews.reduce((acc, r) => acc + r.score, 0);
    return Math.round((sum / reviews.length) * 10) / 10;
  }, [reviews]);

  const customerSummaryMap = useMemo(
    () => buildCustomerSummaryByPhone(customerRatings),
    [customerRatings]
  );

  const ratedRequestIds = useMemo(
    () => new Set(customerRatings.map((r) => r.requestId)),
    [customerRatings]
  );

  const handleUploadTechPhoto = async (file: File | undefined) => {
    if (!file || !profile) return;
    if (!file.type.startsWith('image/')) {
      setError('يرجى اختيار ملف صورة (JPG / PNG / WebP).');
      return;
    }
    setPhotoBusy(true);
    setError(null);
    setBidNotice(null);
    try {
      const savedDataUrl = await uploadTechnicianPhoto(profile.id, file);
      setTechPhoto(savedDataUrl);
      setBidNotice('تم تحديث صورتك الشخصية بنجاح وستظهر للعملاء مع عروض أسعارك.');
    } catch {
      setError('تعذر رفع الصورة الشخصية حالياً. اختر صورة أصغر وحاول مرة أخرى.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const toggleCustRateTag = (tag: CustomerRatingTag) => {
    setCustRateTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag].slice(0, 4)
    );
  };

  const handleSubmitCustomerRating = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !ratingCustomerOrder) return;
    setCustRateBusy(true);
    setCustRateError(null);
    try {
      const saved = await submitCustomerRating({
        requestId: ratingCustomerOrder.id,
        technicianId: profile.id,
        phone: ratingCustomerOrder.phone,
        stars: custRateStars,
        tags: custRateTags,
      });
      setCustomerRatings((prev) => [saved, ...prev]);
      setBidNotice(`تم تسجيل تقييمك للعميل ${ratingCustomerOrder.customerName} بنجاح.`);
      setRatingCustomerOrder(null);
      setCustRateTags([]);
      setCustRateStars(5);
    } catch {
      setCustRateError('تعذر حفظ تقييم العميل. تأكد أن الطلب منتهي أو ملغي ولم يُقيَّم من قبل.');
    } finally {
      setCustRateBusy(false);
    }
  };

  const commissionRate = profile?.commissionRate ?? 15;
  const bidPriceNum = Number(bidPrice) || 0;
  const bidCustomerTotal = calculateCustomerPriceWithMarkup(bidPriceNum, commissionRate);
  const bidAppFee = Math.max(0, Math.round((bidCustomerTotal - bidPriceNum) * 100) / 100);
  const bidNetEarned = bidPriceNum;

  return (
    <main className="flex-1 py-8 sm:py-10 px-4 sm:px-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-[#0B2545]">
              بوابة الفنيين — الماسة
            </h1>
            <p className="text-xs sm:text-sm text-[#4F637D] mt-0.5">
              استعرض الطلبات المتاحة، قدّم عرض سعرك وتفاوض، وتابع طلباتك وتقييماتك.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {user && (
              <>
                <button
                  type="button"
                  onClick={() => setShowChangePassword(true)}
                  className="h-10 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#0A58CA] border border-[#0A58CA]/25 bg-white hover:bg-[#0A58CA]/8 rounded-lg cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>تغيير كلمة المرور</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="h-10 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#4F637D] hover:text-[#0B2545] border border-[#D7E2EE] bg-white rounded-lg cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>خروج</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onRegisterNew}
              className="h-10 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0A58CA] border border-[#0A58CA]/25 bg-[#0A58CA]/8 hover:bg-[#0A58CA]/12 rounded-lg cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>تسجيل فني جديد</span>
            </button>
          </div>
        </div>

        <div className="bg-white border border-[#D7E2EE] rounded-2xl p-5 sm:p-8 shadow-xs">
          {!authReady ? (
            <div className="flex items-center justify-center py-14 text-sm text-[#4F637D] gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-[#0A58CA]" />
              <span>جاري التحميل...</span>
            </div>
          ) : !user || user.isAnonymous ? (
            <div className="max-w-md mx-auto py-6 space-y-5">
              <div className="text-center space-y-1.5">
                <h2 className="text-xl font-bold text-[#0B2545]">
                  تسجيل دخول الفني
                </h2>
                <p className="text-xs sm:text-sm text-[#4F637D]">
                  استخدم اسم المستخدم وكلمة المرور الخاصة بك.
                </p>
              </div>

              {needsProviderSetup && <EmailPasswordSetupBanner />}

              <form onSubmit={(e) => void handleLogin(e)} className="space-y-4">
                <div>
                  <label
                    htmlFor="tech-login-username"
                    className="block text-xs font-medium text-[#4F637D] mb-1.5"
                  >
                    اسم المستخدم
                  </label>
                  <input
                    id="tech-login-username"
                    type="text"
                    dir="ltr"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="مثال: ali_tech"
                    className="w-full h-11 px-3.5 bg-[#F6F9FD] border border-[#D7E2EE] rounded-lg text-sm text-[#0B2545] text-right focus:bg-white focus:border-[#0A58CA]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="tech-login-password"
                    className="block text-xs font-medium text-[#4F637D] mb-1.5"
                  >
                    كلمة المرور
                  </label>
                  <div className="relative">
                    <input
                      id="tech-login-password"
                      type={showPassword ? 'text' : 'password'}
                      dir="ltr"
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full h-11 pr-3.5 pl-10 bg-[#F6F9FD] border border-[#D7E2EE] rounded-lg text-sm text-[#0B2545] text-right focus:bg-white focus:border-[#0A58CA]"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                      onClick={() => setShowPassword((p) => !p)}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-[#4F637D] hover:text-[#0B2545] cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {error && (
                  <p className="text-xs text-[#B91C1C]" role="alert">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full h-11 inline-flex items-center justify-center gap-2 text-sm font-bold text-white bg-[#0A58CA] hover:bg-[#084298] rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {authBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>دخول لبوابة الفني</span>
                </button>
              </form>

              <p className="text-center text-xs text-[#4F637D]">
                لسه جديد معانا؟{' '}
                <button
                  type="button"
                  onClick={onRegisterNew}
                  className="font-semibold text-[#0A58CA] hover:underline cursor-pointer"
                >
                  سجّل حساب فني جديد واقرأ العقد
                </button>
              </p>
            </div>
          ) : loading && !profile ? (
            <div className="flex items-center justify-center py-14 text-sm text-[#4F637D] gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-[#0A58CA]" />
              <span>جاري جلب بيانات حسابك...</span>
            </div>
          ) : !profile ? (
            <div className="text-center py-10 space-y-4">
              <p className="font-bold text-[#0B2545]">
                هذا الحساب غير مرتبط بملف فني
              </p>
              <p className="text-xs sm:text-sm text-[#4F637D]">
                تواصل مع إدارة الماسة ({WHATSAPP_DISPLAY}) أو سجّل كفني جديد.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <a
                  href={buildWhatsAppDirectUrl('السلام عليكم، لدي مشكلة في الدخول لحساب الفني.')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#15803D] rounded-lg"
                >
                  مراسلة الإدارة
                </a>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="px-4 py-2 text-xs font-medium text-[#0B2545] border border-[#D7E2EE] rounded-lg cursor-pointer"
                >
                  تسجيل خروج
                </button>
              </div>
            </div>
          ) : profile.accountActive === false ||
            profile.registrationStatus !== 'approved' ? (
            <div className="text-center py-10 space-y-4">
              <div className="text-xs font-semibold text-[#B45309]">
                {profile.accountActive === false
                  ? 'الحساب موقوف مؤقتاً من الإدارة'
                  : REGISTRATION_STATUS_LABELS[profile.registrationStatus]}
              </div>
              <h2 className="text-xl font-bold text-[#0B2545]">
                مرحباً أ/ {profile.name}
              </h2>
              <p className="text-sm text-[#4F637D] max-w-md mx-auto leading-relaxed">
                {profile.registrationStatus === 'pending_review'
                  ? 'طلب انضمامك قيد المراجعة من الإدارة. فور الاعتماد ستظهر لك هنا الطلبات المتاحة لتقديم عروض أسعارك.'
                  : profile.registrationStatus === 'rejected'
                    ? 'لم يتم اعتماد الطلب في الوقت الحالي. يمكنك التواصل مع الإدارة للاستفسار.'
                    : 'تم إيقاف دخول الحساب مؤقتاً. تواصل مع إدارة الشركة للاستفسار.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowContract(true)}
                  className="h-10 px-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0A58CA] border border-[#0A58CA]/25 bg-[#0A58CA]/8 rounded-lg cursor-pointer"
                >
                  <FileText className="w-4 h-4" />
                  <span>عرض عقد الشراكة</span>
                </button>
                <a
                  href={buildWhatsAppDirectUrl(
                    `السلام عليكم إدارة الماسة، أنا الفني ${profile.name} وأستفسر عن حالة حسابي.`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-10 px-4 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-[#15803D] rounded-lg"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>واتساب الإدارة</span>
                </a>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Profile header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#D7E2EE]">
                <div className="flex items-center gap-3.5">
                  <label className="relative group cursor-pointer shrink-0" title="تغيير الصورة الشخصية">
                    {techPhoto ? (
                      <img
                        src={techPhoto}
                        alt={profile.name}
                        className="w-16 h-16 rounded-2xl object-cover border-2 border-[#BFDBFE]"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-2xl bg-[#EFF6FF] border-2 border-dashed border-[#BFDBFE] text-[#0A58CA] flex items-center justify-center font-extrabold text-xl">
                        {profile.name.trim().slice(0, 1) || 'ف'}
                      </div>
                    )}
                    <span className="absolute -bottom-1 -left-1 w-6 h-6 rounded-lg bg-[#0A58CA] text-white flex items-center justify-center shadow">
                      {photoBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Camera className="w-3.5 h-3.5" />
                      )}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={photoBusy}
                      className="sr-only"
                      onChange={(e) => void handleUploadTechPhoto(e.target.files?.[0])}
                    />
                  </label>
                  <div>
                    <div className="text-xs text-[#4F637D]">
                      <span className="font-semibold text-[#047857]">فني معتمد</span>
                      {' · '}
                      <span>{profile.specialty}</span>
                      {profile.username && (
                        <>
                          {' · '}
                          <span dir="ltr" className="font-semibold text-[#0A58CA]">
                            @{profile.username}
                          </span>
                        </>
                      )}
                    </div>
                    <h2 className="text-xl sm:text-2xl font-extrabold text-[#0B2545] mt-1">
                      أهلاً أ/ {profile.name}
                    </h2>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={availBusy}
                    onClick={() => void handleToggleAvailability()}
                    className={`h-9 px-3 text-xs font-semibold rounded-lg border cursor-pointer ${
                      profile.available
                        ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                        : 'bg-[#F6F9FD] border-[#D7E2EE] text-[#4F637D]'
                    }`}
                  >
                    الحالة: {profile.available ? 'متاح للطلبات' : 'مشغول حالياً'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowContract(true)}
                    className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0A58CA] border border-[#0A58CA]/25 bg-[#0A58CA]/8 rounded-lg cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>العقد</span>
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => user && void loadPortalData(user.uid)}
                    aria-label="تحديث"
                    className="h-9 px-2.5 inline-flex items-center justify-center border border-[#D7E2EE] rounded-lg text-[#0B2545] cursor-pointer"
                  >
                    <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                  </button>
                  {notifPerm !== 'unsupported' && (
                    <button
                      type="button"
                      onClick={() => void handleEnableTechNotifications()}
                      className={`h-9 px-3 inline-flex items-center gap-1.5 text-xs font-bold rounded-lg border cursor-pointer ${
                        notifPerm === 'granted' && notifEnabled
                          ? 'bg-[#EFF6FF] border-[#BFDBFE] text-[#0A58CA]'
                          : 'bg-[#0A58CA] border-[#0A58CA] text-white hover:bg-[#084298]'
                      }`}
                    >
                      <Bell className="w-3.5 h-3.5" />
                      <span>
                        {notifPerm === 'granted' && notifEnabled
                          ? 'تجربة الإشعار'
                          : 'تفعيل إشعارات الطلبات'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
              {notifMessage && (
                <div className="p-3 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-xs font-semibold text-[#0B2545]">
                  {notifMessage}
                </div>
              )}

              {error && (
                <p className="text-xs text-[#B91C1C] font-semibold" role="alert">
                  {error}
                </p>
              )}

              {bidNotice && (
                <div className="p-3 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs font-semibold text-[#065F46] inline-flex items-center gap-2 w-full">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{bidNotice}</span>
                </div>
              )}

              {/* Financial & rating summary */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-[#F6F9FD] border border-[#D7E2EE]">
                  <div className="text-xs text-[#4F637D]">طلبات متاحة الآن</div>
                  <div className="text-xl font-extrabold text-[#0A58CA] tabular-nums mt-0.5">
                    {openOrders.length}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F6F9FD] border border-[#D7E2EE]">
                  <div className="text-xs text-[#4F637D]">
                    نسبة الشركة ({commissionRate}%)
                  </div>
                  <div className="text-xl font-extrabold text-[#B45309] tabular-nums mt-0.5">
                    {financeSummary.remaining.toLocaleString('ar-EG')} ج.م
                  </div>
                  <div className="text-[11px] text-[#4F637D]">المتبقي للسداد</div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F6F9FD] border border-[#D7E2EE]">
                  <div className="text-xs text-[#4F637D]">صافي دخلك</div>
                  <div className="text-xl font-extrabold text-[#047857] tabular-nums mt-0.5">
                    {financeSummary.netEarned.toLocaleString('ar-EG')} ج.م
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F6F9FD] border border-[#D7E2EE]">
                  <div className="text-xs text-[#4F637D]">تقييم العملاء</div>
                  <div className="text-xl font-extrabold text-[#0B2545] tabular-nums mt-0.5 inline-flex items-center gap-1">
                    <Star className="w-4 h-4 fill-[#B45309] text-[#B45309]" />
                    <span>{reviews.length > 0 ? avgRating : '—'}</span>
                  </div>
                  <div className="text-[11px] text-[#4F637D]">({reviews.length} تقييم)</div>
                </div>
              </div>

              {/* Navigation Tabs */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-[#D7E2EE]">
                <button
                  type="button"
                  onClick={() => setActiveTab('market')}
                  className={`px-4 py-2 rounded-t-xl text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                    activeTab === 'market'
                      ? 'border-[#0A58CA] text-[#0A58CA] bg-[#0A58CA]/5'
                      : 'border-transparent text-[#4F637D] hover:text-[#0B2545]'
                  }`}
                >
                  <Gavel className="w-4 h-4" />
                  سوق الطلبات المتاحة ({openOrders.length})
                </button>
                {(() => {
                  const newAssignedCount = orders.filter(
                    (o) => o.status === 'assigned' && !o.acceptedByTech
                  ).length;
                  return (
                    <button
                      type="button"
                      onClick={() => setActiveTab('assigned')}
                      className={`px-4 py-2 rounded-t-xl text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                        activeTab === 'assigned'
                          ? 'border-[#0A58CA] text-[#0A58CA] bg-[#0A58CA]/5'
                          : 'border-transparent text-[#4F637D] hover:text-[#0B2545]'
                      }`}
                    >
                      <Briefcase className="w-4 h-4" />
                      <span>طلباتي الموجهة ({orders.length})</span>
                      {newAssignedCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-md bg-[#B45309] text-white text-[10px] font-extrabold tabular-nums">
                          {newAssignedCount} جديد
                        </span>
                      )}
                    </button>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => setActiveTab('reviews')}
                  className={`px-4 py-2 rounded-t-xl text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                    activeTab === 'reviews'
                      ? 'border-[#0A58CA] text-[#0A58CA] bg-[#0A58CA]/5'
                      : 'border-transparent text-[#4F637D] hover:text-[#0B2545]'
                  }`}
                >
                  <Star className="w-4 h-4" />
                  تقييماتي ({reviews.length})
                </button>
              </div>

              {/* TAB 1: OPEN ORDER MARKET & BIDDING */}
              {activeTab === 'market' && (
                <div className="space-y-3">
                  <p className="text-xs text-[#4F637D]">
                    تُعرض الطلبات الجديدة بدون بيانات العميل الشخصية حفاظاً على الخصوصية. أدخل
                    صافي سعرك المطلوب وستُضاف نسبة التطبيق ({commissionRate}%) فوق السعر للعميل دون خصم من دخلك.
                  </p>
                  {openOrders.length === 0 ? (
                    <div className="text-center py-10 text-sm text-[#4F637D] border border-dashed border-[#D7E2EE] rounded-xl">
                      لا توجد طلبات جديدة متاحة للمزايدة حالياً.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {openOrders.map((po) => {
                        const myBid = myBidsMap[po.referenceCode];
                        const isEditing = activeBidOrderRef === po.referenceCode;
                        return (
                          <article
                            key={po.referenceCode}
                            className="border border-[#D7E2EE] rounded-xl p-4 bg-[#F6F9FD]/60 space-y-3"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2 text-xs text-[#4F637D]">
                                  <span dir="ltr" className="font-bold text-[#0A58CA] tabular-nums">
                                    {po.referenceCode}
                                  </span>
                                  <span>·</span>
                                  <span className="tabular-nums">{po.preferredDate}</span>
                                  <span>·</span>
                                  <span>{po.preferredSlot}</span>
                                  {po.bidsCount > 0 && (
                                    <>
                                      <span>·</span>
                                      <span className="font-bold text-[#B45309] tabular-nums">
                                        {po.bidsCount} عروض مقدّمة
                                      </span>
                                    </>
                                  )}
                                </div>
                                <h3 className="text-base font-extrabold text-[#0B2545]">
                                  {po.serviceTitle}
                                </h3>
                                <p className="text-xs sm:text-sm text-[#4F637D]">
                                  المنطقة: <strong className="text-[#0B2545]">{po.area}</strong>
                                </p>
                                {po.estimateSummary && (
                                  <p className="text-xs text-[#0A58CA]">
                                    تقدير الحاسبة: {po.estimateSummary}
                                  </p>
                                )}
                                {po.notes && (
                                  <p className="text-xs text-[#4F637D]">التفاصيل: {po.notes}</p>
                                )}
                                {myBid && !isEditing && (() => {
                                  const { baseAmount: myNet, appShare: addedFee } =
                                    extractBaseAndMarkup(myBid.proposedPrice, commissionRate);
                                  return (
                                    <div className="mt-2 inline-flex flex-wrap items-center gap-2 text-xs font-bold text-[#047857] bg-[#ECFDF5] border border-[#A7F3D0] rounded-lg px-3 py-1.5 tabular-nums">
                                      <span>
                                        صافي سعرك (لك كاملاً): {myNet.toLocaleString('ar-EG')} ج.م
                                      </span>
                                      <span className="font-normal text-[#065F46]">
                                        (المعروض للعميل شامل +{commissionRate}%: {myBid.proposedPrice.toLocaleString('ar-EG')} ج.م · إضافة التطبيق: {addedFee.toLocaleString('ar-EG')} ج.م)
                                      </span>
                                    </div>
                                  );
                                })()}
                              </div>

                              <button
                                type="button"
                                onClick={() =>
                                  isEditing ? setActiveBidOrderRef(null) : openBidEditor(po)
                                }
                                className={`h-9 px-4 text-xs font-bold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                                  myBid
                                    ? 'bg-white border border-[#0A58CA] text-[#0A58CA]'
                                    : 'bg-[#0A58CA] hover:bg-[#084298] text-white'
                                }`}
                              >
                                {isEditing
                                  ? 'إلغاء'
                                  : myBid
                                    ? 'تعديل العرض / التفاوض'
                                    : 'قبول وتقديم عرض سعر'}
                              </button>
                            </div>

                            {isEditing && (
                              <form
                                onSubmit={(e) => void handleSubmitBid(e, po)}
                                className="pt-3 border-t border-[#D7E2EE] space-y-3"
                              >
                                <div className="grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-3">
                                  <input
                                    type="number"
                                    required
                                    min={1}
                                    value={bidPrice}
                                    onChange={(e) => setBidPrice(e.target.value)}
                                    placeholder="صافي سعرك المطلوب (ج.م)"
                                    className="h-10 px-3 bg-white border border-[#D7E2EE] rounded-lg text-sm tabular-nums"
                                  />
                                  <input
                                    type="text"
                                    value={bidMessage}
                                    onChange={(e) => setBidMessage(e.target.value)}
                                    placeholder="رسالة تفاوض للعميل (مثال: شامل المعاينة والمصنعية)"
                                    className="h-10 px-3 bg-white border border-[#D7E2EE] rounded-lg text-sm"
                                  />
                                </div>

                                {bidPriceNum > 0 && (
                                  <div className="text-xs bg-white border border-[#D7E2EE] rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 tabular-nums">
                                    <span className="text-[#047857] font-bold">
                                      صافي دخلك (لك كاملاً): {bidNetEarned.toLocaleString('ar-EG')} ج.م
                                    </span>
                                    <span className="text-[#B45309] font-semibold">
                                      إضافة التطبيق ({commissionRate}%): +{bidAppFee.toLocaleString('ar-EG')} ج.م
                                    </span>
                                    <span className="text-[#0B2545] font-bold">
                                      السعر المعروض للعميل: {bidCustomerTotal.toLocaleString('ar-EG')} ج.م
                                    </span>
                                  </div>
                                )}

                                <div className="flex justify-end">
                                  <button
                                    type="submit"
                                    disabled={bidBusy}
                                    className="h-9 px-5 inline-flex items-center gap-2 text-xs font-bold text-white bg-[#0A58CA] hover:bg-[#084298] rounded-lg cursor-pointer disabled:opacity-60"
                                  >
                                    {bidBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                    <span>{myBid ? 'تحديث عرض السعر' : 'إرسال عرض السعر'}</span>
                                  </button>
                                </div>
                              </form>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: ASSIGNED ORDERS */}
              {activeTab === 'assigned' && (
                <div className="space-y-3">
                  {orders.length === 0 ? (
                    <div className="text-center py-8 text-sm text-[#4F637D] border border-dashed border-[#D7E2EE] rounded-xl">
                      لا توجد طلبات موجهة لك حالياً. قدّم عروضاً في تبويب «سوق الطلبات المتاحة».
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {orders.map((order) => {
                        const isBusy = busyOrderId === order.id;
                        const amt = order.jobAmount ?? 0;
                        const rate = order.commissionRate ?? commissionRate;
                        const share =
                          typeof order.companyShare === 'number'
                            ? order.companyShare
                            : extractBaseAndMarkup(amt, rate).appShare;
                        const netForTech = Math.max(0, Math.round((amt - share) * 100) / 100);
                        const isCompleting = completingOrderId === order.id;
                        const collectedNum = Number(collectedAmount) || 0;
                        const { baseAmount: collectedNet, appShare: collectedShare } =
                          extractBaseAndMarkup(collectedNum, rate);
                        const proofStatus =
                          order.paymentProofStatus && order.paymentProofStatus !== 'none'
                            ? order.paymentProofStatus
                            : order.commissionPaid
                              ? 'verified'
                              : 'awaiting_transfer';
                        const isUploadingThisOrder = proofOrderId === order.id;
                        const canUploadProof =
                          order.status === 'completed' &&
                          share > 0 &&
                          !order.commissionPaid &&
                          proofStatus !== 'verified';

                        return (
                          <article
                            key={order.id}
                            className="border border-[#D7E2EE] rounded-2xl p-4 sm:p-5 bg-[#F6F9FD]/50 space-y-3.5"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                              <div className="space-y-1.5">
                                <div className="flex flex-wrap items-center gap-2 text-xs text-[#4F637D]">
                                  <span dir="ltr" className="font-bold text-[#0A58CA] tabular-nums">
                                    {order.referenceCode}
                                  </span>
                                  <span>·</span>
                                  <span className="font-semibold text-[#0B2545]">
                                    {STATUS_LABELS[order.status]}
                                  </span>
                                  <span>·</span>
                                  <span className="tabular-nums">{order.preferredDate}</span>
                                </div>
                                <h4 className="text-base font-extrabold text-[#0B2545] flex flex-wrap items-center gap-2">
                                  <span>{order.customerName} — {order.serviceTitle}</span>
                                  {(() => {
                                    const sum = customerSummaryMap[normalizePhoneKey(order.phone)];
                                    if (!sum) return null;
                                    return (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-[11px] font-bold text-[#92400E] tabular-nums">
                                        <Star className="w-3 h-3 fill-[#B45309] text-[#B45309]" />
                                        تقييم العميل: {sum.avgStars} ({sum.count})
                                      </span>
                                    );
                                  })()}
                                </h4>
                                <p className="text-xs sm:text-sm text-[#4F637D]">
                                  {order.area} · {order.address} · {order.preferredSlot}
                                </p>
                                {order.notes && (
                                  <p className="text-xs text-[#4F637D]">ملاحظات: {order.notes}</p>
                                )}

                                {!order.acceptedByTech && order.status === 'assigned' && (
                                  <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-2.5 py-1">
                                    <span>طلب موجّه لك / عميل قبل عرضك — تواصل معه واضغط «قبول الطلب»</span>
                                  </div>
                                )}

                                {order.acceptedByTech && (
                                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#047857] bg-[#ECFDF5] border border-[#A7F3D0] rounded-lg px-2.5 py-1">
                                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                    <span>تم قبول الطلب وإخطار العميل والإدارة</span>
                                  </div>
                                )}

                                {amt > 0 && (
                                  <div className="pt-1 text-xs text-[#0B2545] flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                                    <span className="inline-flex items-center gap-1 font-semibold">
                                      <Wallet className="w-3.5 h-3.5 text-[#0A58CA]" />
                                      المُحصَّل: {amt.toLocaleString('ar-EG')} ج.م
                                    </span>
                                    <span className="text-[#B45309] font-bold">
                                      نسبة التطبيق ({rate}%): {share.toLocaleString('ar-EG')} ج.م
                                    </span>
                                    <span className="text-[#047857] font-semibold">
                                      صافي دخلك: {netForTech.toLocaleString('ar-EG')} ج.م
                                    </span>
                                  </div>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                {order.status !== 'cancelled' && (
                                  <button
                                    type="button"
                                    onClick={() => openInvoiceModal(order)}
                                    className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-bold text-[#0B2545] bg-white border border-[#D7E2EE] hover:border-[#0A58CA] rounded-lg whitespace-nowrap cursor-pointer"
                                  >
                                    <Receipt className="w-3.5 h-3.5 text-[#0A58CA]" />
                                    <span>فاتورة العميل / واتساب</span>
                                  </button>
                                )}

                                <a
                                  href={buildPlainWhatsAppUrl(
                                    order.phone,
                                    `مرحباً أ/ ${order.customerName}، معك ${profile.name} فني شركة الماسة للخدمات الفنية بخصوص طلبكم رقم ${order.referenceCode} (${order.serviceTitle}).`
                                  )}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-[#15803D] rounded-lg whitespace-nowrap"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                  <span>واتساب العميل</span>
                                </a>

                                <a
                                  href={`tel:${order.phone}`}
                                  className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#0B2545] bg-white border border-[#D7E2EE] rounded-lg whitespace-nowrap"
                                >
                                  <Phone className="w-3.5 h-3.5" />
                                  <span>اتصال</span>
                                </a>
                              </div>
                            </div>

                            {/* Action strip: Accept order & Complete job */}
                            {order.status !== 'cancelled' && (
                              <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-[#D7E2EE]">
                                {!order.acceptedByTech && order.status !== 'completed' && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleAcceptAssignedOrder(order)}
                                    className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-bold text-white bg-[#0A58CA] hover:bg-[#084298] rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-60"
                                  >
                                    {isBusy ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                    )}
                                    <span>قبول الطلب وتأكيد الاستلام</span>
                                  </button>
                                )}

                                {order.status !== 'completed' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      isCompleting
                                        ? setCompletingOrderId(null)
                                        : openCompleteJobForm(order)
                                    }
                                    className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-bold text-[#B45309] bg-[#FEF3C7] hover:bg-[#FDE68A] border border-[#FCD34D] rounded-lg whitespace-nowrap cursor-pointer"
                                  >
                                    <Wallet className="w-3.5 h-3.5" />
                                    <span>
                                      {isCompleting
                                        ? 'إلغاء'
                                        : 'تم انتهاء العمل وتسجيل المبلغ'}
                                    </span>
                                  </button>
                                )}

                                {order.status !== 'completed' && (
                                  <select
                                    aria-label={`تحديث حالة ${order.referenceCode}`}
                                    value={order.status}
                                    disabled={isBusy}
                                    onChange={(e) =>
                                      void handleOrderStatus(
                                        order,
                                        e.target.value as RequestStatus
                                      )
                                    }
                                    className="h-9 px-2.5 bg-white border border-[#D7E2EE] rounded-lg text-xs font-medium cursor-pointer disabled:opacity-50"
                                  >
                                    <option value="assigned">تم الاستلام</option>
                                    <option value="confirmed">تم تأكيد الموعد</option>
                                  </select>
                                )}

                                {order.status === 'completed' && (
                                  <>
                                    <a
                                      href={buildCustomerRatingWhatsAppUrl({
                                        phone: order.phone,
                                        customerName: order.customerName,
                                        referenceCode: order.referenceCode,
                                        serviceTitle: order.serviceTitle,
                                        technicianName: profile.name,
                                      })}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-bold text-[#92400E] bg-[#FFFBEB] hover:bg-[#FEF3C7] border border-[#FDE68A] rounded-lg whitespace-nowrap"
                                    >
                                      <Star className="w-3.5 h-3.5 fill-[#B45309] text-[#B45309]" />
                                      <span>طلب تقييم واتساب</span>
                                    </a>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setWarrantyOrder({
                                          customerName: order.customerName,
                                          customerPhone: order.phone,
                                          referenceCode: order.referenceCode,
                                          serviceTitle: order.serviceTitle,
                                          technicianName: profile.name,
                                          date: order.preferredDate,
                                        })
                                      }
                                      className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-bold text-[#0A58CA] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] rounded-lg whitespace-nowrap cursor-pointer"
                                    >
                                      <ShieldCheck className="w-3.5 h-3.5" />
                                      <span>شهادة ضمان</span>
                                    </button>
                                  </>
                                )}
                              </div>
                            )}

                            {(order.status === 'completed' || order.status === 'cancelled') && (
                              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#D7E2EE]">
                                {ratedRequestIds.has(order.id) ? (
                                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#047857]">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>تم تقييم هذا العميل</span>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRatingCustomerOrder(order);
                                      setCustRateStars(5);
                                      setCustRateTags([]);
                                      setCustRateError(null);
                                    }}
                                    className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-bold text-[#0B2545] bg-white hover:bg-[#F6F9FD] border border-[#D7E2EE] rounded-lg cursor-pointer"
                                  >
                                    <Star className="w-3.5 h-3.5 text-[#B45309]" />
                                    <span>تقييم العميل</span>
                                  </button>
                                )}
                              </div>
                            )}

                            {/* Complete job + collected amount form */}
                            {isCompleting && order.status !== 'completed' && (
                              <form
                                onSubmit={(e) => void handleCompleteJobSubmit(e, order)}
                                className="p-4 rounded-xl bg-white border border-[#FCD34D] space-y-3"
                              >
                                <div className="space-y-0.5">
                                  <h5 className="text-sm font-extrabold text-[#0B2545]">
                                    إنهاء العمل وتسجيل المبلغ المُحصَّل من العميل
                                  </h5>
                                  <p className="text-xs text-[#4F637D]">
                                    اكتب إجمالي المبلغ المُحصَّل من العميل (شامل إضافة التطبيق {rate}%) — صافي أجرك يصلك كاملاً دون أي خصم.
                                  </p>
                                </div>
                                <div className="flex flex-col sm:flex-row gap-2.5">
                                  <input
                                    type="number"
                                    required
                                    min={1}
                                    value={collectedAmount}
                                    onChange={(e) => setCollectedAmount(e.target.value)}
                                    placeholder="المبلغ المُحصَّل من العميل (ج.م)"
                                    className="flex-1 h-10 px-3 bg-[#F6F9FD] border border-[#D7E2EE] rounded-lg text-sm tabular-nums"
                                  />
                                  <button
                                    type="submit"
                                    disabled={isBusy}
                                    className="h-10 px-5 inline-flex items-center justify-center gap-1.5 text-xs font-bold text-white bg-[#0A58CA] hover:bg-[#084298] rounded-lg cursor-pointer disabled:opacity-60 whitespace-nowrap"
                                  >
                                    {isBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                    <span>تأكيد انتهاء العمل وحساب النسبة</span>
                                  </button>
                                </div>
                                {collectedNum > 0 && (
                                  <div className="grid grid-cols-3 gap-2 pt-1 text-center text-xs tabular-nums">
                                    <div className="p-2 rounded-lg bg-[#F6F9FD] border border-[#D7E2EE]">
                                      <div className="text-[#4F637D]">المُحصَّل</div>
                                      <div className="font-extrabold text-[#0B2545] mt-0.5">
                                        {collectedNum.toLocaleString('ar-EG')} ج.م
                                      </div>
                                    </div>
                                    <div className="p-2 rounded-lg bg-[#FFFBEB] border border-[#FDE68A]">
                                      <div className="text-[#92400E]">نسبة التطبيق ({rate}%)</div>
                                      <div className="font-extrabold text-[#B45309] mt-0.5">
                                        {collectedShare.toLocaleString('ar-EG')} ج.م
                                      </div>
                                    </div>
                                    <div className="p-2 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0]">
                                      <div className="text-[#065F46]">صافي دخلك</div>
                                      <div className="font-extrabold text-[#047857] mt-0.5">
                                        {collectedNet.toLocaleString('ar-EG')} ج.م
                                      </div>
                                    </div>
                                  </div>
                                )}
                              </form>
                            )}

                            {/* Transfer receipt proof upload & status */}
                            {order.status === 'completed' && share > 0 && (
                              <div className="p-3.5 rounded-xl bg-white border border-[#D7E2EE] space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                  <div className="font-extrabold text-[#0B2545]">
                                    تحويل نسبة التطبيق ({rate}%):{' '}
                                    <span className="text-[#B45309] tabular-nums">
                                      {share.toLocaleString('ar-EG')} ج.م
                                    </span>
                                  </div>
                                  <span
                                    className={`font-bold ${
                                      proofStatus === 'verified'
                                        ? 'text-[#047857]'
                                        : proofStatus === 'rejected'
                                          ? 'text-[#B91C1C]'
                                          : proofStatus === 'submitted'
                                            ? 'text-[#0369A1]'
                                            : 'text-[#B45309]'
                                    }`}
                                  >
                                    {PAYMENT_PROOF_STATUS_LABELS[proofStatus]}
                                  </span>
                                </div>

                                {order.paymentProofData && (
                                  <div className="flex flex-wrap items-center gap-3">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setViewingProofImage(order.paymentProofData ?? null)
                                      }
                                      className="rounded-lg overflow-hidden border border-[#D7E2EE] hover:border-[#0A58CA] cursor-pointer shrink-0"
                                      aria-label="تكبير صورة إيصال التحويل"
                                    >
                                      <img
                                        src={order.paymentProofData}
                                        alt="إيصال تحويل النسبة"
                                        className="w-16 h-16 object-cover"
                                      />
                                    </button>
                                    <div className="text-xs text-[#4F637D] space-y-0.5">
                                      <div className="font-semibold text-[#0B2545]">
                                        تم إرفاق صورة الإيصال (اضغط على الصورة للتكبير)
                                      </div>
                                      {order.paymentProofNote && (
                                        <div>ملاحظة التحويل: {order.paymentProofNote}</div>
                                      )}
                                      {order.paymentNote && (
                                        <div className="text-[#0A58CA] font-medium">
                                          رد الإدارة: {order.paymentNote}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                )}

                                {canUploadProof && (
                                  <div className="space-y-2.5 pt-2 border-t border-[#D7E2EE]">
                                    <p className="text-[11px] text-[#4F637D]">
                                      حوّل المبلغ ({share.toLocaleString('ar-EG')} ج.م) عبر
                                      فودافون كاش أو انستاباي على رقم الإدارة{' '}
                                      <strong dir="ltr" className="text-[#0B2545]">
                                        {WHATSAPP_DISPLAY}
                                      </strong>{' '}
                                      ثم ارفع صورة إيصال التحويل هنا لتأكيد السداد.
                                    </p>

                                    <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
                                      <label className="h-10 px-3.5 inline-flex items-center justify-center gap-1.5 text-xs font-bold text-[#0A58CA] bg-[#0A58CA]/8 hover:bg-[#0A58CA]/12 border border-[#0A58CA]/25 rounded-lg cursor-pointer whitespace-nowrap">
                                        <ImagePlus className="w-4 h-4" />
                                        <span>
                                          {isUploadingThisOrder && proofPreview
                                            ? 'تغيير صورة الإيصال'
                                            : 'اختيار صورة الإيصال'}
                                        </span>
                                        <input
                                          type="file"
                                          accept="image/*"
                                          className="sr-only"
                                          onChange={(e) =>
                                            void handleSelectProofFile(
                                              order.id,
                                              e.target.files?.[0]
                                            )
                                          }
                                        />
                                      </label>

                                      <input
                                        type="text"
                                        maxLength={200}
                                        value={isUploadingThisOrder ? proofNote : ''}
                                        onFocus={() => {
                                          if (proofOrderId !== order.id) {
                                            setProofOrderId(order.id);
                                            setProofPreview(null);
                                          }
                                        }}
                                        onChange={(e) => {
                                          setProofOrderId(order.id);
                                          setProofNote(e.target.value);
                                        }}
                                        placeholder="رقم العملية أو طريقة التحويل (اختياري)"
                                        className="flex-1 h-10 px-3 bg-[#F6F9FD] border border-[#D7E2EE] rounded-lg text-xs"
                                      />
                                    </div>

                                    {isUploadingThisOrder && proofPreview && (
                                      <div className="flex flex-wrap items-center gap-3">
                                        <img
                                          src={proofPreview}
                                          alt="معاينة الإيصال"
                                          className="w-20 h-20 object-cover rounded-lg border border-[#D7E2EE]"
                                        />
                                        <button
                                          type="button"
                                          disabled={proofBusy}
                                          onClick={() => void handleUploadPaymentProof(order)}
                                          className="h-10 px-5 inline-flex items-center gap-1.5 text-xs font-bold text-white bg-[#0A58CA] hover:bg-[#084298] rounded-lg cursor-pointer disabled:opacity-60 whitespace-nowrap"
                                        >
                                          {proofBusy && (
                                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                          )}
                                          <span>إرسال صورة تأكيد التحويل</span>
                                        </button>
                                      </div>
                                    )}

                                    {isUploadingThisOrder && proofError && (
                                      <p className="text-xs text-[#B91C1C]" role="alert">
                                        {proofError}
                                      </p>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: TECHNICIAN REVIEWS */}
              {activeTab === 'reviews' && (
                <div className="space-y-3">
                  {reviews.length === 0 ? (
                    <div className="text-center py-8 text-sm text-[#4F637D] border border-dashed border-[#D7E2EE] rounded-xl">
                      لا توجد تقييمات لأدائك حتى الآن.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#D7E2EE] border border-[#D7E2EE] rounded-xl px-4">
                      {reviews.map((rev) => (
                        <div key={rev.id} className="py-3 space-y-1 text-xs sm:text-sm">
                          <div className="flex items-center justify-between gap-2">
                            <span dir="ltr" className="text-xs text-[#4F637D] tabular-nums">
                              {rev.referenceCode}
                            </span>
                            <span className="inline-flex items-center gap-1 font-bold text-[#B45309] tabular-nums">
                              <Star className="w-3.5 h-3.5 fill-[#B45309] text-[#B45309]" />
                              {rev.score} / 5
                            </span>
                          </div>
                          {rev.comment && <p className="text-xs text-[#4F637D]">{rev.comment}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {profile && (
        <ContractModal
          isOpen={showContract}
          party={{
            name: profile.name,
            phone: profile.phone,
            nationalId: profile.nationalId,
            specialty: profile.specialty,
            governorate: profile.governorate,
            commissionRate: profile.commissionRate,
          }}
          onClose={() => setShowContract(false)}
        />
      )}

      {/* Printable Customer Invoice Modal (ZERO mention of internal fees) */}
      {profile && invoiceOrder && (
        <div
          className="fixed inset-0 z-50 bg-[#0B2545]/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="فاتورة العميل"
        >
          <div className="bg-white border border-[#D7E2EE] rounded-2xl w-full max-w-lg shadow-xl overflow-hidden max-h-[92vh] overflow-y-auto">
            <div id="printable-invoice" className="p-5 sm:p-6 space-y-5 bg-white">
              <div className="flex items-start justify-between gap-3 border-b border-[#D7E2EE] pb-4">
                <BrandLogo size="md" showSubtitle />
                <button
                  type="button"
                  onClick={() => setInvoiceOrder(null)}
                  aria-label="إغلاق الفاتورة"
                  className="no-print print:hidden w-9 h-9 inline-flex items-center justify-center rounded-lg text-[#4F637D] hover:bg-[#F6F9FD] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex items-center justify-between text-xs text-[#4F637D]">
                <span className="font-bold text-sm text-[#0B2545]">فاتورة خدمة</span>
                <span dir="ltr" className="font-bold text-[#0A58CA] tabular-nums">
                  {invoiceOrder.referenceCode}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs sm:text-sm bg-[#F6F9FD] border border-[#D7E2EE] rounded-xl p-4">
                <div>
                  <div className="text-[11px] text-[#4F637D]">العميل</div>
                  <div className="font-bold text-[#0B2545]">{invoiceOrder.customerName}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#4F637D]">التاريخ</div>
                  <div className="font-bold text-[#0B2545] tabular-nums">
                    {new Date().toLocaleDateString('ar-EG')}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#4F637D]">الخدمة</div>
                  <div className="font-bold text-[#0B2545]">{invoiceOrder.serviceTitle}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#4F637D]">المنطقة</div>
                  <div className="font-bold text-[#0B2545]">{invoiceOrder.area}</div>
                </div>
                <div className="col-span-2">
                  <div className="text-[11px] text-[#4F637D]">الفني المنفّذ</div>
                  <div className="font-bold text-[#0B2545]">{profile.name}</div>
                </div>
              </div>

              <div className="space-y-3 no-print print:hidden">
                <div>
                  <label
                    htmlFor="invoice-amount"
                    className="block text-xs font-bold text-[#0B2545] mb-1"
                  >
                    إجمالي مبلغ الفاتورة للعميل (ج.م)
                  </label>
                  <input
                    id="invoice-amount"
                    type="number"
                    min={0}
                    value={invoiceAmount}
                    onChange={(e) => setInvoiceAmount(e.target.value)}
                    placeholder="أدخل إجمالي الفاتورة"
                    className="w-full h-11 px-3.5 bg-[#F6F9FD] border border-[#D7E2EE] rounded-xl text-base font-bold text-[#0B2545] tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="invoice-notes"
                    className="block text-xs font-bold text-[#0B2545] mb-1"
                  >
                    تفاصيل الأعمال / قطع الغيار (اختياري)
                  </label>
                  <textarea
                    id="invoice-notes"
                    rows={2}
                    maxLength={250}
                    value={invoiceNotes}
                    onChange={(e) => setInvoiceNotes(e.target.value)}
                    placeholder="مثال: صيانة وإصلاح شامل مع اختبار التشغيل"
                    className="w-full p-3 bg-[#F6F9FD] border border-[#D7E2EE] rounded-xl text-xs sm:text-sm text-[#0B2545]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between p-4 rounded-xl bg-[#0B2545] text-white">
                <span className="text-sm font-semibold">الإجمالي المطلوب</span>
                <span className="text-xl font-extrabold tabular-nums">
                  {(Number(invoiceAmount) || 0).toLocaleString('ar-EG')} ج.م
                </span>
              </div>

              {invoiceNotes.trim() && (
                <p className="text-xs text-[#4F637D]">
                  تفاصيل: {invoiceNotes.trim()}
                </p>
              )}

              <p className="text-[11px] text-center text-[#4F637D]">
                شكراً لاختياركم الماسة للخدمات الفنية · يمكنكم تقييم الخدمة من صفحة متابعة الطلب.
              </p>

              <div className="flex flex-wrap items-center justify-end gap-2 no-print print:hidden pt-1">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="h-10 px-4 inline-flex items-center gap-1.5 text-xs font-bold text-[#0B2545] border border-[#D7E2EE] hover:bg-[#F6F9FD] rounded-xl cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-4 h-4" />
                  <span>طباعة الفاتورة</span>
                </button>
                <a
                  href={buildTechnicianInvoiceWhatsAppUrl(
                    invoiceOrder,
                    profile.name,
                    Math.max(0, Number(invoiceAmount) || 0),
                    invoiceNotes
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-10 px-5 inline-flex items-center gap-1.5 text-xs font-bold text-white bg-[#15803D] hover:bg-[#166534] rounded-xl whitespace-nowrap"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>إرسال الفاتورة واتساب</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full-size receipt image viewer */}
      {viewingProofImage && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="عرض صورة الإيصال"
          onClick={() => setViewingProofImage(null)}
        >
          <div
            className="relative max-w-2xl w-full bg-white rounded-2xl p-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setViewingProofImage(null)}
              aria-label="إغلاق الصورة"
              className="absolute left-4 top-4 w-9 h-9 rounded-full bg-white/90 text-[#0B2545] inline-flex items-center justify-center shadow cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={viewingProofImage}
              alt="إيصال تحويل النسبة بالحجم الكامل"
              className="w-full max-h-[82vh] object-contain rounded-xl"
            />
          </div>
        </div>
      )}
      <ChangePasswordModal
        isOpen={showChangePassword}
        onClose={() => setShowChangePassword(false)}
      />
      <PricesAndWarrantyModal
        isOpen={warrantyOrder !== null}
        initialTab="certificate"
        initialWarranty={warrantyOrder}
        onClose={() => setWarrantyOrder(null)}
      />

      {ratingCustomerOrder && (
        <div
          className="fixed inset-0 z-50 bg-[#0B2545]/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="تقييم العميل"
          onClick={() => setRatingCustomerOrder(null)}
        >
          <form
            onSubmit={(e) => void handleSubmitCustomerRating(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-[#D7E2EE] rounded-2xl p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-[#0B2545]">
                  تقييم العميل: {ratingCustomerOrder.customerName}
                </h3>
                <p className="text-xs text-[#4F637D] mt-0.5">
                  يظهر هذا التقييم للفنيين المعتمدين والإدارة فقط.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRatingCustomerOrder(null)}
                aria-label="إغلاق"
                className="w-8 h-8 rounded-lg text-[#4F637D] hover:bg-[#F6F9FD] inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setCustRateStars(value)}
                  className="p-1.5 rounded-lg hover:bg-[#FEF3C7] cursor-pointer"
                  aria-label={`${value} من 5`}
                >
                  <Star
                    className={`w-7 h-7 ${
                      value <= custRateStars
                        ? 'fill-[#B45309] text-[#B45309]'
                        : 'text-[#CBD5E1]'
                    }`}
                  />
                </button>
              ))}
              <span className="text-sm font-bold text-[#0B2545] tabular-nums mr-2">
                {custRateStars} / 5
              </span>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold text-[#0B2545]">اختر الصفات المناسبة (اختياري):</div>
              <div className="flex flex-wrap gap-2">
                {CUSTOMER_RATING_TAGS.map((tag) => {
                  const active = custRateTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleCustRateTag(tag)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#0A58CA] border-[#0A58CA] text-white'
                          : 'bg-[#F6F9FD] border-[#D7E2EE] text-[#0B2545] hover:border-[#0A58CA]'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            {custRateError && (
              <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
                {custRateError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRatingCustomerOrder(null)}
                className="h-9 px-4 rounded-lg border border-[#D7E2EE] text-xs font-semibold text-[#475B75] cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={custRateBusy}
                className="h-9 px-5 rounded-lg bg-[#0A58CA] hover:bg-[#084298] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {custRateBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>حفظ التقييم</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
