import { useState } from 'react';
import { createUserWithEmailAndPassword } from 'firebase/auth';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  MessageCircle,
  Store,
  UserCheck,
  Wrench,
} from 'lucide-react';
import {
  auth,
  isValidUsernameFormat,
  mapAuthErrorMessage,
  normalizeUsername,
  resolveAuthEmailForUsername,
} from '../firebase';
import {
  DEFAULT_PARTNER_COMMISSION_RATE,
  GOVERNORATE_OPTIONS,
  GovernorateOption,
  SERVICE_AREAS,
  WHATSAPP_DISPLAY,
} from '../data/services';
import {
  buildWhatsAppDirectUrl,
  createCustomerAccountInFirestore,
  registerPartnerApplicant,
} from '../services/requestsApi';
import { TechnicianRegisterPage } from './TechnicianRegisterPage';
import { PartnerContractModal } from './PartnerContractModal';
import { AreaVillageSelect } from './AreaVillageSelect';
import { EmailPasswordSetupBanner } from './EmailPasswordSetupBanner';

export type RegisterTab = 'customer' | 'technician' | 'partner';

interface RegisterHubPageProps {
  initialTab?: RegisterTab;
  onOpenLogin: () => void;
  onOpenCustomerPortal: () => void;
  onOpenTechnicianPortal: () => void;
  onOpenPartnerPortal: () => void;
  onBackHome: () => void;
}

