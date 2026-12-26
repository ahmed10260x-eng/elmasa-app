import {
  ArrowLeft,
  Calculator,
  LogIn,
  Phone,
  Search,
  Store,
  UserPlus,
  Wrench,
} from 'lucide-react';
import {
  PHONE_HREF,
  PHONE_SECONDARY_DISPLAY,
  PHONE_SECONDARY_HREF,
  SERVICE_COVERAGE_SHORT,
  WHATSAPP_DISPLAY,
} from '../data/services';
import { BrandLogo } from './BrandLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface HomePageProps {
  onOpenBooking: () => void;
  onOpenStore: () => void;
  onOpenLogin: () => void;
  onOpenRegister: (tab?: 'customer' | 'technician' | 'partner') => void;
  onOpenCalculator: () => void;
  onOpenTrack: () => void;
}

export function HomePage({
  onOpenBooking,
  onOpenStore,
  onOpenLogin,
  onOpenRegister,
  onOpenCalculator,
  onOpenTrack,
}: HomePageProps) {
  return (
    <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-8 sm:py-10">
      <div className="w-full max-w-2xl mx-auto space-y-5">
        {/* Clean compact hero card */}
        <section className="almasa-hero-surface rounded-3xl px-6 py-7 sm:px-10 sm:py-9 text-center text-white shadow-[0_18px_40px_rgba(7, 26, 66,0.16)] space-y-4">
          <div className="flex justify-center">
            <BrandLogo variant="light" size="lg" showSubtitle />
          </div>

          <h1
            className="font-display font-extrabold text-white leading-snug"
            style={{ fontSize: 'clamp(1.45rem, 3vw, 2.1rem)', textWrap: 'balance' }}
          >
            اختر الصفحة التي تريد الدخول إليها
          </h1>

          <p className="text-xs sm:text-sm text-[#CCDFFB]">
            {SERVICE_COVERAGE_SHORT}
          </p>

          <div className="pt-1 flex flex-col sm:flex-row items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onOpenBooking}
              className="w-full sm:w-auto min-w-[220px] h-12 px-6 inline-flex items-center justify-center gap-2 text-sm font-bold text-[#0A1F4D] bg-white hover:bg-[#F0F5FD] rounded-xl transition-colors cursor-pointer"
            >
              <Wrench className="w-4 h-4 text-[#0B57C2]" aria-hidden="true" />
              <span>طلب خدمة بدون تسجيل</span>
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onOpenStore}
              className="w-full sm:w-auto min-w-[180px] h-12 px-6 inline-flex items-center justify-center gap-2 text-sm font-bold text-white bg-[#0B57C2] hover:bg-[#0D2F62] border border-white/25 rounded-xl transition-colors cursor-pointer"
            >
              <Store className="w-4 h-4" aria-hidden="true" />
              <span>معرض التجار</span>
            </button>
          </div>
        </section>

        {/* Clean 2x2 page tiles */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <button
            type="button"
            onClick={onOpenLogin}
            className="almasa-glass-card group p-4 sm:p-5 rounded-2xl border border-[#D6E2F4] hover:border-[#0B57C2] text-right transition-colors cursor-pointer flex items-center gap-3 sm:gap-4"
          >
            <div className="w-11 h-11 rounded-xl bg-[#0A1F4D] text-white flex items-center justify-center shrink-0">
              <LogIn className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-sm sm:text-base text-[#0A1F4D]">
                تسجيل الدخول
              </div>
              <div className="text-[11px] sm:text-xs text-[#525963] truncate">
                إدارة · فني · معرض · عميل
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onOpenRegister('customer')}
            className="almasa-glass-card group p-4 sm:p-5 rounded-2xl border border-[#D6E2F4] hover:border-[#B45309] text-right transition-colors cursor-pointer flex items-center gap-3 sm:gap-4"
          >
            <div className="w-11 h-11 rounded-xl bg-[#FEF3C7] text-[#B45309] flex items-center justify-center shrink-0">
              <UserPlus className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-sm sm:text-base text-[#0A1F4D]">
                تسجيل جديد
              </div>
              <div className="text-[11px] sm:text-xs text-[#525963] truncate">
                عميل · فني · معرض سباكة
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenCalculator}
            className="almasa-glass-card group p-4 sm:p-5 rounded-2xl border border-[#D6E2F4] hover:border-[#0B57C2] text-right transition-colors cursor-pointer flex items-center gap-3 sm:gap-4"
          >
            <div className="w-11 h-11 rounded-xl bg-[#CCDFFB] text-[#0B57C2] flex items-center justify-center shrink-0">
              <Calculator className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-sm sm:text-base text-[#0A1F4D]">
                حاسبة التكلفة
              </div>
              <div className="text-[11px] sm:text-xs text-[#525963] truncate">
                تأسيس وتشطيب فقط
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenTrack}
            className="almasa-glass-card group p-4 sm:p-5 rounded-2xl border border-[#D6E2F4] hover:border-[#0B57C2] text-right transition-colors cursor-pointer flex items-center gap-3 sm:gap-4"
          >
            <div className="w-11 h-11 rounded-xl bg-[#E7F3EE] text-[#0B3580] flex items-center justify-center shrink-0">
              <Search className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-sm sm:text-base text-[#0A1F4D]">
                متابعة الطلب
              </div>
              <div className="text-[11px] sm:text-xs text-[#525963] truncate">
                العروض والتقييمات
              </div>
            </div>
          </button>
        </div>

        {/* Minimal contact & install line */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1 text-xs sm:text-sm text-[#525963]">
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
            <a
              href={PHONE_HREF}
              className="inline-flex items-center gap-1.5 font-medium text-[#0A1F4D] hover:text-[#0B57C2] tabular-nums"
            >
              <Phone className="w-3.5 h-3.5" aria-hidden="true" />
              <span dir="ltr">{WHATSAPP_DISPLAY}</span>
            </a>
            <span aria-hidden="true" className="text-[#CBC7BE]">
              ·
            </span>
            <a
              href={PHONE_SECONDARY_HREF}
              className="inline-flex items-center gap-1.5 font-medium text-[#0A1F4D] hover:text-[#0B57C2] tabular-nums"
            >
              <Phone className="w-3.5 h-3.5" aria-hidden="true" />
              <span dir="ltr">{PHONE_SECONDARY_DISPLAY}</span>
            </a>
          </div>
          <PWAInstallButton variant="hero" />
        </div>
      </div>
    </main>
  );
}
