import { useState } from 'react';
import { Calculator, Menu, MessageCircle, X } from 'lucide-react';
import { AppView } from '../data/services';
import { buildWhatsAppDirectUrl } from '../services/requestsApi';

interface NavbarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
}

export function Navbar({ activeView, onNavigate }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const go = (view: AppView) => {
    setMobileOpen(false);
    onNavigate(view);
  };

  const linkClass = (isActive: boolean) =>
    `inline-flex items-center gap-1.5 py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
      isActive
        ? 'text-[#0B192C] underline underline-offset-8 decoration-[#0369A1] decoration-2'
        : 'text-[#526071] hover:text-[#0B192C]'
    }`;

  return (
    <header className="no-print sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-[#E2E8F0]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
        <button
          type="button"
          onClick={() => go('booking')}
          className="font-display text-lg font-extrabold tracking-tight text-[#0B192C] whitespace-nowrap shrink-0 cursor-pointer"
        >
          الماسة للخدمات الفنية
        </button>

        <nav
          aria-label="التنقل الرئيسي"
          className="hidden md:flex items-center gap-5"
        >
          <button
            type="button"
            onClick={() => go('booking')}
            className={linkClass(activeView === 'booking')}
          >
            تسجيل طلب
          </button>

          <button
            type="button"
            onClick={() => go('calculator')}
            className={linkClass(activeView === 'calculator')}
          >
            <Calculator className="w-4 h-4 text-[#0369A1]" aria-hidden="true" />
            <span>الحاسبة</span>
          </button>

          <button
            type="button"
            onClick={() => go('track')}
            className={linkClass(activeView === 'track')}
          >
            متابعة الطلب
          </button>

          <button
            type="button"
            onClick={() => go('technician_portal')}
            className={linkClass(
              activeView === 'technician_portal' ||
                activeView === 'technician_register'
            )}
          >
            بوابة الفني
          </button>

          <button
            type="button"
            onClick={() => go('admin')}
            className={linkClass(activeView === 'admin')}
          >
            الإدارة
          </button>
        </nav>

        <div className="hidden md:flex items-center shrink-0">
          <a
            href={buildWhatsAppDirectUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <MessageCircle className="w-4 h-4" aria-hidden="true" />
            <span>واتساب</span>
          </a>
        </div>

        <div className="md:hidden flex items-center gap-1 shrink-0">
          <button
            type="button"
            aria-label="حاسبة التأسيس والتشطيب"
            onClick={() => go('calculator')}
            className={`inline-flex items-center justify-center w-11 h-11 rounded-lg transition-colors cursor-pointer ${
              activeView === 'calculator'
                ? 'bg-[#EFF6FF] text-[#0369A1]'
                : 'text-[#0B192C] hover:bg-[#F1F5F9]'
            }`}
          >
            <Calculator className="w-5 h-5" />
          </button>
          <button
            type="button"
            aria-label={mobileOpen ? 'إغلاق القائمة' : 'فتح القائمة'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex items-center justify-center w-11 h-11 rounded-lg text-[#0B192C] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-[#E2E8F0] bg-white px-4 py-3 space-y-1">
          {(
            [
              { id: 'booking', label: 'تسجيل طلب خدمة' },
              { id: 'calculator', label: 'حاسبة التأسيس والتشطيب' },
              { id: 'track', label: 'متابعة حالة الطلب وتقييم الفني' },
              { id: 'technician_portal', label: 'دخول بوابة الفنيين' },
              { id: 'technician_register', label: 'تسجيل فني جديد وعقد العمل' },
              { id: 'admin', label: 'لوحة الإدارة والمشرفين' },
            ] as { id: AppView; label: string }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => go(item.id)}
              className={`w-full text-right px-3 py-3 text-base font-medium rounded-lg cursor-pointer ${
                activeView === item.id
                  ? 'bg-[#EFF6FF] text-[#0369A1]'
                  : 'text-[#0B192C] hover:bg-[#F7F8FA]'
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
              <span>مراسلة واتساب الآن</span>
            </a>
          </div>
        </div>
      )}
    </header>
  );
}
