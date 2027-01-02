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
  const iconDim = size === 'lg' ? 96 : size === 'sm' ? 40 : 56;
  const titleSize =
    size === 'lg'
      ? 'text-2xl sm:text-3xl'
      : size === 'sm'
        ? 'text-base'
        : 'text-lg sm:text-xl';

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <img
        src="/logo.png"
        alt=""
        width={iconDim}
        height={iconDim}
        className="shrink-0"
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
              variant === 'light' ? 'text-[#CCDFFB]' : 'text-[#525963]'
            }`}
          >
            للخدمات الفنية وشبكة الشركاء
          </span>
        )}
      </span>
    </span>
  );
}
