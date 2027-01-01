import { useEffect, useState } from 'react';
import { Check, Copy, MessageCircle, Printer, X } from 'lucide-react';
import {
  buildContractClauses,
  buildContractPlainText,
  ContractPartyData,
} from '../data/contract';
import {
  CONTRACT_VERSION,
  DEFAULT_COMMISSION_RATE,
  PHONE_SECONDARY_DISPLAY,
  WHATSAPP_DISPLAY,
} from '../data/services';
import { buildPlainWhatsAppUrl } from '../services/requestsApi';

interface ContractModalProps {
  isOpen: boolean;
  party: ContractPartyData;
  onClose: () => void;
}

export function ContractModal({ isOpen, party, onClose }: ContractModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const rate = party.commissionRate ?? DEFAULT_COMMISSION_RATE;
  const clauses = buildContractClauses(party);
  const plainText = buildContractPlainText(party);
  const todayLabel = party.date ?? new Date().toLocaleDateString('ar-EG');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(plainText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be restricted
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="contract-modal-title"
    >
      <div
        className="no-print absolute inset-0 bg-[#0B192C]/65 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-3xl max-h-[92vh] flex flex-col bg-white rounded-2xl border border-[#E2E8F0] shadow-xl overflow-hidden">
        {/* Toolbar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-[#E2E8F0] shrink-0">
          <h2
            id="contract-modal-title"
            className="font-display text-lg font-extrabold text-[#0B192C]"
          >
            عقد العمل والشراكة بين الشركة والفني
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0B192C] hover:bg-[#1E293B] rounded-lg cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>طباعة / PDF</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0B192C] border border-[#CBD5E1] hover:bg-[#F1F5F9] rounded-lg cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#15803D]" />
                  <span>تم النسخ</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>نسخ</span>
                </>
              )}
            </button>

            {party.phone && (
              <a
                href={buildPlainWhatsAppUrl(party.phone, plainText)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg"
              >
                <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>إرسال للفني</span>
              </a>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق العقد"
              className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-[#526071] hover:bg-[#F1F5F9] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Contract Document */}
        <div
          id="printable-contract"
          className="flex-1 overflow-y-auto p-6 sm:p-10 space-y-6 text-[#0B192C]"
        >
          <div className="text-center border-b border-[#0B192C]/20 pb-5 space-y-1.5">
            <p className="text-xs text-[#526071]">
              نسخة العقد: {CONTRACT_VERSION} · التاريخ: {todayLabel}
            </p>
            <h3 className="font-display text-2xl font-extrabold">
              عقد عمل وشراكة فنية (حفظ حقوق الطرفين)
            </h3>
            <p className="text-sm text-[#526071]">
              شركة الماسة للخدمات الفنية — الغربية والدقهلية
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm bg-[#F7F8FA] border border-[#E2E8F0] rounded-xl p-4">
            <div className="space-y-1">
              <div className="font-display font-bold text-[#0369A1]">
                الطرف الأول (الشركة)
              </div>
              <p>شركة الماسة للخدمات الفنية</p>
              <p className="text-xs text-[#526071] tabular-nums" dir="ltr">
                {WHATSAPP_DISPLAY} / {PHONE_SECONDARY_DISPLAY}
              </p>
              <p className="text-xs text-[#526071]">النطاق: الغربية والدقهلية</p>
            </div>
            <div className="space-y-1">
              <div className="font-display font-bold text-[#0369A1]">
                الطرف الثاني (الفني)
              </div>
              <p>{party.name || '....................................'}</p>
              <p className="text-xs text-[#526071] tabular-nums" dir="ltr">
                {party.phone || '....................'}
              </p>
              {party.nationalId && (
                <p className="text-xs text-[#526071] tabular-nums">
                  الرقم القومي: {party.nationalId}
                </p>
              )}
              <p className="text-xs text-[#526071]">
                {party.specialty} · {party.governorate} · نسبة التطبيق المضافة: {rate}% (لو سعر الفني 600 ج أو أقل: رسوم ثابتة 50 ج)
              </p>
            </div>
          </div>

          <div className="space-y-4">
            {clauses.map((clause) => (
              <div key={clause.title} className="space-y-1">
                <h4 className="font-display text-sm sm:text-base font-bold text-[#0B192C]">
                  {clause.title}
                </h4>
                <p className="text-xs sm:text-sm text-[#334155] leading-[1.8]">
                  {clause.body}
                </p>
              </div>
            ))}
          </div>

          <div className="pt-8 mt-8 border-t border-[#CBD5E1] grid grid-cols-2 gap-8 text-sm">
            <div className="space-y-6">
              <div className="font-display font-bold">توقيع الطرف الأول (الشركة)</div>
              <div className="text-xs text-[#526071]">
                الماسة للخدمات الفنية
              </div>
              <div className="border-b border-dashed border-[#94A3B8] h-6" />
            </div>
            <div className="space-y-6">
              <div className="font-display font-bold">توقيع الطرف الثاني (الفني)</div>
              <div className="text-xs text-[#526071]">
                {party.name || 'الاسم والتوقيع'}
              </div>
              <div className="border-b border-dashed border-[#94A3B8] h-6" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
