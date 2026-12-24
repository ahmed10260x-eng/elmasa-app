import { useState } from 'react';
import { createUserWithEmailAndPassword } from 'firebase/auth';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  MessageCircle,
} from 'lucide-react';
import {
  auth,
  isValidUsernameFormat,
  mapAuthErrorMessage,
  normalizeUsername,
  resolveAuthEmailForUsername,
} from '../firebase';
import {
  DEFAULT_COMMISSION_RATE,
  GOVERNORATE_OPTIONS,
  GovernorateOption,
  TECHNICIAN_SPECIALTIES,
  WHATSAPP_DISPLAY,
} from '../data/services';
import {
  buildWhatsAppDirectUrl,
  registerTechnicianApplicant,
} from '../services/requestsApi';
import { ContractModal } from './ContractModal';
import { EmailPasswordSetupBanner } from './EmailPasswordSetupBanner';

interface TechnicianRegisterPageProps {
  onOpenPortal?: () => void;
}

export function TechnicianRegisterPage({
  onOpenPortal,
}: TechnicianRegisterPageProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [specialty, setSpecialty] = useState(TECHNICIAN_SPECIALTIES[0]);
  const [governorate, setGovernorate] =
    useState<GovernorateOption>('الغربية والدقهلية');
  const [yearsExperience, setYearsExperience] = useState(3);
  const [accepted, setAccepted] = useState(false);
  const [showContract, setShowContract] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsProviderSetup, setNeedsProviderSetup] = useState(false);
  const [submittedInfo, setSubmittedInfo] = useState<{
    name: string;
    username: string;
  } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNeedsProviderSetup(false);

    if (name.trim().length < 2) {
      setError('يرجى كتابة الاسم الكامل.');
      return;
    }
    const cleanPhone = phone.replace(/[\s-]/g, '');
    if (!/^\+?[0-9]{8,15}$/.test(cleanPhone)) {
      setError('أدخل رقم موبايل / واتساب صحيح.');
      return;
    }

    const cleanUser = normalizeUsername(username);
    if (!isValidUsernameFormat(cleanUser)) {
      setError(
        'اختر اسم مستخدم بحروف إنجليزية وأرقام فقط (3 إلى 32 حرفاً، مثال: ali_tech).'
      );
      return;
    }
    if (password.length < 8) {
      setError('كلمة المرور يجب أن تكون 8 أحرف أو أرقام على الأقل.');
      return;
    }
    if (!accepted) {
      setError('يجب قراءة والموافقة على عقد العمل والشراكة لحفظ حقوق الطرفين.');
      return;
    }

    setSubmitting(true);
    try {
      const authEmail = await resolveAuthEmailForUsername(cleanUser);
      const credential = await createUserWithEmailAndPassword(
        auth,
        authEmail,
        password
      );
      await registerTechnicianApplicant({
        name: name.trim(),
        phone: phone.trim(),
        nationalId: nationalId.trim(),
        username: cleanUser,
        authUid: credential.user.uid,
        specialty,
        governorate,
        yearsExperience,
      });
      setSubmittedInfo({ name: name.trim(), username: cleanUser });
      setPassword('');
    } catch (err) {
      const msg = mapAuthErrorMessage(err);
      if (msg === 'OPERATION_NOT_ALLOWED') {
        setNeedsProviderSetup(true);
      } else {
        setError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex-1 py-8 sm:py-12 px-4 sm:px-6">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="text-center space-y-2">
          <p className="text-xs sm:text-sm font-medium text-[#0369A1]">
            انضم لفريق عمل الماسة · الغربية والدقهلية
          </p>
          <h1
            className="font-display font-extrabold text-[#0B192C]"
            style={{ fontSize: 'clamp(1.65rem, 3vw, 2.25rem)', textWrap: 'balance' }}
          >
            تسجيل الفنيين الجدد
          </h1>
          <p className="text-sm sm:text-base text-[#526071] leading-relaxed">
            أنشئ اسم المستخدم وكلمة المرور الخاصة بك واقرأ عقد الشراكة الذي يحفظ حقوق
            الشركة والفني ({DEFAULT_COMMISSION_RATE}% للشركة).
          </p>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 sm:p-8">
          {submittedInfo ? (
            <div className="text-center space-y-5 py-4">
              <CheckCircle2
                className="w-12 h-12 text-[#15803D] mx-auto"
                strokeWidth={1.6}
                aria-hidden="true"
              />
              <h2 className="font-display text-2xl font-extrabold text-[#0B192C]">
                تم استلام طلب تسجيلك يا {submittedInfo.name}
              </h2>
              <p className="text-sm text-[#526071] max-w-md mx-auto leading-relaxed">
                اسم المستخدم الخاص بك هو{' '}
                <strong dir="ltr" className="text-[#0B192C]">
                  @{submittedInfo.username}
                </strong>
                . طلبك الآن قيد مراجعة الإدارة ومرفق به موافقتك على عقد العمل والشراكة.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                {onOpenPortal && (
                  <button
                    type="button"
                    onClick={onOpenPortal}
                    className="px-6 py-3 text-sm font-bold text-white bg-[#0369A1] hover:bg-[#075985] rounded-xl cursor-pointer"
                  >
                    الدخول لبوابة الفنيين
                  </button>
                )}
                <a
                  href={buildWhatsAppDirectUrl(
                    `السلام عليكم إدارة الماسة، سجلت كفني جديد باسم: ${submittedInfo.name} (@${submittedInfo.username}) - التخصص: ${specialty} - المحافظة: ${governorate}. أرجو مراجعة الطلب واعتماد العقد.`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-bold text-white bg-[#15803D] hover:bg-[#166534] rounded-xl"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>إخطار الإدارة ({WHATSAPP_DISPLAY})</span>
                </a>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-5">
              {needsProviderSetup && <EmailPasswordSetupBanner />}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="tech-reg-name"
                    className="block text-xs font-medium text-[#526071] mb-1.5"
                  >
                    الاسم الكامل
                  </label>
                  <input
                    id="tech-reg-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="اكتب اسمك الثلاثي"
                    className="w-full h-11 px-3.5 bg-[#F7F8FA] border border-[#CBD5E1] rounded-lg text-sm text-[#0B192C] focus:bg-white focus:border-[#0369A1]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="tech-reg-phone"
                    className="block text-xs font-medium text-[#526071] mb-1.5"
                  >
                    رقم الموبايل / واتساب
                  </label>
                  <input
                    id="tech-reg-phone"
                    type="tel"
                    dir="ltr"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="01012345678"
                    className="w-full h-11 px-3.5 bg-[#F7F8FA] border border-[#CBD5E1] rounded-lg text-sm text-[#0B192C] text-right focus:bg-white focus:border-[#0369A1] tabular-nums"
                  />
                </div>
              </div>

              {/* Login credentials */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-[#F0F9FF] border border-[#BAE6FD]">
                <div>
                  <label
                    htmlFor="tech-reg-username"
                    className="block text-xs font-semibold text-[#0B192C] mb-1.5"
                  >
                    اسم المستخدم للدخول (إنجليزي)
                  </label>
                  <input
                    id="tech-reg-username"
                    type="text"
                    dir="ltr"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="مثال: ali_tech"
                    className="w-full h-11 px-3.5 bg-white border border-[#CBD5E1] rounded-lg text-sm text-[#0B192C] text-right focus:border-[#0369A1]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="tech-reg-password"
                    className="block text-xs font-semibold text-[#0B192C] mb-1.5"
                  >
                    كلمة المرور (8 أحرف/أرقام على الأقل)
                  </label>
                  <div className="relative">
                    <input
                      id="tech-reg-password"
                      type={showPassword ? 'text' : 'password'}
                      dir="ltr"
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full h-11 pr-3.5 pl-10 bg-white border border-[#CBD5E1] rounded-lg text-sm text-[#0B192C] text-right focus:border-[#0369A1]"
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
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="tech-reg-nid"
                    className="block text-xs font-medium text-[#526071] mb-1.5"
                  >
                    الرقم القومي (للعقد الرسمي — اختياري)
                  </label>
                  <input
                    id="tech-reg-nid"
                    type="text"
                    dir="ltr"
                    maxLength={20}
                    value={nationalId}
                    onChange={(e) => setNationalId(e.target.value)}
                    placeholder="14 رقم"
                    className="w-full h-11 px-3.5 bg-[#F7F8FA] border border-[#CBD5E1] rounded-lg text-sm text-[#0B192C] text-right focus:bg-white focus:border-[#0369A1] tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="tech-reg-exp"
                    className="block text-xs font-medium text-[#526071] mb-1.5"
                  >
                    سنوات الخبرة
                  </label>
                  <input
                    id="tech-reg-exp"
                    type="number"
                    min={0}
                    max={60}
                    value={yearsExperience}
                    onChange={(e) => setYearsExperience(Number(e.target.value) || 0)}
                    className="w-full h-11 px-3.5 bg-[#F7F8FA] border border-[#CBD5E1] rounded-lg text-sm text-[#0B192C] focus:bg-white focus:border-[#0369A1] tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="tech-reg-specialty"
                    className="block text-xs font-medium text-[#526071] mb-1.5"
                  >
                    التخصص الأساسي
                  </label>
                  <select
                    id="tech-reg-specialty"
                    value={specialty}
                    onChange={(e) => setSpecialty(e.target.value)}
                    className="w-full h-11 px-3 bg-[#F7F8FA] border border-[#CBD5E1] rounded-lg text-sm text-[#0B192C] cursor-pointer"
                  >
                    {TECHNICIAN_SPECIALTIES.map((sp) => (
                      <option key={sp} value={sp}>
                        {sp}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="tech-reg-gov"
                    className="block text-xs font-medium text-[#526071] mb-1.5"
                  >
                    نطاق العمل
                  </label>
                  <select
                    id="tech-reg-gov"
                    value={governorate}
                    onChange={(e) =>
                      setGovernorate(e.target.value as GovernorateOption)
                    }
                    className="w-full h-11 px-3 bg-[#F7F8FA] border border-[#CBD5E1] rounded-lg text-sm text-[#0B192C] cursor-pointer"
                  >
                    {GOVERNORATE_OPTIONS.map((gov) => (
                      <option key={gov} value={gov}>
                        {gov}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Contract preview & acceptance */}
              <div className="p-4 rounded-xl bg-[#F7F8FA] border border-[#E2E8F0] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs sm:text-sm font-bold text-[#0B192C]">
                    عقد العمل والشراكة المالية ({DEFAULT_COMMISSION_RATE}% للشركة ·{' '}
                    {100 - DEFAULT_COMMISSION_RATE}% للفني)
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowContract(true)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0369A1] hover:underline cursor-pointer"
                  >
                    <FileText className="w-4 h-4" aria-hidden="true" />
                    <span>قراءة العقد كاملاً</span>
                  </button>
                </div>

                <label className="flex items-start gap-2.5 text-xs sm:text-sm text-[#334155] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={accepted}
                    onChange={(e) => setAccepted(e.target.checked)}
                    className="w-4 h-4 mt-0.5 accent-[#0369A1]"
                  />
                  <span>
                    أقرّ بأنني قرأت بنود عقد العمل والشراكة بين شركة الماسة والفني وأوافق
                    عليها بالكامل لحفظ حقوق الطرفين.
                  </span>
                </label>
              </div>

              {error && (
                <p className="text-xs text-[#B91C1C]" role="alert">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-6 text-sm sm:text-base font-bold text-white bg-[#0369A1] hover:bg-[#075985] rounded-xl cursor-pointer disabled:opacity-60"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {submitting
                    ? 'جاري إنشاء الحساب...'
                    : 'إنشاء حساب الفني والموافقة على العقد'}
                </span>
              </button>

              {onOpenPortal && (
                <p className="text-center text-xs text-[#526071]">
                  لديك حساب بالفعل؟{' '}
                  <button
                    type="button"
                    onClick={onOpenPortal}
                    className="font-semibold text-[#0369A1] hover:underline cursor-pointer"
                  >
                    سجّل دخول من بوابة الفنيين
                  </button>
                </p>
              )}
            </form>
          )}
        </div>
      </div>

      <ContractModal
        isOpen={showContract}
        party={{
          name: name.trim(),
          phone: phone.trim(),
          nationalId: nationalId.trim(),
          specialty,
          governorate,
          commissionRate: DEFAULT_COMMISSION_RATE,
        }}
        onClose={() => setShowContract(false)}
      />
    </main>
  );
}