export function RegisterHubPage({
  initialTab = 'customer',
  onOpenLogin,
  onOpenCustomerPortal,
  onOpenTechnicianPortal,
  onOpenPartnerPortal,
  onBackHome,
}: RegisterHubPageProps) {
  const [tab, setTab] = useState<RegisterTab>(initialTab);

  // Customer registration state
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custArea, setCustArea] = useState(SERVICE_AREAS[0]);
  const [custAddress, setCustAddress] = useState('');
  const [custUsername, setCustUsername] = useState('');
  const [custPassword, setCustPassword] = useState('');
  const [custShowPw, setCustShowPw] = useState(false);
  const [custBusy, setCustBusy] = useState(false);
  const [custError, setCustError] = useState<string | null>(null);
  const [custNeedsSetup, setCustNeedsSetup] = useState(false);
  const [custDone, setCustDone] = useState<{ name: string; username: string } | null>(
    null
  );

  // Partner registration state
  const [shopName, setShopName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [prtPhone, setPrtPhone] = useState('');
  const [prtGov, setPrtGov] = useState<GovernorateOption>('الغربية والدقهلية');
  const [prtAddress, setPrtAddress] = useState('');
  const [commercialReg, setCommercialReg] = useState('');
  const [prtUsername, setPrtUsername] = useState('');
  const [prtPassword, setPrtPassword] = useState('');
  const [prtShowPw, setPrtShowPw] = useState(false);
  const [prtAccepted, setPrtAccepted] = useState(false);
  const [showPartnerContract, setShowPartnerContract] = useState(false);
  const [prtBusy, setPrtBusy] = useState(false);
  const [prtError, setPrtError] = useState<string | null>(null);
  const [prtNeedsSetup, setPrtNeedsSetup] = useState(false);
  const [prtDone, setPrtDone] = useState<{ shopName: string; username: string } | null>(
    null
  );

  const handleCustomerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCustError(null);
    setCustNeedsSetup(false);
    if (custName.trim().length < 2) {
      setCustError('اكتب اسمك الكامل.');
      return;
    }
    const cleanPhone = custPhone.replace(/[\s-]/g, '');
    if (!/^\+?[0-9]{8,15}$/.test(cleanPhone)) {
      setCustError('أدخل رقم موبايل / واتساب صحيح.');
      return;
    }
    if (custAddress.trim().length < 4) {
      setCustError('اكتب العنوان المختصر (الشارع أو الحي).');
      return;
    }
    const cleanUser = normalizeUsername(custUsername);
    if (!isValidUsernameFormat(cleanUser)) {
      setCustError(
        'اختر اسم مستخدم بحروف إنجليزية وأرقام فقط (3 إلى 32 حرفاً، مثال: karim_ali).'
      );
      return;
    }
    if (custPassword.length < 8) {
      setCustError('كلمة المرور يجب أن تكون 8 أحرف أو أرقام على الأقل.');
      return;
    }

    setCustBusy(true);
    try {
      const authEmail = await resolveAuthEmailForUsername(cleanUser);
      const credential = await createUserWithEmailAndPassword(
        auth,
        authEmail,
        custPassword
      );
      await createCustomerAccountInFirestore({
        uid: credential.user.uid,
        username: cleanUser,
        name: custName.trim(),
        phone: custPhone.trim(),
        area: custArea,
        address: custAddress.trim(),
      });
      setCustDone({ name: custName.trim(), username: cleanUser });
      setCustPassword('');
    } catch (err) {
      const msg = mapAuthErrorMessage(err);
      if (msg === 'OPERATION_NOT_ALLOWED') {
        setCustNeedsSetup(true);
      } else {
        setCustError(msg);
      }
    } finally {
      setCustBusy(false);
    }
  };

  const handlePartnerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPrtError(null);
    setPrtNeedsSetup(false);
    if (shopName.trim().length < 2) {
      setPrtError('اكتب اسم المعرض أو محل السباكة.');
      return;
    }
    if (ownerName.trim().length < 2) {
      setPrtError('اكتب اسم المالك أو المسؤول.');
      return;
    }
    const cleanPhone = prtPhone.replace(/[\s-]/g, '');
    if (!/^\+?[0-9]{8,15}$/.test(cleanPhone)) {
      setPrtError('أدخل رقم موبايل / واتساب صحيح.');
      return;
    }
    if (prtAddress.trim().length < 4) {
      setPrtError('اكتب عنوان المعرض أو المحل.');
      return;
    }
    const cleanUser = normalizeUsername(prtUsername);
    if (!isValidUsernameFormat(cleanUser)) {
      setPrtError(
        'اختر اسم مستخدم بحروف إنجليزية وأرقام فقط (3 إلى 32 حرفاً، مثال: elnour_shop).'
      );
      return;
    }
    if (prtPassword.length < 8) {
      setPrtError('كلمة المرور يجب أن تكون 8 أحرف أو أرقام على الأقل.');
      return;
    }
    if (!prtAccepted) {
      setPrtError('يجب قراءة والموافقة على اتفاقية الشراكة وإضافة نسبة التطبيق.');
      return;
    }

    setPrtBusy(true);
    try {
      const authEmail = await resolveAuthEmailForUsername(cleanUser);
      const credential = await createUserWithEmailAndPassword(
        auth,
        authEmail,
        prtPassword
      );
      await registerPartnerApplicant({
        shopName: shopName.trim(),
        ownerName: ownerName.trim(),
        phone: prtPhone.trim(),
        address: prtAddress.trim(),
        governorate: prtGov,
        commercialReg: commercialReg.trim(),
        username: cleanUser,
        authUid: credential.user.uid,
      });
      setPrtDone({ shopName: shopName.trim(), username: cleanUser });
      setPrtPassword('');
    } catch (err) {
      const msg = mapAuthErrorMessage(err);
      if (msg === 'OPERATION_NOT_ALLOWED') {
        setPrtNeedsSetup(true);
      } else {
        setPrtError(msg);
      }
    } finally {
      setPrtBusy(false);
    }
  };

  return (
    <main className="flex-1 py-8 sm:py-10 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5B626D] hover:text-[#0A1F4D] cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
            <span>العودة للرئيسية</span>
          </button>
          <button
            type="button"
            onClick={onOpenLogin}
            className="text-xs sm:text-sm font-semibold text-[#0B57C2] hover:underline cursor-pointer"
          >
            لديك حساب بالفعل؟ سجّل الدخول
          </button>
        </div>

        <div className="text-center space-y-2">
          <h1
            className="font-display font-extrabold text-[#0A1F4D]"
            style={{ fontSize: 'clamp(1.65rem, 3vw, 2.25rem)', textWrap: 'balance' }}
          >
            إنشاء حساب جديد في الماسة
          </h1>
          <p className="text-sm text-[#5B626D] max-w-lg mx-auto">
            اختر نوع حسابك للانضمام، أو ارجع للرئيسية إذا كنت ترغب في طلب خدمة سريعة بدون
            تسجيل.
          </p>
        </div>

        {/* Role switcher */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          {(
            [
              {
                id: 'customer',
                label: 'عميل جديد',
                desc: 'حفظ بياناتك وطلباتك',
                icon: UserCheck,
              },
              {
                id: 'technician',
                label: 'فني جديد',
                desc: 'استقبال التكليفات والعقد',
                icon: Wrench,
              },
              {
                id: 'partner',
                label: 'معرض / تاجر سباكة',
                desc: 'شراكة وإضافة نسبة فوق السعر',
                icon: Store,
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`p-3 sm:p-4 rounded-2xl border text-center transition-all cursor-pointer space-y-1.5 ${
                  active
                    ? 'almasa-hero-surface text-white border-[#0D2F62] shadow-[0_8px_22px_rgba(7, 26, 47,0.16)]'
                    : 'almasa-glass-card text-[#0A1F4D] border-[#D9E4F5] hover:border-[#0B57C2]'
                }`}
              >
                <Icon
                  className={`w-5 h-5 mx-auto ${active ? 'text-[#A7F3D0]' : 'text-[#0B57C2]'}`}
                  aria-hidden="true"
                />
                <div className="font-display font-bold text-xs sm:text-sm">
                  {item.label}
                </div>
                <div
                  className={`hidden sm:block text-[11px] ${
                    active ? 'text-[#E2F5F0]' : 'text-[#5B626D]'
                  }`}
                >
                  {item.desc}
                </div>
              </button>
            );
          })}
        </div>

        {(tab === 'customer' || tab === 'technician') && (
          <button
            type="button"
            onClick={onOpenLogin}
            className="w-full h-11 inline-flex items-center justify-center gap-2 text-sm font-semibold text-[#071A2F] bg-[#F4F8FC] hover:bg-[#E7F0F9] border border-[#CBD5E1] rounded-xl cursor-pointer"
          >
            <span>أو المتابعة بسرعة بحساب Google</span>
          </button>
        )}

        {tab === 'customer' && (
          <section className="almasa-glass-card border border-[#D9E4F5] rounded-2xl p-6 sm:p-8 shadow-[0_6px_24px_rgba(7, 26, 47,0.05)]">
            {custDone ? (
              <div className="text-center space-y-4 py-4">
                <CheckCircle2 className="w-12 h-12 text-[#15803D] mx-auto" strokeWidth={1.6} />
                <h2 className="font-display text-2xl font-extrabold text-[#0A1F4D]">
                  أهلاً بك يا {custDone.name}
                </h2>
                <p className="text-sm text-[#5B626D]">
                  تم إنشاء حسابك بنجاح باسم المستخدم{' '}
                  <strong dir="ltr" className="text-[#0A1F4D]">
                    @{custDone.username}
                  </strong>
                  . يمكنك الآن متابعة كل طلباتك في مكان واحد.
                </p>
                <button
                  type="button"
                  onClick={onOpenCustomerPortal}
                  className="px-6 py-3 text-sm font-bold text-white bg-[#0B57C2] hover:bg-[#0D2F62] rounded-xl cursor-pointer"
                >
                  الدخول إلى حسابي
                </button>
              </div>
            ) : (
              <form onSubmit={(e) => void handleCustomerSubmit(e)} noValidate className="space-y-4">
                {custNeedsSetup && <EmailPasswordSetupBanner />}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="cust-reg-name"
                      className="block text-xs font-medium text-[#5B626D] mb-1.5"
                    >
                      الاسم الكامل
                    </label>
                    <input
                      id="cust-reg-name"
                      type="text"
                      value={custName}
                      onChange={(e) => setCustName(e.target.value)}
                      placeholder="اكتب اسمك"
                      className="w-full h-11 px-3.5 bg-[#F8FAFF] border border-[#D9E4F5] rounded-xl text-sm focus:bg-white focus:border-[#0B57C2]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="cust-reg-phone"
                      className="block text-xs font-medium text-[#5B626D] mb-1.5"
                    >
                      رقم الموبايل / واتساب
                    </label>
                    <input
                      id="cust-reg-phone"
                      type="tel"
                      dir="ltr"
                      value={custPhone}
                      onChange={(e) => setCustPhone(e.target.value)}
                      placeholder="01012345678"
                      className="w-full h-11 px-3.5 bg-[#F8FAFF] border border-[#D9E4F5] rounded-xl text-sm text-right tabular-nums focus:bg-white focus:border-[#0B57C2]"
                    />
                  </div>
                </div>

                <div className="space-y-4">
                  <AreaVillageSelect
                    idPrefix="cust-reg-area"
                    value={custArea}
                    onChange={setCustArea}
                    labelClassName="block text-xs font-medium text-[#5B626D] mb-1.5"
                    selectClassName="w-full min-w-0 h-11 px-3 bg-[#F8FAFF] border border-[#D9E4F5] rounded-xl text-sm cursor-pointer box-border"
                  />
                  <div>
                    <label
                      htmlFor="cust-reg-address"
                      className="block text-xs font-medium text-[#5B626D] mb-1.5"
                    >
                      العنوان المختصر
                    </label>
                    <input
                      id="cust-reg-address"
                      type="text"
                      value={custAddress}
                      onChange={(e) => setCustAddress(e.target.value)}
                      placeholder="الشارع أو الحي"
                      className="w-full h-11 px-3.5 bg-[#F8FAFF] border border-[#D9E4F5] rounded-xl text-sm focus:bg-white focus:border-[#0B57C2]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0]">
                  <div>
                    <label
                      htmlFor="cust-reg-username"
                      className="block text-xs font-semibold text-[#0A1F4D] mb-1.5"
                    >
                      اسم المستخدم للدخول (إنجليزي)
                    </label>
                    <input
                      id="cust-reg-username"
                      type="text"
                      dir="ltr"
                      autoComplete="username"
                      value={custUsername}
                      onChange={(e) => setCustUsername(e.target.value)}
                      placeholder="مثال: karim_ali"
                      className="w-full h-11 px-3.5 bg-white border border-[#D9E4F5] rounded-xl text-sm text-right"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="cust-reg-password"
                      className="block text-xs font-semibold text-[#0A1F4D] mb-1.5"
                    >
                      كلمة المرور (8 أحرف/أرقام على الأقل)
                    </label>
                    <div className="relative">
                      <input
                        id="cust-reg-password"
                        type={custShowPw ? 'text' : 'password'}
                        dir="ltr"
                        autoComplete="new-password"
                        value={custPassword}
                        onChange={(e) => setCustPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full h-11 pr-3.5 pl-10 bg-white border border-[#D9E4F5] rounded-xl text-sm text-right"
                      />
                      <button
                        type="button"
                        aria-label={custShowPw ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                        onClick={() => setCustShowPw((p) => !p)}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B] cursor-pointer"
                      >
                        {custShowPw ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {custError && (
                  <p role="alert" className="text-xs text-[#B91C1C]">
                    {custError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={custBusy}
                  className="w-full h-12 inline-flex items-center justify-center gap-2 text-sm sm:text-base font-bold text-white bg-[#0B57C2] hover:bg-[#0D2F62] rounded-xl cursor-pointer disabled:opacity-60"
                >
                  {custBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{custBusy ? 'جاري إنشاء الحساب...' : 'إنشاء حساب عميل'}</span>
                </button>
              </form>
            )}
          </section>
        )}

        {tab === 'technician' && (
          <div className="-mt-4 -mx-4 sm:-mx-6">
            <TechnicianRegisterPage onOpenPortal={onOpenTechnicianPortal} />
          </div>
        )}

        {tab === 'partner' && (
          <section className="almasa-glass-card border border-[#D9E4F5] rounded-2xl p-6 sm:p-8 shadow-[0_6px_24px_rgba(7, 26, 47,0.05)]">
            {prtDone ? (
              <div className="text-center space-y-5 py-4">
                <CheckCircle2 className="w-12 h-12 text-[#15803D] mx-auto" strokeWidth={1.6} />
                <h2 className="font-display text-2xl font-extrabold text-[#0A1F4D]">
                  تم تسجيل طلب شراكة {prtDone.shopName}
                </h2>
                <p className="text-sm text-[#5B626D] max-w-md mx-auto leading-relaxed">
                  اسم المستخدم الخاص بالمعرض هو{' '}
                  <strong dir="ltr" className="text-[#0A1F4D]">
                    @{prtDone.username}
                  </strong>
                  . طلبك قيد مراجعة الإدارة وبمجرد الاعتماد يمكنك تسجيل المبيعات ومتابعة
                  النسب والموافقات.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={onOpenPartnerPortal}
                    className="px-6 py-3 text-sm font-bold text-white bg-[#0B57C2] hover:bg-[#0D2F62] rounded-xl cursor-pointer"
                  >
                    الدخول لبوابة المعرض
                  </button>
                  <a
                    href={buildWhatsAppDirectUrl(
                      `السلام عليكم إدارة الماسة، سجلت معرض/محل شريك جديد باسم: ${prtDone.shopName} (@${prtDone.username}) - المالك: ${ownerName} - المحافظة: ${prtGov}. أرجو مراجعة الطلب واعتماد الشراكة.`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-6 py-3 text-sm font-bold text-white bg-[#15803D] hover:bg-[#166534] rounded-xl"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>إخطار الإدارة ({WHATSAPP_DISPLAY})</span>
                  </a>
                </div>
              </div>
            ) : (
              <form onSubmit={(e) => void handlePartnerSubmit(e)} noValidate className="space-y-4">
                {prtNeedsSetup && <EmailPasswordSetupBanner />}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="prt-shop-name"
                      className="block text-xs font-medium text-[#5B626D] mb-1.5"
                    >
                      اسم المعرض / محل السباكة
                    </label>
                    <input
                      id="prt-shop-name"
                      type="text"
                      value={shopName}
                      onChange={(e) => setShopName(e.target.value)}
                      placeholder="مثال: معرض النور للأدوات الصحية"
                      className="w-full h-11 px-3.5 bg-[#F8FAFF] border border-[#D9E4F5] rounded-xl text-sm focus:bg-white focus:border-[#0B57C2]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="prt-owner-name"
                      className="block text-xs font-medium text-[#5B626D] mb-1.5"
                    >
                      اسم المالك أو المسؤول
                    </label>
                    <input
                      id="prt-owner-name"
                      type="text"
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder="الاسم الكامل"
                      className="w-full h-11 px-3.5 bg-[#F8FAFF] border border-[#D9E4F5] rounded-xl text-sm focus:bg-white focus:border-[#0B57C2]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="prt-phone"
                      className="block text-xs font-medium text-[#5B626D] mb-1.5"
                    >
                      رقم الموبايل / واتساب
                    </label>
                    <input
                      id="prt-phone"
                      type="tel"
                      dir="ltr"
                      value={prtPhone}
                      onChange={(e) => setPrtPhone(e.target.value)}
                      placeholder="01012345678"
                      className="w-full h-11 px-3.5 bg-[#F8FAFF] border border-[#D9E4F5] rounded-xl text-sm text-right tabular-nums focus:bg-white focus:border-[#0B57C2]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="prt-gov"
                      className="block text-xs font-medium text-[#5B626D] mb-1.5"
                    >
                      المحافظة
                    </label>
                    <select
                      id="prt-gov"
                      value={prtGov}
                      onChange={(e) => setPrtGov(e.target.value as GovernorateOption)}
                      className="w-full h-11 px-3 bg-[#F8FAFF] border border-[#D9E4F5] rounded-xl text-sm cursor-pointer"
                    >
                      {GOVERNORATE_OPTIONS.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="prt-address"
                      className="block text-xs font-medium text-[#5B626D] mb-1.5"
                    >
                      عنوان المعرض بالتفصيل
                    </label>
                    <input
                      id="prt-address"
                      type="text"
                      value={prtAddress}
                      onChange={(e) => setPrtAddress(e.target.value)}
                      placeholder="المدينة والشارع"
                      className="w-full h-11 px-3.5 bg-[#F8FAFF] border border-[#D9E4F5] rounded-xl text-sm focus:bg-white focus:border-[#0B57C2]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="prt-reg-no"
                      className="block text-xs font-medium text-[#5B626D] mb-1.5"
                    >
                      السجل التجاري (اختياري)
                    </label>
                    <input
                      id="prt-reg-no"
                      type="text"
                      dir="ltr"
                      value={commercialReg}
                      onChange={(e) => setCommercialReg(e.target.value)}
                      placeholder="رقم السجل التجاري"
                      className="w-full h-11 px-3.5 bg-[#F8FAFF] border border-[#D9E4F5] rounded-xl text-sm text-right tabular-nums focus:bg-white focus:border-[#0B57C2]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0]">
                  <div>
                    <label
                      htmlFor="prt-username"
                      className="block text-xs font-semibold text-[#0A1F4D] mb-1.5"
                    >
                      اسم المستخدم للدخول (إنجليزي)
                    </label>
                    <input
                      id="prt-username"
                      type="text"
                      dir="ltr"
                      autoComplete="username"
                      value={prtUsername}
                      onChange={(e) => setPrtUsername(e.target.value)}
                      placeholder="مثال: elnour_shop"
                      className="w-full h-11 px-3.5 bg-white border border-[#D9E4F5] rounded-xl text-sm text-right"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="prt-password"
                      className="block text-xs font-semibold text-[#0A1F4D] mb-1.5"
                    >
                      كلمة المرور (8 أحرف/أرقام على الأقل)
                    </label>
                    <div className="relative">
                      <input
                        id="prt-password"
                        type={prtShowPw ? 'text' : 'password'}
                        dir="ltr"
                        autoComplete="new-password"
                        value={prtPassword}
                        onChange={(e) => setPrtPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full h-11 pr-3.5 pl-10 bg-white border border-[#D9E4F5] rounded-xl text-sm text-right"
                      />
                      <button
                        type="button"
                        aria-label={prtShowPw ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                        onClick={() => setPrtShowPw((p) => !p)}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B] cursor-pointer"
                      >
                        {prtShowPw ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#F8FAFF] border border-[#D9E4F5] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-bold text-[#0A1F4D]">
                      اتفاقية الشراكة (تُضاف نسبة {DEFAULT_PARTNER_COMMISSION_RATE}% فوق سعر المعرض دون خصم من سعره)
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowPartnerContract(true)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B57C2] hover:underline cursor-pointer"
                    >
                      <FileText className="w-4 h-4" aria-hidden="true" />
                      <span>قراءة الاتفاقية كاملة</span>
                    </button>
                  </div>

                  <label className="flex items-start gap-2.5 text-xs sm:text-sm text-[#334155] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={prtAccepted}
                      onChange={(e) => setPrtAccepted(e.target.checked)}
                      className="w-4 h-4 mt-0.5 accent-[#0B57C2]"
                    />
                    <span>
                      أوافق على بنود اتفاقية الشراكة وتوريد الخامات مع شركة الماسة، وأقرّ
                      بتسجيل كل عملية بيع عبر البوابة لموافقة الإدارة.
                    </span>
                  </label>
                </div>

                {prtError && (
                  <p role="alert" className="text-xs text-[#B91C1C]">
                    {prtError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={prtBusy}
                  className="w-full h-12 inline-flex items-center justify-center gap-2 text-sm sm:text-base font-bold text-white bg-[#0B57C2] hover:bg-[#0D2F62] rounded-xl cursor-pointer disabled:opacity-60"
                >
                  {prtBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {prtBusy
                      ? 'جاري إرسال طلب الشراكة...'
                      : 'تسجيل المعرض / التاجر والموافقة على الاتفاقية'}
                  </span>
                </button>
              </form>
            )}
          </section>
        )}
      </div>

      <PartnerContractModal
        isOpen={showPartnerContract}
        party={{
          shopName: shopName.trim(),
          ownerName: ownerName.trim(),
          phone: prtPhone.trim(),
          address: prtAddress.trim(),
          governorate: prtGov,
          commercialReg: commercialReg.trim(),
          commissionRate: DEFAULT_PARTNER_COMMISSION_RATE,
        }}
        onClose={() => setShowPartnerContract(false)}
      />
    </main>
  );
}
