import { useEffect, useState } from 'react';
import { X, Copy, Check, Trash2, MessageCircle } from 'lucide-react';
import {
  RequestStatus,
  ServiceRequest,
  STATUS_LABELS,
  WHATSAPP_DISPLAY,
} from '../data/services';
import { buildWhatsAppOrderUrl } from '../services/requestsApi';

interface MyRequestsModalProps {
  isOpen: boolean;
  requests: ServiceRequest[];
  onClose: () => void;
  onCancelRequest: (id: string) => void;
  onDeleteRequest: (id: string) => void;
  onBookNew: () => void;
}

type FilterOption = 'all' | RequestStatus;

export function MyRequestsModal({
  isOpen,
  requests,
  onClose,
  onCancelRequest,
  onDeleteRequest,
  onBookNew,
}: MyRequestsModalProps) {
  const [filter, setFilter] = useState<FilterOption>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const filtered =
    filter === 'all' ? requests : requests.filter((r) => r.status === filter);

  const handleCopyCode = async (req: ServiceRequest) => {
    try {
      await navigator.clipboard.writeText(req.referenceCode);
      setCopiedId(req.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard may be restricted in sandbox
    }
  };

  const getStatusTextClass = (status: RequestStatus) => {
    if (status === 'completed') return 'text-[#047857]';
    if (status === 'assigned') return 'text-[#0369A1]';
    if (status === 'confirmed') return 'text-[#0F766E]';
    if (status === 'cancelled') return 'text-[#B91C1C]';
    return 'text-[#B45309]';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="requests-modal-title"
    >
      <div
        className="absolute inset-0 bg-[#0B192C]/60 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-2xl max-h-[88vh] flex flex-col bg-white rounded-2xl shadow-xl border border-[#E2E8F0] overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2E8F0] shrink-0">
          <div>
            <h3
              id="requests-modal-title"
              className="font-display text-xl font-extrabold text-[#0B192C]"
            >
              طلباتي المسجلة
            </h3>
            <p className="text-xs text-[#526071] mt-0.5 tabular-nums">
              الطلبات المرسلة من هذا الجهاز: {requests.length}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة طلباتي"
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-[#526071] hover:text-[#0B192C] hover:bg-[#F1F5F9] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {requests.length > 0 && (
          <div className="px-6 py-3 border-b border-[#E2E8F0] bg-[#F7F8FA] shrink-0">
            <div className="inline-flex items-center p-1 bg-[#E9EEF3] rounded-lg overflow-x-auto max-w-full">
              {(
                [
                  { id: 'all', label: 'الكل' },
                  { id: 'pending', label: 'قيد المراجعة' },
                  { id: 'cancelled', label: 'ملغي' },
                ] as { id: FilterOption; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    filter === tab.id
                      ? 'bg-white text-[#0B192C] shadow-sm'
                      : 'text-[#526071] hover:text-[#0B192C]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-6">
          {requests.length === 0 ? (
            <div className="text-center py-12 space-y-4">
              <p className="font-display text-lg font-bold text-[#0B192C]">
                لا توجد طلبات مسجلة بعد
              </p>
              <p className="text-sm text-[#526071] max-w-sm mx-auto leading-relaxed">
                عند تسجيل طلب خدمة، سيُحفظ في قاعدة البيانات ويظهر هنا مع إمكانية إعادة
                إرساله لواتساب الإدارة في أي وقت.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onBookNew();
                }}
                className="px-6 py-2.5 text-sm font-semibold text-white bg-[#0369A1] hover:bg-[#075985] rounded-lg transition-colors cursor-pointer"
              >
                احجز خدمة الآن
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-10 text-sm text-[#526071]">
              لا توجد طلبات مطابقة للتصفية الحالية.
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {filtered.map((req) => (
                <article key={req.id} className="py-5 first:pt-0 last:pb-0 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#526071] mb-1">
                        <span
                          className="font-semibold tabular-nums text-[#0369A1]"
                          dir="ltr"
                        >
                          {req.referenceCode}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-semibold ${getStatusTextClass(req.status)}`}>
                          {STATUS_LABELS[req.status]}
                        </span>
                        {req.syncedToCloud && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>محفوظ في قاعدة البيانات</span>
                          </>
                        )}
                      </div>
                      <h4 className="font-display text-base font-bold text-[#0B192C]">
                        {req.serviceTitle}
                      </h4>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleCopyCode(req)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#526071] hover:text-[#0B192C] cursor-pointer py-1"
                    >
                      {copiedId === req.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#15803D]" />
                          <span>تم النسخ</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>نسخ الرقم</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="text-xs sm:text-sm text-[#526071] flex flex-wrap gap-x-2 gap-y-1">
                    <span>{req.customerName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums" dir="ltr">
                      {req.phone}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{req.area}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{req.preferredDate}</span>
                    <span aria-hidden="true">·</span>
                    <span>{req.preferredSlot}</span>
                  </div>

                  <p className="text-xs text-[#526071]">
                    العنوان: {req.address}
                    {req.estimateSummary ? ` — ${req.estimateSummary}` : ''}
                  </p>

                  {req.notes && (
                    <p className="text-xs text-[#334155] leading-relaxed">
                      ملاحظات: {req.notes}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    <a
                      href={buildWhatsAppOrderUrl(req)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-[#15803D] hover:underline"
                    >
                      <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>إرسال عبر واتساب ({WHATSAPP_DISPLAY})</span>
                    </a>
                    {req.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => onCancelRequest(req.id)}
                        className="text-xs font-semibold text-[#B91C1C] hover:underline cursor-pointer"
                      >
                        إلغاء الطلب محلياً
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteRequest(req.id)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#526071] hover:text-[#0B192C] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف من السجل المحلي</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
