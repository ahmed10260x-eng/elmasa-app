import React, { useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2, X } from 'lucide-react';
import { auth, changeCurrentUserPassword, mapAuthErrorMessage } from '../firebase';

interface ChangePasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ChangePasswordModal: React.FC<ChangePasswordModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (!isOpen) return null;

  const user = auth.currentUser;
  const hasPasswordProvider = Boolean(
    user?.providerData?.some((p) => p.providerId === 'password')
  );

  const handleClose = () => {
    setCurrentPw('');
    setNewPw('');
    setConfirmPw('');
    setError(null);
    setDone(false);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (currentPw.length < 6) {
      setError('أدخل كلمة المرور الحالية.');
      return;
    }
    if (newPw.length < 8) {
      setError('كلمة المرور الجديدة يجب أن تكون 8 أحرف أو أرقام على الأقل.');
      return;
    }
    if (newPw !== confirmPw) {
      setError('تأكيد كلمة المرور غير مطابق.');
      return;
    }
    if (newPw === currentPw) {
      setError('كلمة المرور الجديدة يجب أن تختلف عن الحالية.');
      return;
    }

    setBusy(true);
    try {
      await changeCurrentUserPassword(currentPw, newPw);
      setDone(true);
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        setError('كلمة المرور الحالية غير صحيحة.');
      } else {
        setError(mapAuthErrorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F2A2E]/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="تغيير كلمة المرور"
      onClick={handleClose}
    >
      <div
        className="bg-white border border-[#E5E0D5] rounded-2xl w-full max-w-md p-5 sm:p-6 shadow-xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E5E0D5]">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#0F2A2E]">
                تغيير كلمة المرور
              </h2>
              <p className="text-[11px] text-[#5B6B6D]">
                أدخل كلمة المرور الحالية ثم اختر كلمة مرور جديدة قوية.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="إغلاق"
            className="w-8 h-8 rounded-lg hover:bg-[#F4F2EC] flex items-center justify-center text-[#5B6B6D] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!hasPasswordProvider ? (
          <div className="space-y-4 py-2 text-center">
            <p className="text-sm text-[#5B6B6D] leading-relaxed">
              حسابك مسجّل عبر <strong className="text-[#0F2A2E]">Google</strong>،
              ولذلك يتم إدارة وتغيير كلمة المرور مباشرة من إعدادات حساب Google الخاص بك.
            </p>
            <button
              type="button"
              onClick={handleClose}
              className="h-10 px-6 rounded-xl bg-[#0F766E] text-white text-xs font-bold cursor-pointer"
            >
              حسناً
            </button>
          </div>
        ) : done ? (
          <div className="space-y-4 py-4 text-center">
            <CheckCircle2 className="w-12 h-12 text-[#15803D] mx-auto" />
            <p className="text-base font-extrabold text-[#0F2A2E]">
              تم تغيير كلمة المرور بنجاح
            </p>
            <p className="text-xs text-[#5B6B6D]">
              يمكنك الآن استخدام كلمة المرور الجديدة في تسجيل الدخول القادم.
            </p>
            <button
              type="button"
              onClick={handleClose}
              className="h-10 px-6 rounded-xl bg-[#0F766E] hover:bg-[#0D625B] text-white text-xs font-bold cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
            <div>
              <label
                htmlFor="cp-current"
                className="block text-xs font-semibold text-[#0F2A2E] mb-1"
              >
                كلمة المرور الحالية
              </label>
              <div className="relative">
                <input
                  id="cp-current"
                  type={showCurrent ? 'text' : 'password'}
                  dir="ltr"
                  autoComplete="current-password"
                  value={currentPw}
                  onChange={(e) => setCurrentPw(e.target.value)}
                  placeholder="••••••••"
                  className="w-full h-11 pr-3.5 pl-10 rounded-xl border border-[#E5E0D5] bg-[#FAF9F6] text-sm text-right focus:bg-white focus:border-[#0F766E]"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((p) => !p)}
                  aria-label={showCurrent ? 'إخفاء' : 'إظهار'}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-[#5B6B6D] cursor-pointer"
                >
                  {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="cp-new"
                className="block text-xs font-semibold text-[#0F2A2E] mb-1"
              >
                كلمة المرور الجديدة (8 أحرف/أرقام على الأقل)
              </label>
              <div className="relative">
                <input
                  id="cp-new"
                  type={showNew ? 'text' : 'password'}
                  dir="ltr"
                  autoComplete="new-password"
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  placeholder="••••••••"
                  className="w-full h-11 pr-3.5 pl-10 rounded-xl border border-[#E5E0D5] bg-[#FAF9F6] text-sm text-right focus:bg-white focus:border-[#0F766E]"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((p) => !p)}
                  aria-label={showNew ? 'إخفاء' : 'إظهار'}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-[#5B6B6D] cursor-pointer"
                >
                  {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="cp-confirm"
                className="block text-xs font-semibold text-[#0F2A2E] mb-1"
              >
                تأكيد كلمة المرور الجديدة
              </label>
              <input
                id="cp-confirm"
                type={showNew ? 'text' : 'password'}
                dir="ltr"
                autoComplete="new-password"
                value={confirmPw}
                onChange={(e) => setConfirmPw(e.target.value)}
                placeholder="••••••••"
                className="w-full h-11 px-3.5 rounded-xl border border-[#E5E0D5] bg-[#FAF9F6] text-sm text-right focus:bg-white focus:border-[#0F766E]"
              />
            </div>

            {error && (
              <p
                role="alert"
                className="text-xs font-bold text-[#B91C1C] bg-red-50 border border-red-200 rounded-xl px-3 py-2"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full h-11 rounded-xl bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-60 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{busy ? 'جاري التغيير...' : 'حفظ كلمة المرور الجديدة'}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
