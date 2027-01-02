import { useEffect, useMemo, useState } from 'react';
import {
  User,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  UserCheck,
  UserPlus,
  Wrench,
} from 'lucide-react';
import {
  ADMIN_EMAIL,
  auth,
  detectInAppBrowser,
  getOpenInChromeUrl,
  isValidUsernameFormat,
  mapAuthErrorMessage,
  mapGoogleAuthErrorMessage,
  normalizeUsername,
  resolveAuthEmailForUsername,
  signInOrLinkWithGoogle,
} from '../firebase';
import {
  GOVERNORATE_OPTIONS,
  GovernorateOption,
  ResolvedUserRole,
  SERVICE_AREAS,
  TECHNICIAN_SPECIALTIES,
} from '../data/services';
import {
  createCustomerAccountInFirestore,
  registerTechnicianApplicant,
  resolveUserRole,
} from '../services/requestsApi';
import { AreaVillageSelect } from './AreaVillageSelect';
import { BrandLogo } from './BrandLogo';
import { EmailPasswordSetupBanner } from './EmailPasswordSetupBanner';

interface UnifiedLoginPageProps {
  onRoleResolved: (role: ResolvedUserRole) => void;
  onOpenRegister: (tab?: 'customer' | 'technician' | 'partner') => void;
  onBackHome: () => void;
  onGuestBooking: () => void;
}

