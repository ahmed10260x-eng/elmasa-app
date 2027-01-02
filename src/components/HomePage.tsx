import { lazy, Suspense, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Calculator,
  LogIn,
  Phone,
  Search,
  ShieldCheck,
  Store,
  Tag,
  UserPlus,
  Wrench,
} from 'lucide-react';
import {
  PHONE_HREF,
  PHONE_SECONDARY_DISPLAY,
  PHONE_SECONDARY_HREF,
  SERVICE_COVERAGE_SHORT,
  ServiceRequest,
  WHATSAPP_DISPLAY,
} from '../data/services';
import { BrandLogo } from './BrandLogo';
import { PWAInstallButton } from './PWAInstallButton';

const PricesAndWarrantyModal = lazy(() =>
  import('./PricesAndWarrantyModal').then((m) => ({ default: m.PricesAndWarrantyModal }))
);
const AIBookingAssistantModal = lazy(() =>
  import('./AIBookingAssistantModal').then((m) => ({ default: m.AIBookingAssistantModal }))
);

interface HomePageProps {
  onOpenBooking: () => void;
  onOpenStore: () => void;
  onOpenLogin: () => void;
  onOpenRegister: (tab?: 'customer' | 'technician' | 'partner') => void;
  onOpenCalculator: () => void;
  onOpenTrack: () => void;
  onTrackOrder?: (referenceCode: string) => void;
  onOrderCreated?: (order: ServiceRequest) => void;
  showStorefront?: boolean;
}

