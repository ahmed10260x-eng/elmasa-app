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
  const iconDim = size === 'lg' ? 48 : size === 'sm' ? 32 : 38;
  const titleSize =
    size === 'lg'
      ? 'text-2xl sm:text-3xl'
      : size === 'sm'
        ? 'text-base'
        : 'text-lg sm:text-xl';

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={iconDim}
        height={iconDim}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0 drop-shadow-[0_4px_12px_rgba(15,118,110,0.24)]"
      >
        <defs>
          <linearGradient id="alm-bezel" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0B2629" />
            <stop offset="55%" stopColor="#0F4448" />
            <stop offset="100%" stopColor="#0F766E" />
          </linearGradient>
          <linearGradient id="alm-top-l" x1="12" y1="12" x2="24" y2="21" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#99F6E4" />
            <stop offset="100%" stopColor="#0D9488" />
          </linearGradient>
          <linearGradient id="alm-top-r" x1="24" y1="12" x2="36" y2="21" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FDE68A" />
            <stop offset="100%" stopColor="#2DD4BF" />
          </linearGradient>
          <linearGradient id="alm-bot-c" x1="24" y1="21" x2="24" y2="38" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#2DD4BF" />
            <stop offset="100%" stopColor="#0F766E" />
          </linearGradient>
        </defs>
        <rect
          x="1"
          y="1"
          width="46"
          height="46"
          rx="13"
          fill="url(#alm-bezel)"
          stroke={variant === 'light' ? 'rgba(255,255,255,0.28)' : 'rgba(15,118,110,0.35)'}
          strokeWidth="1.5"
        />
        <polygon points="15,13 24,13 20,21 10,21" fill="url(#alm-top-l)" />
        <polygon points="24,13 33,13 38,21 28,21" fill="url(#alm-top-r)" />
        <polygon points="24,13 28,21 20,21" fill="#F0FDFA" />
        <polygon points="10,21 20,21 24,38" fill="#0D9488" />
        <polygon points="20,21 28,21 24,38" fill="url(#alm-bot-c)" />
        <polygon points="28,21 38,21 24,38" fill="#115E59" />
        <circle cx="34.5" cy="11.5" r="1.8" fill="#FCD34D" />
      </svg>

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
              variant === 'light' ? 'text-[#CCFBF1]' : 'text-[#526163]'
            }`}
          >
            للخدمات الفنية وشبكة الشركاء
          </span>
        )}
      </span>
    </span>
  );
}