export function UnifiedLoginPage({
  onRoleResolved,
  onOpenRegister,
  onBackHome,
  onGuestBooking,
}: UnifiedLoginPageProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsProviderSetup, setNeedsProviderSetup] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // First-time Google onboarding state (customer or technician only — never admin)
  const [pendingGoogleUser, setPendingGoogleUser] = useState<User | null>(null);
  const [linkedFromAnonymous, setLinkedFromAnonymous] = useState(false);
  const [switchedToExistingAccount, setSwitchedToExistingAccount] = useState(false);
  const [onboardRole, setOnboardRole] = useState<'customer' | 'technician'>('customer');
  const [onboardName, setOnboardName] = useState('');
  const [onboardPhone, setOnboardPhone] = useState('');
  const [onboardArea, setOnboardArea] = useState(SERVICE_AREAS[0] ?? '');
  const [onboardAddress, setOnboardAddress] = useState('');
  const [onboardGovernorate, setOnboardGovernorate] =
    useState<GovernorateOption>('الغربية والدقهلية');
  const [onboardSpecialty, setOnboardSpecialty] = useState<string>(
    TECHNICIAN_SPECIALTIES[0] ?? 'سباكة وتأسيس'
  );
  const [onboardContractAccepted, setOnboardContractAccepted] = useState(false);
  const [onboardBusy, setOnboardBusy] = useState(false);
  const [onboardError, setOnboardError] = useState<string | null>(null);

  const inAppBrowser = useMemo(() => detectInAppBrowser(), []);
  const chromeUrl = useMemo(() => getOpenInChromeUrl(), []);

  const enterGoogleOnboarding = (
    user: User,
    meta?: { linkedFromAnonymous?: boolean; switchedToExistingAccount?: boolean }
  ) => {
    setPendingGoogleUser(user);
    setLinkedFromAnonymous(Boolean(meta?.linkedFromAnonymous));
    setSwitchedToExistingAccount(Boolean(meta?.switchedToExistingAccount));
    setOnboardName(user.displayName?.trim() ?? '');
    setOnboardError(null);
    setError(null);
  };

  useEffect(() => {
    let active = true;
    const current = auth.currentUser;
    if (!current || current.isAnonymous) return;
    const isGoogle = current.providerData.some((p) => p.providerId === 'google.com');
    if (!isGoogle) return;

    void (async () => {
      try {
        if (
          current.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase() &&
          !current.emailVerified
        ) {
          return;
        }
        const role = await resolveUserRole(current);
        if (!active) return;
        if (role.kind === 'unknown') {
          enterGoogleOnboarding(current);
        }
      } catch {
        // Silent; user can press Google Sign-In again
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const completeSignIn = async (
    signedInUser: User | null,
    options?: {
      isGoogle?: boolean;
      linkedFromAnonymous?: boolean;
      switchedToExistingAccount?: boolean;
    }
  ) => {
    const user = signedInUser ?? auth.currentUser;
    if (!user) {
      setError('تعذر التحقق من الحساب بعد تسجيل الدخول.');
      return;
    }
    if (
      user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase() &&
      !user.emailVerified
    ) {
      await signOut(auth);
      setError(
        'بريد المالك غير موثق من Google. تأكد من تفعيل وتأكيد البريد ثم حاول مرة أخرى.'
      );
      return;
    }
    const role = await resolveUserRole(user);
    if (role.kind === 'unknown') {
      if (options?.isGoogle) {
        enterGoogleOnboarding(user, {
          linkedFromAnonymous: options.linkedFromAnonymous,
          switchedToExistingAccount: options.switchedToExistingAccount,
        });
        return;
      }
      await signOut(auth);
      setError(
        'هذا الحساب غير مرتبط بعد بأي دور (إدارة أو فني أو معرض أو عميل). يرجى التسجيل أولاً أو مراجعة الإدارة.'
      );
      return;
    }
    onRoleResolved(role);
  };

  const handleUsernameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNeedsProviderSetup(false);
    const cleanUser = normalizeUsername(username);
    if (!isValidUsernameFormat(cleanUser)) {
      setError('أدخل اسم مستخدم صحيح (حروف إنجليزية وأرقام بدون مسافات).');
      return;
    }
    if (password.length < 6) {
      setError('أدخل كلمة المرور.');
      return;
    }

    setBusy(true);
    try {
      const authEmail = await resolveAuthEmailForUsername(cleanUser);
      const cred = await signInWithEmailAndPassword(auth, authEmail, password);
      setPassword('');
      await completeSignIn(cred.user, { isGoogle: false });
    } catch (err) {
      const msg = mapAuthErrorMessage(err);
      if (msg === 'OPERATION_NOT_ALLOWED') {
        setNeedsProviderSetup(true);
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setError(null);
    setNeedsProviderSetup(false);
    try {
      const { user, linkedFromAnonymous: linked, switchedToExistingAccount: switched } =
        await signInOrLinkWithGoogle();
      await completeSignIn(user, {
        isGoogle: true,
        linkedFromAnonymous: linked,
        switchedToExistingAccount: switched,
      });
    } catch (err) {
      console.error('Google Sign-In error:', err);
      setError(mapGoogleAuthErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCopyCurrentUrl = async () => {
    if (typeof window === 'undefined') return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      setError(`انسخ هذا الرابط وافتحه في Chrome: ${window.location.href}`);
    }
  };

  const handleCancelOnboarding = async () => {
    setOnboardBusy(true);
    try {
      await signOut(auth);
    } catch {
      // Ignore sign-out error
    } finally {
      setPendingGoogleUser(null);
      setLinkedFromAnonymous(false);
      setSwitchedToExistingAccount(false);
      setOnboardError(null);
      setOnboardBusy(false);
    }
  };

  const handleCompleteOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingGoogleUser) return;
    setOnboardError(null);

    const cleanName = onboardName.trim();
    if (cleanName.length < 2) {
      setOnboardError('اكتب الاسم الكامل (حرفين على الأقل).');
      return;
    }

    const cleanPhone = onboardPhone.replace(/[\s-]/g, '');
    if (!/^\+?[0-9]{8,15}$/.test(cleanPhone)) {
      setOnboardError('أدخل رقم موبايل / واتساب صحيح (8 إلى 15 رقماً).');
      return;
    }

    if (onboardRole === 'technician' && !onboardContractAccepted) {
      setOnboardError(
        'يجب الموافقة على بنود عقد العمل مع شركة الماسة لإرسال طلب انضمام الفني.'
      );
      return;
    }

    setOnboardBusy(true);
    try {
      if (onboardRole === 'customer') {
        const uidFragment = pendingGoogleUser.uid
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '')
          .slice(0, 20);
        const generatedUsername = `g_${uidFragment || 'user'}`;
        const profile = await createCustomerAccountInFirestore({
          uid: pendingGoogleUser.uid,
          username: generatedUsername,
          name: cleanName,
          phone: onboardPhone.trim(),
          area: onboardArea,
          address: onboardAddress.trim(),
          email: pendingGoogleUser.email ?? undefined,
          authProvider: 'google',
        });
        onRoleResolved({ kind: 'customer', profile });
      } else {
        await registerTechnicianApplicant({
          name: cleanName,
          phone: onboardPhone.trim(),
          specialty: onboardSpecialty,
          governorate: onboardGovernorate,
          yearsExperience: 0,
          authUid: pendingGoogleUser.uid,
        });
        const role = await resolveUserRole(pendingGoogleUser);
        if (role.kind === 'technician') {
          onRoleResolved(role);
        } else {
          setOnboardError(
            'تم إرسال طلبك بنجاح وهو قيد مراجعة الإدارة. حاول الدخول مرة أخرى بعد لحظة.'
          );
        }
      }
    } catch (err) {
      console.error('Google onboarding error:', err);
      setOnboardError(
        'تعذر حفظ البيانات حالياً. تأكد من الاتصال بالإنترنت وحاول مرة أخرى.'
      );
    } finally {
      setOnboardBusy(false);
    }
  };

  return (
    <main className="flex-1 py-8 sm:py-12 px-4 sm:px-6">
      <div className="max-w-lg mx-auto space-y-5">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#4B5D70] hover:text-[#071A2F] cursor-pointer"
        >
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
          <span>العودة للرئيسية</span>
        </button>

        <section className="almasa-glass-card border border-[#D6E2F4] rounded-2xl overflow-hidden shadow-[0_12px_36px_rgba(7, 26, 66,0.08)]">
          <div className="almasa-hero-surface px-6 py-7 text-center text-white space-y-3">
            <div className="flex justify-center">
              <BrandLogo variant="light" size="md" />
            </div>
            <div className="space-y-1">
              <h1 className="font-display text-2xl font-extrabold">
                {pendingGoogleUser ? 'إكمال بيانات الحساب' : 'تسجيل الدخول الموحّد'}
              </h1>
              <p className="text-xs sm:text-sm text-[#CCDFFB] leading-relaxed">
                {pendingGoogleUser
                  ? 'خطوة أخيرة لتحديد نوع حسابك وإدخال رقم الهاتف والمنطقة'
                  : 'بوابة واحدة للجميع · يوجّهك النظام تلقائياً إلى صفحتك الخاصة (إدارة · فني · معرض/شريك · عميل)'}
              </p>
            </div>
          </div>

          <div className="p-6 sm:p-8 space-y-5">
            {pendingGoogleUser ? (
              <form
                onSubmit={(e) => void handleCompleteOnboarding(e)}
                noValidate
                className="space-y-4"
              >
                <div className="rounded-xl bg-[#F4F8FC] border border-[#CBD5E1] px-3.5 py-2.5 text-xs text-[#334155] space-y-1">
                  <div className="font-semibold text-[#071A2F]">
                    الحساب المرتبط:{' '}
                    <span dir="ltr" className="inline-block">
                      {pendingGoogleUser.email || pendingGoogleUser.displayName || 'Google'}
                    </span>
                  </div>
                  {linkedFromAnonymous && (
                    <p className="text-[#0B57C2] font-medium">
                      تم ربط طلباتك السابقة بهذا الحساب تلقائياً ولن تضيع.
                    </p>
                  )}
                  {switchedToExistingAccount && (
                    <p className="text-[#0B57C2] font-medium">
                      هذا الحساب مسجل مسبقاً — تم تسجيل الدخول إليه.
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-[#334155]">
                    نوع الحساب
                  </span>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setOnboardRole('customer');
                        setOnboardError(null);
                      }}
                      className={`h-11 inline-flex items-center justify-center gap-2 rounded-xl border text-sm font-semibold cursor-pointer transition-colors ${
                        onboardRole === 'customer'
                          ? 'bg-[#CCDFFB] border-[#0B57C2] text-[#0B57C2]'
                          : 'bg-[#F4F8FC] border-[#CBD5E1] text-[#334155] hover:bg-[#E7F0F9]'
                      }`}
                    >
                      <UserCheck className="w-4 h-4" aria-hidden="true" />
                      <span>عميل</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOnboardRole('technician');
                        setOnboardError(null);
                      }}
                      className={`h-11 inline-flex items-center justify-center gap-2 rounded-xl border text-sm font-semibold cursor-pointer transition-colors ${
                        onboardRole === 'technician'
                          ? 'bg-[#CCDFFB] border-[#0B57C2] text-[#0B57C2]'
                          : 'bg-[#F4F8FC] border-[#CBD5E1] text-[#334155] hover:bg-[#E7F0F9]'
                      }`}
                    >
                      <Wrench className="w-4 h-4" aria-hidden="true" />
                      <span>فني (قيد المراجعة)</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="google-onboard-name"
                    className="block text-xs font-semibold text-[#334155] mb-1.5"
                  >
                    الاسم الكامل
                  </label>
                  <input
                    id="google-onboard-name"
                    type="text"
                    value={onboardName}
                    onChange={(e) => setOnboardName(e.target.value)}
                    placeholder="اكتب اسمك الكامل"
                    className="w-full h-11 px-3.5 bg-[#F4F8FC] border border-[#CBD5E1] rounded-xl text-sm text-[#071A2F] focus:bg-white focus:border-[#0284C7]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="google-onboard-phone"
                    className="block text-xs font-semibold text-[#334155] mb-1.5"
                  >
                    رقم الموبايل / واتساب
                  </label>
                  <input
                    id="google-onboard-phone"
                    type="tel"
                    dir="ltr"
                    value={onboardPhone}
                    onChange={(e) => setOnboardPhone(e.target.value)}
                    placeholder="01012345678"
                    className="w-full h-11 px-3.5 bg-[#F4F8FC] border border-[#CBD5E1] rounded-xl text-sm text-[#071A2F] text-right tabular-nums focus:bg-white focus:border-[#0284C7]"
                  />
                </div>

                {onboardRole === 'customer' ? (
                  <>
                    <AreaVillageSelect
                      idPrefix="google-onboard-area"
                      value={onboardArea}
                      onChange={setOnboardArea}
                      labelClassName="block text-xs font-semibold text-[#334155] mb-1.5"
                      selectClassName="w-full min-w-0 h-11 px-3 bg-[#F4F8FC] border border-[#CBD5E1] rounded-xl text-sm text-[#071A2F] cursor-pointer box-border focus:bg-white focus:border-[#0284C7]"
                    />
                    <div>
                      <label
                        htmlFor="google-onboard-address"
                        className="block text-xs font-semibold text-[#334155] mb-1.5"
                      >
                        العنوان المختصر (اختياري)
                      </label>
                      <input
                        id="google-onboard-address"
                        type="text"
                        value={onboardAddress}
                        onChange={(e) => setOnboardAddress(e.target.value)}
                        placeholder="الشارع أو الحي"
                        className="w-full h-11 px-3.5 bg-[#F4F8FC] border border-[#CBD5E1] rounded-xl text-sm text-[#071A2F] focus:bg-white focus:border-[#0284C7]"
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <label
                        htmlFor="google-onboard-gov"
                        className="block text-xs font-semibold text-[#334155] mb-1.5"
                      >
                        نطاق العمل / المحافظة
                      </label>
                      <select
                        id="google-onboard-gov"
                        value={onboardGovernorate}
                        onChange={(e) =>
                          setOnboardGovernorate(e.target.value as GovernorateOption)
                        }
                        className="w-full h-11 px-3 bg-[#F4F8FC] border border-[#CBD5E1] rounded-xl text-sm text-[#071A2F] cursor-pointer focus:bg-white focus:border-[#0284C7]"
                      >
                        {GOVERNORATE_OPTIONS.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="google-onboard-specialty"
                        className="block text-xs font-semibold text-[#334155] mb-1.5"
                      >
                        التخصص
                      </label>
                      <select
                        id="google-onboard-specialty"
                        value={onboardSpecialty}
                        onChange={(e) => setOnboardSpecialty(e.target.value)}
                        className="w-full h-11 px-3 bg-[#F4F8FC] border border-[#CBD5E1] rounded-xl text-sm text-[#071A2F] cursor-pointer focus:bg-white focus:border-[#0284C7]"
                      >
                        {TECHNICIAN_SPECIALTIES.map((spec) => (
                          <option key={spec} value={spec}>
                            {spec}
                          </option>
                        ))}
                      </select>
                    </div>
                    <label className="flex items-start gap-2.5 rounded-xl bg-[#F4F8FC] border border-[#CBD5E1] p-3 text-xs text-[#334155] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={onboardContractAccepted}
                        onChange={(e) => setOnboardContractAccepted(e.target.checked)}
                        className="w-4 h-4 mt-0.5 accent-[#0B57C2]"
                      />
                      <span className="leading-relaxed">
                        أوافق على بنود عقد العمل مع شركة الماسة (يبقى الحساب قيد المراجعة
                        حتى موافقة الإدارة).
                      </span>
                    </label>
                  </>
                )}

                {onboardError && (
                  <p
                    role="alert"
                    className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2"
                  >
                    {onboardError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={onboardBusy}
                  className="w-full h-11 inline-flex items-center justify-center gap-2 text-sm font-bold text-white bg-[#0B57C2] hover:bg-[#08459C] rounded-xl transition-colors cursor-pointer disabled:opacity-60"
                >
                  {onboardBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {onboardBusy
                      ? 'جاري حفظ البيانات...'
                      : onboardRole === 'customer'
                      ? 'حفظ البيانات والدخول كعميل'
                      : 'إرسال طلب الفني للمراجعة'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={onboardBusy}
                  onClick={() => void handleCancelOnboarding()}
                  className="w-full h-10 inline-flex items-center justify-center text-xs font-semibold text-[#4B5D70] border border-[#CBD5E1] hover:bg-[#F4F8FC] rounded-xl cursor-pointer disabled:opacity-60"
                >
                  إلغاء وتغيير الحساب
                </button>
              </form>
            ) : (
              <>
                {needsProviderSetup && <EmailPasswordSetupBanner />}

                <form
                  onSubmit={(e) => void handleUsernameSubmit(e)}
                  noValidate
                  className="space-y-4"
                >
                  <div>
                    <label
                      htmlFor="unified-username"
                      className="block text-xs font-semibold text-[#334155] mb-1.5"
                    >
                      اسم المستخدم
                    </label>
                    <input
                      id="unified-username"
                      type="text"
                      dir="ltr"
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="مثال: ahmed10260 أو ali_tech"
                      className="w-full h-11 px-3.5 bg-[#F4F8FC] border border-[#CBD5E1] rounded-xl text-sm text-[#071A2F] text-right focus:bg-white focus:border-[#0284C7]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="unified-password"
                      className="block text-xs font-semibold text-[#334155] mb-1.5"
                    >
                      كلمة المرور
                    </label>
                    <div className="relative">
                      <input
                        id="unified-password"
                        type={showPassword ? 'text' : 'password'}
                        dir="ltr"
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full h-11 pr-3.5 pl-10 bg-[#F4F8FC] border border-[#CBD5E1] rounded-xl text-sm text-[#071A2F] text-right focus:bg-white focus:border-[#0284C7]"
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#071A2F] cursor-pointer"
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
                    <p
                      role="alert"
                      className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2"
                    >
                      {error}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full h-11 inline-flex items-center justify-center gap-2 text-sm font-bold text-white bg-[#0B57C2] hover:bg-[#08459C] rounded-xl transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {busy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <KeyRound className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>{busy ? 'جاري التحقق وتوجيهك...' : 'دخول إلى حسابي'}</span>
                  </button>
                </form>

                <div className="relative text-center">
                  <div className="absolute inset-x-0 top-1/2 border-t border-[#D8E4EE]" />
                  <span className="relative px-3 bg-white text-xs text-[#64748B]">أو</span>
                </div>

                {inAppBrowser.isInApp && (
                  <div
                    role="alert"
                    className="rounded-xl border border-[#F59E0B] bg-[#FEF3C7] p-3.5 text-xs text-[#92400E] space-y-2.5"
                  >
                    <div className="flex items-start gap-2">
                      <AlertTriangle
                        className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]"
                        aria-hidden="true"
                      />
                      <p className="leading-relaxed">
                        تم فتح التطبيق من متصفح {inAppBrowser.appName} الداخلي، وحساب
                        Google يمنع الدخول داخله. افتح الرابط في Chrome لتسجيل الدخول، أو
                        يمكنك متابعة الطلب بدون تسجيل.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {chromeUrl && (
                        <a
                          href={chromeUrl}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D97706] text-white font-semibold hover:bg-[#B45309]"
                        >
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>فتح في Chrome</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleCopyCurrentUrl()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#F59E0B] text-[#92400E] font-semibold hover:bg-[#FFFBEB] cursor-pointer"
                      >
                        {copiedUrl ? (
                          <Check className="w-3.5 h-3.5 text-[#15803D]" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>
                          {copiedUrl ? 'تم نسخ الرابط' : 'نسخ الرابط لفتحه في Chrome'}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => void handleGoogleSignIn()}
                    disabled={busy}
                    className="w-full h-11 inline-flex items-center justify-center gap-2 text-sm font-semibold text-[#071A2F] bg-[#F4F8FC] hover:bg-[#E7F0F9] border border-[#CBD5E1] rounded-xl cursor-pointer disabled:opacity-60"
                  >
                    <span>المتابعة بحساب Google</span>
                  </button>
                  <p className="text-[11px] text-center text-[#64748B]">
                    للعملاء والفنيين ومالك التطبيق — أول مرة يُطلب رقم الهاتف والمنطقة فقط.
                  </p>
                </div>

                <div className="pt-4 border-t border-[#D6E2F4] grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => onOpenRegister('customer')}
                    className="h-10 inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold text-[#0B57C2] bg-[#CCDFFB] hover:bg-[#99BEF6] rounded-xl cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" aria-hidden="true" />
                    <span>تسجيل حساب جديد</span>
                  </button>
                  <button
                    type="button"
                    onClick={onGuestBooking}
                    className="h-10 inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold text-[#0A1F4D] border border-[#D4D0C7] hover:bg-[#F1F6FD] rounded-xl cursor-pointer"
                  >
                    <span>طلب خدمة بدون تسجيل</span>
                    <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
