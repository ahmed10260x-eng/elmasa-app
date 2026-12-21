import { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'hero' | 'footer';
}

export function PWAInstallButton({ variant = 'hero' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  const buttonClasses =
    variant === 'footer'
      ? 'inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-white/10 hover:bg-white/20 border border-white/15 rounded-lg transition-colors cursor-pointer whitespace-nowrap'
      : 'inline-flex items-center gap-2 px-5 py-3.5 text-sm font-semibold text-[#0B192C] bg-white hover:bg-[#F1F5F9] border border-[#CBD5E1] rounded-lg transition-colors cursor-pointer whitespace-nowrap';

  return (
    <>
      <button type="button" onClick={() => void handleClick()} className={buttonClasses}>
        <Download className="w-4 h-4" aria-hidden="true" />
        <span>تثبيت التطبيق على جهازك</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div
            className="absolute inset-0 bg-[#0B192C]/60 backdrop-blur-[2px]"
            onClick={() => setShowGuide(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-sm bg-white rounded-2xl border border-[#E2E8F0] p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3
                id="pwa-guide-title"
                className="font-display text-lg font-extrabold text-[#0B192C]"
              >
                تثبيت تطبيق الماسة
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="إغلاق"
                className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-[#526071] hover:bg-[#F1F5F9] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-sm text-[#334155] leading-relaxed">
                <li>1. افتح التطبيق في متصفح Safari.</li>
                <li>
                  2. اضغط على زر <strong>المشاركة (Share)</strong> أسفل الشاشة.
                </li>
                <li>
                  3. اختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-sm text-[#334155] leading-relaxed">
                <li>1. افتح رابط التطبيق المنشور في متصفح Chrome أو Edge.</li>
                <li>
                  2. اضغط على قائمة المتصفح (النقاط الثلاث) ثم اختر{' '}
                  <strong>تثبيت التطبيق</strong> أو{' '}
                  <strong>الإضافة إلى الشاشة الرئيسية</strong>.
                </li>
                <li>3. سيظهر تطبيق الماسة بأيقونته على شاشة هاتفك أو جهازك مباشرة.</li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 text-sm font-semibold text-white bg-[#0369A1] hover:bg-[#075985] rounded-lg transition-colors cursor-pointer"
            >
              فهمت
            </button>
          </div>
        </div>
      )}
    </>
  );
}
