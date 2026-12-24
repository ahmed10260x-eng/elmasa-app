import { useState } from 'react';
import { signInWithEmailAndPassword, signInWithPopup, signOut } from 'firebase/auth';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  UserPlus,
} from 'lucide-react';
import {
  auth,
  googleProvider,
  isValidUsernameFormat,
  mapAuthErrorMessage,
  normalizeUsername,
  resolveAuthEmailForUsername,
} from '../firebase';
import { ResolvedUserRole } from '../data/services';
import { resolveUserRole } from '../services/requestsApi';
import { BrandLogo } from './BrandLogo';
import { EmailPasswordSetupBanner } from './EmailPasswordSetupBanner';

interface UnifiedLoginPageProps {
  onRoleResolved: (role: ResolvedUserRole) => void;
  onOpenRegister: (tab?: 'customer' | 'technician' | 'partner') => void;
  onGuestBooking: () => void;
}

export function UnifiedLoginPage({
  onRoleResolved,
  onOpenRegister,
  onGuestBooking,
}: UnifiedLoginPageProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsProviderSetup, setNeedsProviderSetup] = useState(false);

  const completeSignIn = async () => {
    const user = auth.currentUser;
    if (!user) {
      setError('تعذر التحقق من الحساب بعد تسجيل الدخول.');
      return;
    }
    const role = await resolveUserRole(user);
    if (role.kind === 'unknown') {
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
      await signInWithEmailAndPassword(auth, authEmail, password);
      setPassword('');
      await completeSignIn();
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
      await signInWithPopup(auth, googleProvider);
      await completeSignIn();
    } catch {
      setError('تعذر تسجيل الدخول بحساب Google.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex-1 py-8 sm:py-12 px-4 sm:px-6">
      <div className="max-w-lg mx-auto space-y-5">
        <button
          type="button"
          onClick={onGuestBooking}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#4B5D70] hover:text-[#071A2F] cursor-pointer"
        >
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
          <span>العودة للرئيسية</span>
        </button>

        <section className="almasa-glass-card border border-[#E0DDD5] rounded-2xl overflow-hidden shadow-[0_12px_36px_rgba(11,38,41,0.08)]">
          <div className="almasa-hero-surface px-6 py-7 text-center text-white space-y-3">
            <div className="flex justify-center">
              <BrandLogo variant="light" size="md" />
            </div>
            <div className="space-y-1">
              <h1 className="font-display text-2xl font-extrabold">
                تسجيل الدخول الموحّد
              </h1>
              <p className="text-xs sm:text-sm text-[#CCFBF1] leading-relaxed">
                بوابة واحدة للجميع · يوجّهك النظام تلقائياً إلى صفحتك الخاصة (إدارة · فني
                · معرض/شريك · عميل)
              </p>
            </div>
          </div>

          <div className="p-6 sm:p-8 space-y-5">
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
                className="w-full h-11 inline-flex items-center justify-center gap-2 text-sm font-bold text-white bg-[#0F766E] hover:bg-[#0D5F59] rounded-xl transition-colors cursor-pointer disabled:opacity-60"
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

            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              disabled={busy}
              className="w-full h-11 inline-flex items-center justify-center gap-2 text-sm font-semibold text-[#071A2F] bg-[#F4F8FC] hover:bg-[#E7F0F9] border border-[#CBD5E1] rounded-xl cursor-pointer disabled:opacity-60"
            >
              <span>دخول مالك الشركة بحساب Google</span>
            </button>

            <div className="pt-4 border-t border-[#E0DDD5] grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onOpenRegister('customer')}
                className="h-10 inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold text-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] rounded-xl cursor-pointer"
              >
                <UserPlus className="w-4 h-4" aria-hidden="true" />
                <span>تسجيل حساب جديد</span>
              </button>
              <button
                type="button"
                onClick={onGuestBooking}
                className="h-10 inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold text-[#0F2A2E] border border-[#D4D0C7] hover:bg-[#F4F2EC] rounded-xl cursor-pointer"
              >
                <span>طلب خدمة بدون تسجيل</span>
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
