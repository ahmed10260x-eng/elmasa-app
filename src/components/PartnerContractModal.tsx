import { useEffect, useState } from 'react';
import { Check, Copy, MessageCircle, Printer, X } from 'lucide-react';
import {
  buildPartnerAgreementClauses,
  buildPartnerAgreementPlainText,
  PartnerAgreementData,
} from '../data/partnerContract';
import {
  DEFAULT_PARTNER_COMMISSION_RATE,
  PARTNER_AGREEMENT_VERSION,
  PHONE_SECONDARY_DISPLAY,
  WHATSAPP_DISPLAY,
} from '../data/services';
import { buildPlainWhatsAppUrl } from '../services/requestsApi';

interface PartnerContractModalProps {
  isOpen: boolean;
  party: PartnerAgreementData;
  onClose: () => void;
}

export function PartnerContractModal({
  isOpen,
  party,
  onClose,
}: PartnerContractModalProps) {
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

  const rate = party.commissionRate ?? DEFAULT_PARTNER_COMMISSION_RATE;
  const clauses = buildPartnerAgreementClauses(party);
  const plainText = buildPartnerAgreementPlainText(party);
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
      aria-labelledby="partner-contract-modal-title"
    >
      <div
        className="no-print absolute inset-0 bg-[#06182B]/65 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-3xl max-h-[92vh] flex flex-col bg-white rounded-2xl border border-[#D8E4EE] shadow-xl overflow-hidden">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-[#D8E4EE] shrink-0">
          <h2
            id="partner-contract-modal-title"
            className="font-display text-lg font-extrabold text-[#071A2F]"
          >
            اتفاقية الشراكة وتوريد الخامات (معرض / تاجر سباكة)
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#071A2F] hover:bg-[#0A3150] rounded-lg cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>طباعة / PDF</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#071A2F] border border-[#CBD5E1] hover:bg-[#F1F5F9] rounded-lg cursor-pointer"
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
                <span>إرسال للمعرض</span>
              </a>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق الاتفاقية"
              className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-[#4B5D70] hover:bg-[#F1F5F9] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div
          id="printable-contract"
          className="flex-1 overflow-y-auto p-6 sm:p-10 space-y-6 text-[#071A2F]"
        >
          <div className="text-center border-b border-[#071A2F]/20 pb-5 space-y-1.5">
            <p className="text-xs text-[#4B5D70]">
              نسخة الاتفاقية: {PARTNER_AGREEMENT_VERSION} · التاريخ: {todayLabel}
            </p>
            <h3 className="font-display text-2xl font-extrabold">
              اتفاقية شراكة تجارية وإضافة نسبة التطبيق
            </h3>
            <p className="text-sm text-[#4B5D70]">
              شركة الماسة للخدمات الفنية — الغربية والدقهلية
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm bg-[#F4F8FC] border border-[#D8E4EE] rounded-xl p-4">
            <div className="space-y-1">
              <div className="font-display font-bold text-[#0284C7]">
                الطرف الأول (الشركة)
              </div>
              <p>شركة الماسة للخدمات الفنية</p>
              <p className="text-xs text-[#4B5D70] tabular-nums" dir="ltr">
                {WHATSAPP_DISPLAY} / {PHONE_SECONDARY_DISPLAY}
              </p>
              <p className="text-xs text-[#4B5D70]">النطاق: الغربية والدقهلية</p>
            </div>
            <div className="space-y-1">
              <div className="font-display font-bold text-[#0E7490]">
                الطرف الثاني (المعرض / التاجر)
              </div>
              <p>{party.shopName || '....................................'}</p>
              <p className="text-xs text-[#4B5D70]">
                المالك / المسؤول: {party.ownerName || '....................'}
              </p>
              <p className="text-xs text-[#4B5D70] tabular-nums" dir="ltr">
                {party.phone || '....................'}
              </p>
              {party.commercialReg && (
                <p className="text-xs text-[#4B5D70] tabular-nums">
                  السجل التجاري: {party.commercialReg}
                </p>
              )}
              <p className="text-xs text-[#4B5D70]">
                {party.governorate} · نسبة التطبيق المضافة فوق سعر المعرض: {rate}%
              </p>
            </div>
          </div>

          <div className="space-y-4">
            {clauses.map((clause) => (
              <div key={clause.title} className="space-y-1">
                <h4 className="font-display text-sm sm:text-base font-bold text-[#071A2F]">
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
              <div className="text-xs text-[#4B5D70]">الماسة للخدمات الفنية</div>
              <div className="border-b border-dashed border-[#94A3B8] h-6" />
            </div>
            <div className="space-y-6">
              <div className="font-display font-bold">توقيع الطرف الثاني (المعرض)</div>
              <div className="text-xs text-[#4B5D70]">
                {party.ownerName || 'الاسم والختم والتوقيع'}
              </div>
              <div className="border-b border-dashed border-[#94A3B8] h-6" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
