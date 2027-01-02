import {
  AppView,
  PHONE_HREF,
  PHONE_SECONDARY_DISPLAY,
  PHONE_SECONDARY_HREF,
  WHATSAPP_DISPLAY,
} from '../data/services';
import { BrandLogo } from './BrandLogo';

interface FooterProps {
  onNavigate: (view: AppView) => void;
  onOpenRequests: () => void;
}

export function Footer({ onNavigate, onOpenRequests }: FooterProps) {
  return (
    <footer className="no-print bg-[#F8FAFF]/85 backdrop-blur-sm border-t border-[#D6E2F4]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#525963]">
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2">
          <BrandLogo size="sm" variant="dark" />
          <span aria-hidden="true">·</span>
          <span>الغربية والدقهلية</span>
          <span aria-hidden="true">·</span>
          <a href={PHONE_HREF} className="hover:text-[#0A1F4D] tabular-nums" dir="ltr">
            {WHATSAPP_DISPLAY}
          </a>
          <span aria-hidden="true">·</span>
          <a
            href={PHONE_SECONDARY_HREF}
            className="hover:text-[#0A1F4D] tabular-nums"
            dir="ltr"
          >
            {PHONE_SECONDARY_DISPLAY}
          </a>
        </div>

        <nav className="flex flex-wrap items-center justify-center gap-4">
          <a href="/privacy.html" className="hover:text-[#0A1F4D]">سياسة الخصوصية</a>
          <a href="/delete-account.html" className="hover:text-[#0A1F4D]">حذف الحساب</a>
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="hover:text-[#0A1F4D] cursor-pointer"
          >
            الرئيسية
          </button>
          <button
            type="button"
            onClick={() => onNavigate('store')}
            className="hover:text-[#0A1F4D] cursor-pointer"
          >
            معرض التجار
          </button>
          <button
            type="button"
            onClick={() => onNavigate('booking')}
            className="hover:text-[#0A1F4D] cursor-pointer"
          >
            طلب خدمة
          </button>
          <button
            type="button"
            onClick={() => onNavigate('calculator')}
            className="hover:text-[#0A1F4D] cursor-pointer"
          >
            الحاسبة
          </button>
          <button
            type="button"
            onClick={() => onNavigate('track')}
            className="hover:text-[#0A1F4D] cursor-pointer"
          >
            متابعة الطلب
          </button>
          <button
            type="button"
            onClick={() => onNavigate('register')}
            className="hover:text-[#0A1F4D] cursor-pointer"
          >
            تسجيل جديد
          </button>
          <button
            type="button"
            onClick={() => onNavigate('login')}
            className="hover:text-[#0A1F4D] cursor-pointer"
          >
            دخول
          </button>
          <button
            type="button"
            onClick={onOpenRequests}
            className="hover:text-[#0A1F4D] cursor-pointer"
          >
            طلباتي
          </button>
        </nav>
      </div>
    </footer>
  );
}
