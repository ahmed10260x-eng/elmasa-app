import { useState } from 'react';
import {
  LogIn,
  Menu,
  MessageCircle,
  UserCircle2,
  X,
} from 'lucide-react';
import { AppView, ResolvedUserRole } from '../data/services';
import { buildWhatsAppDirectUrl } from '../services/requestsApi';
import { BrandLogo } from './BrandLogo';

interface NavbarProps {
  activeView: AppView;
  currentRole: ResolvedUserRole | null;
  onNavigate: (view: AppView) => void;
  onOpenMyPortal: () => void;
  showStorefront?: boolean;
}

export function Navbar({
  activeView,
  currentRole,
  onNavigate,
  onOpenMyPortal,
  showStorefront = true,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const go = (view: AppView) => {
    setMobileOpen(false);
    onNavigate(view);
  };

  const goPortal = () => {
    setMobileOpen(false);
    onOpenMyPortal();
  };

  const linkClass = (isActive: boolean) =>
    `inline-flex items-center py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
      isActive
        ? 'text-[#0B2545] underline underline-offset-8 decoration-[#0A58CA] decoration-2'
        : 'text-[#475B75] hover:text-[#0B2545]'
    }`;

  const roleLabel =
    currentRole?.kind === 'admin'
      ? 'لوحة الإدارة'
      : currentRole?.kind === 'technician'
        ? 'بوابة الفني'
        : currentRole?.kind === 'partner'
          ? 'بوابة المعرض'
          : currentRole?.kind === 'customer'
            ? 'حسابي'
            : 'تسجيل الدخول';

  return (
    <header className="no-print sticky top-0 z-40 bg-[#F6F9FD]/90 backdrop-blur-md border-b border-[#CFDAE8]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-6">
        <button
          type="button"
          onClick={() => go('home')}
          className="whitespace-nowrap shrink-0 cursor-pointer"
        >
          <BrandLogo size="sm" variant="dark" />
        </button>

        <nav
          aria-label="التنقل الرئيسي"
          className="hidden md:flex items-center gap-6"
        >
          <button
            type="button"
            onClick={() => go('home')}
            className={linkClass(activeView === 'home')}
          >
            الرئيسية
          </button>

          {showStorefront && (
            <button
              type="button"
              onClick={() => go('store')}
              className={linkClass(activeView === 'store')}
            >
              معرض التجار
            </button>
          )}

          <button
            type="button"
            onClick={() => go('booking')}
            className={linkClass(activeView === 'booking')}
          >
            طلب خدمة
          </button>

          <button
            type="button"
            onClick={() => go('calculator')}
            className={linkClass(activeView === 'calculator')}
          >
            الحاسبة
          </button>

          <button
            type="button"
            onClick={() => go('track')}
            className={linkClass(activeView === 'track')}
          >
            متابعة الطلب
          </button>
        </nav>

        <div className="hidden md:flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={currentRole ? goPortal : () => go('login')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0B2545] hover:bg-[#0C3473] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {currentRole ? (
              <UserCircle2 className="w-4 h-4" aria-hidden="true" />
            ) : (
              <LogIn className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{roleLabel}</span>
          </button>
        </div>

        <div className="md:hidden flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            aria-label={currentRole ? roleLabel : 'تسجيل الدخول'}
            onClick={currentRole ? goPortal : () => go('login')}
            className="inline-flex items-center justify-center px-3 h-9 text-xs font-semibold text-white bg-[#0B2545] rounded-lg cursor-pointer whitespace-nowrap"
          >
            {currentRole ? roleLabel : 'دخول'}
          </button>
          <button
            type="button"
            aria-label={mobileOpen ? 'إغلاق القائمة' : 'فتح القائمة'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex items-center justify-center w-10 h-10 rounded-lg text-[#0B2545] hover:bg-[#EAE7DF] transition-colors cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-[#CFDAE8] bg-[#F6F9FD] px-4 py-3 space-y-1 shadow-lg">
          {(
            [
              { id: 'home', label: 'الرئيسية' },
              ...(showStorefront
                ? [{ id: 'store' as AppView, label: 'معرض التجار والأصناف' }]
                : []),
              { id: 'booking', label: 'طلب خدمة بدون تسجيل' },
              { id: 'calculator', label: 'حاسبة التأسيس والتشطيب' },
              { id: 'track', label: 'متابعة الطلب والعروض والتقييم' },
              { id: 'register', label: 'تسجيل جديد (عميل · فني · معرض)' },
            ] as { id: AppView; label: string }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => go(item.id)}
              className={`w-full text-right px-3 py-3 text-base font-medium rounded-lg cursor-pointer ${
                activeView === item.id
                  ? 'bg-[#DBEAFE] text-[#0D3B82]'
                  : 'text-[#0B2545] hover:bg-[#EFECE4]'
              }`}
            >
              {item.label}
            </button>
          ))}
          <div className="pt-2">
            <a
              href={buildWhatsAppDirectUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg"
            >
              <MessageCircle className="w-4 h-4" aria-hidden="true" />
              <span>مراسلة واتساب</span>
            </a>
          </div>
        </div>
      )}
    </header>
  );
}
