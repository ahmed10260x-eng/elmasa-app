import {
  AppView,
  PHONE_HREF,
  PHONE_SECONDARY_DISPLAY,
  PHONE_SECONDARY_HREF,
  WHATSAPP_DISPLAY,
} from '../data/services';

interface FooterProps {
  onNavigate: (view: AppView) => void;
  onOpenRequests: () => void;
}

export function Footer({ onNavigate, onOpenRequests }: FooterProps) {
  return (
    <footer className="no-print bg-white border-t border-[#E2E8F0]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#526071]">
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
          <span className="font-display font-bold text-[#0B192C]">
            الماسة للخدمات الفنية
          </span>
          <span aria-hidden="true">·</span>
          <span>الغربية والدقهلية</span>
          <span aria-hidden="true">·</span>
          <a href={PHONE_HREF} className="hover:text-[#0B192C] tabular-nums" dir="ltr">
            {WHATSAPP_DISPLAY}
          </a>
          <span aria-hidden="true">·</span>
          <a
            href={PHONE_SECONDARY_HREF}
            className="hover:text-[#0B192C] tabular-nums"
            dir="ltr"
          >
            {PHONE_SECONDARY_DISPLAY}
          </a>
        </div>

        <nav className="flex flex-wrap items-center justify-center gap-4">
          <button
            type="button"
            onClick={() => onNavigate('booking')}
            className="hover:text-[#0B192C] cursor-pointer"
          >
            تسجيل طلب
          </button>
          <button
            type="button"
            onClick={() => onNavigate('calculator')}
            className="hover:text-[#0B192C] cursor-pointer"
          >
            الحاسبة
          </button>
          <button
            type="button"
            onClick={() => onNavigate('track')}
            className="hover:text-[#0B192C] cursor-pointer"
          >
            متابعة الطلب
          </button>
          <button
            type="button"
            onClick={() => onNavigate('technician_portal')}
            className="hover:text-[#0B192C] cursor-pointer"
          >
            بوابة الفني
          </button>
          <button
            type="button"
            onClick={() => onNavigate('technician_register')}
            className="hover:text-[#0B192C] cursor-pointer"
          >
            تسجيل فني
          </button>
          <button
            type="button"
            onClick={onOpenRequests}
            className="hover:text-[#0B192C] cursor-pointer"
          >
            طلباتي
          </button>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className="hover:text-[#0B192C] cursor-pointer"
          >
            الإدارة
          </button>
        </nav>
      </div>
    </footer>
  );
}
