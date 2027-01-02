export const ALMASA_LOGO_SRC = '/assets/aistudio/___________________________1c54099b.png';

interface BrandLogoProps {
  variant?: 'light' | 'dark';
  size?: 'sm' | 'md' | 'lg';
  showSubtitle?: boolean;
}

export function BrandLogo({
  variant = 'dark',
  size = 'md',
  showSubtitle = false,
}: BrandLogoProps) {
  const iconClass =
    size === 'lg'
      ? 'w-12 h-12 rounded-2xl'
      : size === 'sm'
        ? 'w-9 h-9 rounded-xl'
        : 'w-10 h-10 rounded-xl';
  const titleSize =
    size === 'lg'
      ? 'text-2xl sm:text-3xl'
      : size === 'sm'
        ? 'text-base'
        : 'text-lg sm:text-xl';

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <img
        src={ALMASA_LOGO_SRC}
        alt="شعار الماسة"
        className={`${iconClass} shrink-0 object-cover bg-white ${
          variant === 'light'
            ? 'ring-2 ring-white/45 shadow-[0_6px_18px_rgba(7,30,69,0.28)]'
            : 'ring-1 ring-[#D7E2EE] shadow-[0_4px_12px_rgba(10,88,202,0.18)]'
        }`}
      />

      <span className="flex flex-col leading-none text-right">
        <span
          className={`font-display font-extrabold tracking-tight ${titleSize} ${
            variant === 'light' ? 'almasa-brand-gradient-light' : 'almasa-brand-gradient'
          }`}
        >
          الماسـة
        </span>
        {showSubtitle && (
          <span
            className={`text-[11px] font-medium mt-1 ${
              variant === 'light' ? 'text-[#DBEAFE]' : 'text-[#475B75]'
            }`}
          >
            للخدمات الفنية وشبكة الشركاء
          </span>
        )}
      </span>
    </span>
  );
}