export function HomePage({
  onOpenBooking,
  onOpenStore,
  onOpenLogin,
  onOpenRegister,
  onOpenCalculator,
  onOpenTrack,
  onTrackOrder,
  onOrderCreated,
  showStorefront = true,
}: HomePageProps) {
  const [infoModalTab, setInfoModalTab] = useState<'prices' | 'warranty' | null>(null);
  const [aiModalOpen, setAiModalOpen] = useState<boolean>(() => {
    try {
      return new URLSearchParams(window.location.search).get('ai') === '1';
    } catch {
      return false;
    }
  });

  return (
    <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-8 sm:py-10">
      <div className="w-full max-w-2xl mx-auto space-y-5">
        {/* Clean compact hero card */}
        <section className="almasa-hero-surface rounded-3xl px-6 py-7 sm:px-10 sm:py-9 text-center text-white shadow-[0_18px_40px_rgba(7,30,69,0.16)] space-y-4">
          <div className="flex justify-center">
            <BrandLogo variant="light" size="lg" showSubtitle />
          </div>

          <h1
            className="font-display font-extrabold text-white leading-snug"
            style={{ fontSize: 'clamp(1.45rem, 3vw, 2.1rem)', textWrap: 'balance' }}
          >
            اختر الصفحة التي تريد الدخول إليها
          </h1>

          <p className="text-xs sm:text-sm text-[#DBEAFE]">
            {SERVICE_COVERAGE_SHORT}
          </p>

          <div className="pt-1 flex flex-col sm:flex-row items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onOpenBooking}
              className="w-full sm:w-auto min-w-[220px] h-12 px-6 inline-flex items-center justify-center gap-2 text-sm font-bold text-[#0B2545] bg-white hover:bg-[#EFF6FF] rounded-xl transition-colors cursor-pointer"
            >
              <Wrench className="w-4 h-4 text-[#0A58CA]" aria-hidden="true" />
              <span>طلب خدمة بدون تسجيل</span>
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            </button>

            {showStorefront && (
              <button
                type="button"
                onClick={onOpenStore}
                className="w-full sm:w-auto min-w-[180px] h-12 px-6 inline-flex items-center justify-center gap-2 text-sm font-bold text-white bg-[#0A58CA] hover:bg-[#084298] border border-white/25 rounded-xl transition-colors cursor-pointer"
              >
                <Store className="w-4 h-4" aria-hidden="true" />
                <span>معرض التجار</span>
              </button>
            )}
          </div>

          <div className="pt-0.5 flex justify-center">
            <button
              type="button"
              onClick={() => setAiModalOpen(true)}
              className="w-full sm:w-auto min-w-[260px] h-11 px-5 inline-flex items-center justify-center gap-2 text-xs sm:text-sm font-bold text-white bg-white/15 hover:bg-white/25 border border-white/30 rounded-xl transition-colors cursor-pointer"
            >
              <Bot className="w-4 h-4" aria-hidden="true" />
              <span>احجز بالمحادثة مع المساعد الذكي (AI)</span>
            </button>
          </div>
        </section>

        {/* Clean 2x2 page tiles */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <button
            type="button"
            onClick={onOpenLogin}
            className="almasa-glass-card group p-4 sm:p-5 rounded-2xl border border-[#CFDAE8] hover:border-[#0A58CA] text-right transition-colors cursor-pointer flex items-center gap-3 sm:gap-4"
          >
            <div className="w-11 h-11 rounded-xl bg-[#0B2545] text-white flex items-center justify-center shrink-0">
              <LogIn className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-sm sm:text-base text-[#0B2545]">
                تسجيل الدخول
              </div>
              <div className="text-[11px] sm:text-xs text-[#475B75] truncate">
                إدارة · فني · معرض · عميل
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onOpenRegister('customer')}
            className="almasa-glass-card group p-4 sm:p-5 rounded-2xl border border-[#CFDAE8] hover:border-[#B45309] text-right transition-colors cursor-pointer flex items-center gap-3 sm:gap-4"
          >
            <div className="w-11 h-11 rounded-xl bg-[#FEF3C7] text-[#B45309] flex items-center justify-center shrink-0">
              <UserPlus className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-sm sm:text-base text-[#0B2545]">
                تسجيل جديد
              </div>
              <div className="text-[11px] sm:text-xs text-[#475B75] truncate">
                عميل · فني · معرض سباكة
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenCalculator}
            className="almasa-glass-card group p-4 sm:p-5 rounded-2xl border border-[#CFDAE8] hover:border-[#0A58CA] text-right transition-colors cursor-pointer flex items-center gap-3 sm:gap-4"
          >
            <div className="w-11 h-11 rounded-xl bg-[#DBEAFE] text-[#0A58CA] flex items-center justify-center shrink-0">
              <Calculator className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-sm sm:text-base text-[#0B2545]">
                حاسبة التكلفة
              </div>
              <div className="text-[11px] sm:text-xs text-[#475B75] truncate">
                تأسيس وتشطيب فقط
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenTrack}
            className="almasa-glass-card group p-4 sm:p-5 rounded-2xl border border-[#CFDAE8] hover:border-[#0A58CA] text-right transition-colors cursor-pointer flex items-center gap-3 sm:gap-4"
          >
            <div className="w-11 h-11 rounded-xl bg-[#E7F3EE] text-[#0D3B82] flex items-center justify-center shrink-0">
              <Search className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-sm sm:text-base text-[#0B2545]">
                متابعة الطلب
              </div>
              <div className="text-[11px] sm:text-xs text-[#475B75] truncate">
                العروض والتقييمات
              </div>
            </div>
          </button>
        </div>

        {/* Minimal contact & install line */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1 text-xs sm:text-sm text-[#475B75]">
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
            <a
              href={PHONE_HREF}
              className="inline-flex items-center gap-1.5 font-medium text-[#0B2545] hover:text-[#0A58CA] tabular-nums"
            >
              <Phone className="w-3.5 h-3.5" aria-hidden="true" />
              <span dir="ltr">{WHATSAPP_DISPLAY}</span>
            </a>
            <span aria-hidden="true" className="text-[#CBC7BE]">
              ·
            </span>
            <a
              href={PHONE_SECONDARY_HREF}
              className="inline-flex items-center gap-1.5 font-medium text-[#0B2545] hover:text-[#0A58CA] tabular-nums"
            >
              <Phone className="w-3.5 h-3.5" aria-hidden="true" />
              <span dir="ltr">{PHONE_SECONDARY_DISPLAY}</span>
            </a>
          </div>
          <PWAInstallButton variant="hero" />
        </div>

        {/* Price list & written warranty quick access */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setInfoModalTab('prices')}
            className="almasa-glass-card px-4 py-3 rounded-2xl border border-[#CFDAE8] hover:border-[#0A58CA] text-right transition-colors cursor-pointer flex items-center gap-3"
          >
            <div className="w-9 h-9 rounded-xl bg-[#EFF6FF] text-[#0A58CA] flex items-center justify-center shrink-0">
              <Tag className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-xs sm:text-sm text-[#0B2545]">
                قائمة أسعار الأعطال (من ـ إلى)
              </div>
              <div className="text-[11px] text-[#475B75] truncate">
                شفافية كاملة قبل التنفيذ
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setInfoModalTab('warranty')}
            className="almasa-glass-card px-4 py-3 rounded-2xl border border-[#CFDAE8] hover:border-[#0A58CA] text-right transition-colors cursor-pointer flex items-center gap-3"
          >
            <div className="w-9 h-9 rounded-xl bg-[#ECFDF5] text-[#047857] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-xs sm:text-sm text-[#0B2545]">
                الضمان المكتوب
              </div>
              <div className="text-[11px] text-[#475B75] truncate">
                سياسة الضمان وشهادة مكتوبة
              </div>
            </div>
          </button>
        </div>
      </div>

      {infoModalTab !== null && (
        <Suspense fallback={null}>
          <PricesAndWarrantyModal
            isOpen
            initialTab={infoModalTab}
            onClose={() => setInfoModalTab(null)}
            onBookService={onOpenBooking}
          />
        </Suspense>
      )}
      {aiModalOpen && (
        <Suspense fallback={null}>
          <AIBookingAssistantModal
            isOpen
            onClose={() => {
              setAiModalOpen(false);
              try {
                const url = new URL(window.location.href);
                if (url.searchParams.has('ai')) {
                  url.searchParams.delete('ai');
                  window.history.replaceState({}, '', url.pathname + url.search + url.hash);
                }
              } catch {
                // ignore URL errors
              }
            }}
            onOrderCreated={(order) => onOrderCreated?.(order)}
            onTrackOrder={(code) => (onTrackOrder ? onTrackOrder(code) : onOpenTrack())}
            onOpenRegularBooking={onOpenBooking}
          />
        </Suspense>
      )}
    </main>
  );
}
