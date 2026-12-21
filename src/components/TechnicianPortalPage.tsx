import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  Eye,
  EyeOff,
  FileText,
  Loader2,
  LogOut,
  MessageCircle,
  Phone,
  RefreshCw,
  Star,
  UserPlus,
  Wallet,
} from 'lucide-react';
import {
  auth,
  isValidUsernameFormat,
  mapAuthErrorMessage,
  normalizeUsername,
  usernameToAuthEmail,
} from '../firebase';
import {
  REGISTRATION_STATUS_LABELS,
  RequestStatus,
  ServiceRequest,
  STATUS_LABELS,
  Technician,
  TechnicianReview,
  WHATSAPP_DISPLAY,
} from '../data/services';
import {
  buildPlainWhatsAppUrl,
  buildWhatsAppDirectUrl,
  fetchOrdersForTechnician,
  fetchReviewsForTechnician,
  fetchTechnicianProfileByAuthUid,
  toggleTechnicianOwnAvailability,
  updateServiceRequestStatusInFirestore,
} from '../services/requestsApi';
import { ContractModal } from './ContractModal';
import { EmailPasswordSetupBanner } from './EmailPasswordSetupBanner';

interface TechnicianPortalPageProps {
  onRegisterNew: () => void;
}

export function TechnicianPortalPage({
  onRegisterNew,
}: TechnicianPortalPageProps) {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [authReady, setAuthReady] = useState(false);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [needsProviderSetup, setNeedsProviderSetup] = useState(false);

  const [profile, setProfile] = useState<Technician | null>(null);
  const [orders, setOrders] = useState<ServiceRequest[]>([]);
  const [reviews, setReviews] = useState<TechnicianReview[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [availBusy, setAvailBusy] = useState(false);
  const [showContract, setShowContract] = useState(false);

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
        const [techOrders, techReviews] = await Promise.all([
          fetchOrdersForTechnician(uid),
          fetchReviewsForTechnician(uid),
        ]);
        setOrders(techOrders);
        setReviews(techReviews);
      } else {
        setOrders([]);
        setReviews([]);
      }
    } catch {
      setError('تعذر تحميل بياناتك حالياً. حاول مرة أخرى.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authReady && user) {
      void loadPortalData(user.uid);
    } else if (authReady && !user) {
      setProfile(null);
      setOrders([]);
      setReviews([]);
    }
  }, [authReady, user, loadPortalData]);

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
      await signInWithEmailAndPassword(
        auth,
        usernameToAuthEmail(cleanUser),
        password
      );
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
          : Math.round(((amt * rate) / 100) * 100) / 100;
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

  return (
    <main className="flex-1 py-8 sm:py-12 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-extrabold text-[#0B192C]">
              بوابة الفنيين — شركة الماسة
            </h1>
            <p className="text-xs sm:text-sm text-[#526071] mt-0.5">
              تابع طلباتك الموجهة، عقدك، تقييمات العملاء، وحساب النسب المالية.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {user && (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="h-10 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#526071] hover:text-[#0B192C] border border-[#CBD5E1] bg-white rounded-lg cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>خروج</span>
              </button>
            )}
            <button
              type="button"
              onClick={onRegisterNew}
              className="h-10 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0369A1] border border-[#BAE6FD] bg-[#F0F9FF] hover:bg-[#E0F2FE] rounded-lg cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>تسجيل فني جديد</span>
            </button>
          </div>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 sm:p-8">
          {!authReady ? (
            <div className="flex items-center justify-center py-14 text-sm text-[#526071] gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-[#0369A1]" />
              <span>جاري التحميل...</span>
            </div>
          ) : !user ? (
            <div className="max-w-md mx-auto py-6 space-y-5">
              <div className="text-center space-y-1.5">
                <h2 className="font-display text-xl font-bold text-[#0B192C]">
                  تسجيل دخول الفني
                </h2>
                <p className="text-xs sm:text-sm text-[#526071]">
                  استخدم اسم المستخدم وكلمة المرور الخاصة بك.
                </p>
              </div>

              {needsProviderSetup && <EmailPasswordSetupBanner />}

              <form onSubmit={(e) => void handleLogin(e)} className="space-y-4">
                <div>
                  <label
                    htmlFor="tech-login-username"
                    className="block text-xs font-medium text-[#526071] mb-1.5"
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
                    className="w-full h-11 px-3.5 bg-[#F7F8FA] border border-[#CBD5E1] rounded-lg text-sm text-[#0B192C] text-right focus:bg-white focus:border-[#0369A1]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="tech-login-password"
                    className="block text-xs font-medium text-[#526071] mb-1.5"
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
                      className="w-full h-11 pr-3.5 pl-10 bg-[#F7F8FA] border border-[#CBD5E1] rounded-lg text-sm text-[#0B192C] text-right focus:bg-white focus:border-[#0369A1]"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                      onClick={() => setShowPassword((p) => !p)}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0B192C] cursor-pointer"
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
                  className="w-full h-11 inline-flex items-center justify-center gap-2 text-sm font-bold text-white bg-[#0369A1] hover:bg-[#075985] rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {authBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>دخول لبوابة الفني</span>
                </button>
              </form>

              <p className="text-center text-xs text-[#526071]">
                لسه جديد معانا؟{' '}
                <button
                  type="button"
                  onClick={onRegisterNew}
                  className="font-semibold text-[#0369A1] hover:underline cursor-pointer"
                >
                  سجّل حساب فني جديد واقرأ العقد
                </button>
              </p>
            </div>
          ) : loading && !profile ? (
            <div className="flex items-center justify-center py-14 text-sm text-[#526071] gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-[#0369A1]" />
              <span>جاري جلب بيانات حسابك...</span>
            </div>
          ) : !profile ? (
            <div className="text-center py-10 space-y-4">
              <p className="font-display font-bold text-[#0B192C]">
                هذا الحساب غير مرتبط بملف فني
              </p>
              <p className="text-xs sm:text-sm text-[#526071]">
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
                  className="px-4 py-2 text-xs font-medium text-[#0B192C] border border-[#CBD5E1] rounded-lg cursor-pointer"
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
              <h2 className="font-display text-xl font-bold text-[#0B192C]">
                مرحباً أ/ {profile.name}
              </h2>
              <p className="text-sm text-[#526071] max-w-md mx-auto leading-relaxed">
                {profile.registrationStatus === 'pending_review'
                  ? 'طلب انضمامك قيد المراجعة من الإدارة. فور الاعتماد ستظهر لك هنا الطلبات الموجهة وحساب النسب المالية.'
                  : profile.registrationStatus === 'rejected'
                    ? 'لم يتم اعتماد الطلب في الوقت الحالي. يمكنك التواصل مع الإدارة للاستفسار.'
                    : 'تم إيقاف دخول الحساب مؤقتاً. تواصل مع إدارة الشركة للاستفسار.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowContract(true)}
                  className="h-10 px-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0369A1] border border-[#BAE6FD] bg-[#F0F9FF] rounded-lg cursor-pointer"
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
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#E2E8F0]">
                <div>
                  <div className="text-xs text-[#526071]">
                    <span className="font-semibold text-[#047857]">فني معتمد</span>
                    {' · '}
                    <span>{profile.specialty}</span>
                    {profile.username && (
                      <>
                        {' · '}
                        <span dir="ltr" className="font-semibold text-[#0369A1]">
                          @{profile.username}
                        </span>
                      </>
                    )}
                  </div>
                  <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0B192C] mt-1">
                    أهلاً أ/ {profile.name}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={availBusy}
                    onClick={() => void handleToggleAvailability()}
                    className={`h-9 px-3 text-xs font-semibold rounded-lg border cursor-pointer ${
                      profile.available
                        ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                        : 'bg-[#F7F8FA] border-[#CBD5E1] text-[#526071]'
                    }`}
                  >
                    الحالة: {profile.available ? 'متاح للطلبات' : 'مشغول حالياً'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowContract(true)}
                    className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0369A1] border border-[#BAE6FD] bg-[#F0F9FF] rounded-lg cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>العقد</span>
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => user && void loadPortalData(user.uid)}
                    aria-label="تحديث"
                    className="h-9 px-2.5 inline-flex items-center justify-center border border-[#CBD5E1] rounded-lg text-[#0B192C] cursor-pointer"
                  >
                    <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {error && (
                <p className="text-xs text-[#B91C1C]" role="alert">
                  {error}
                </p>
              )}

              {/* Financial & rating summary */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-[#F7F8FA] border border-[#E2E8F0]">
                  <div className="text-xs text-[#526071]">طلباتي / المنفذة</div>
                  <div className="font-display text-xl font-extrabold text-[#0B192C] tabular-nums mt-0.5">
                    {orders.length} / {financeSummary.completedCount}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F7F8FA] border border-[#E2E8F0]">
                  <div className="text-xs text-[#526071]">نسبة الشركة ({profile.commissionRate}%)</div>
                  <div className="font-display text-xl font-extrabold text-[#B45309] tabular-nums mt-0.5">
                    {financeSummary.remaining.toLocaleString('ar-EG')} ج.م
                  </div>
                  <div className="text-[11px] text-[#64748B]">المتبقي للسداد</div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F7F8FA] border border-[#E2E8F0]">
                  <div className="text-xs text-[#526071]">صافي دخلك</div>
                  <div className="font-display text-xl font-extrabold text-[#047857] tabular-nums mt-0.5">
                    {financeSummary.netEarned.toLocaleString('ar-EG')} ج.م
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F7F8FA] border border-[#E2E8F0]">
                  <div className="text-xs text-[#526071]">تقييم العملاء</div>
                  <div className="font-display text-xl font-extrabold text-[#0B192C] tabular-nums mt-0.5 inline-flex items-center gap-1">
                    <Star className="w-4 h-4 fill-[#F59E0B] text-[#F59E0B]" />
                    <span>{reviews.length > 0 ? avgRating : '—'}</span>
                  </div>
                  <div className="text-[11px] text-[#64748B]">({reviews.length} تقييم)</div>
                </div>
              </div>

              {/* Assigned orders */}
              <div className="space-y-3">
                <h3 className="font-display text-base font-bold text-[#0B192C]">
                  الطلبات الموجهة لك
                </h3>
                {orders.length === 0 ? (
                  <div className="text-center py-8 text-sm text-[#526071] border border-dashed border-[#CBD5E1] rounded-xl">
                    لا توجد طلبات موجهة لك حالياً.
                  </div>
                ) : (
                  <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-xl px-4">
                    {orders.map((order) => {
                      const isBusy = busyOrderId === order.id;
                      const amt = order.jobAmount ?? 0;
                      const rate = order.commissionRate ?? profile.commissionRate;
                      const share =
                        typeof order.companyShare === 'number'
                          ? order.companyShare
                          : Math.round(((amt * rate) / 100) * 100) / 100;

                      return (
                        <article key={order.id} className="py-4 space-y-2.5">
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2 text-xs text-[#526071]">
                                <span dir="ltr" className="font-semibold text-[#0369A1] tabular-nums">
                                  {order.referenceCode}
                                </span>
                                <span>·</span>
                                <span className="font-semibold text-[#0B192C]">
                                  {STATUS_LABELS[order.status]}
                                </span>
                                <span>·</span>
                                <span className="tabular-nums">{order.preferredDate}</span>
                              </div>
                              <h4 className="font-display text-base font-bold text-[#0B192C]">
                                {order.customerName} — {order.serviceTitle}
                              </h4>
                              <p className="text-xs sm:text-sm text-[#526071]">
                                {order.area} · {order.address} · {order.preferredSlot}
                              </p>
                              {order.notes && (
                                <p className="text-xs text-[#334155]">ملاحظات: {order.notes}</p>
                              )}
                              {amt > 0 && (
                                <p className="text-xs text-[#334155] inline-flex items-center gap-1.5">
                                  <Wallet className="w-3.5 h-3.5 text-[#0369A1]" />
                                  <span>
                                    القيمة: {amt.toLocaleString('ar-EG')} ج.م · نسبة الشركة ({rate}%):{' '}
                                    {share.toLocaleString('ar-EG')} ج.م (
                                    {order.commissionPaid ? 'مسددة' : 'غير مسددة'})
                                  </span>
                                </p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              {order.status !== 'cancelled' && (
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
                                  className="h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs font-medium cursor-pointer disabled:opacity-50"
                                >
                                  <option value="assigned">تم الاستلام</option>
                                  <option value="confirmed">تم تأكيد الموعد</option>
                                  <option value="completed">تم التنفيذ</option>
                                </select>
                              )}

                              <a
                                href={buildPlainWhatsAppUrl(
                                  order.phone,
                                  `مرحباً أ/ ${order.customerName}، معك ${profile.name} فني شركة الماسة للخدمات الفنية بخصوص طلبكم رقم ${order.referenceCode} (${order.serviceTitle}).`
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-[#15803D] rounded-lg"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                <span>واتساب العميل</span>
                              </a>

                              <a
                                href={`tel:${order.phone}`}
                                className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#0B192C] border border-[#CBD5E1] rounded-lg"
                              >
                                <Phone className="w-3.5 h-3.5" />
                                <span>اتصال</span>
                              </a>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Technician's own reviews */}
              {reviews.length > 0 && (
                <div className="space-y-3 pt-4 border-t border-[#E2E8F0]">
                  <h3 className="font-display text-base font-bold text-[#0B192C]">
                    تقييمات العملاء لأدائك
                  </h3>
                  <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-xl px-4">
                    {reviews.map((rev) => (
                      <div key={rev.id} className="py-3 space-y-1 text-xs sm:text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span dir="ltr" className="text-xs text-[#526071] tabular-nums">
                            {rev.referenceCode}
                          </span>
                          <span className="inline-flex items-center gap-1 font-bold text-[#B45309] tabular-nums">
                            <Star className="w-3.5 h-3.5 fill-[#F59E0B] text-[#F59E0B]" />
                            {rev.score} / 5
                          </span>
                        </div>
                        {rev.comment && <p className="text-xs text-[#334155]">{rev.comment}</p>}
                      </div>
                    ))}
                  </div>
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
    </main>
  );
}
