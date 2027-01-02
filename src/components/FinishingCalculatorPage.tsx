import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  MessageCircle,
  Minus,
  Plus,
} from 'lucide-react';
import {
  BookingEstimate,
  CalculatorPricingConfig,
  DEFAULT_CALCULATOR_PRICING,
  FINISH_SCOPE_LABELS,
  FINISH_TIER_LABELS,
  FinishScope,
  FinishTier,
  PROPERTY_LABELS,
  PropertyType,
  WHATSAPP_DISPLAY,
} from '../data/services';
import {
  buildWhatsAppDirectUrl,
  subscribeCalculatorPricing,
} from '../services/requestsApi';

interface FinishingCalculatorPageProps {
  onBack: () => void;
  onApplyEstimate: (estimate: BookingEstimate) => void;
}

type TargetSpace = 'bathroom' | 'kitchen' | 'both';

export function FinishingCalculatorPage({
  onBack,
  onApplyEstimate,
}: FinishingCalculatorPageProps) {
  const [space, setSpace] = useState<TargetSpace>('bathroom');
  const [scope, setScope] = useState<FinishScope>('full_finishing');
  const [propertyType, setPropertyType] = useState<PropertyType>('apartment');
  const [tier, setTier] = useState<FinishTier>('standard');
  const [bathroomCount, setBathroomCount] = useState(1);
  const [kitchenCount, setKitchenCount] = useState(1);
  const [pricing, setPricing] = useState<CalculatorPricingConfig>(
    DEFAULT_CALCULATOR_PRICING
  );

  useEffect(() => {
    const unsub = subscribeCalculatorPricing(
      (cfg) => setPricing(cfg),
      () => setPricing(DEFAULT_CALCULATOR_PRICING)
    );
    return unsub;
  }, []);

  const calculation = useMemo(() => {
    const activeBathrooms = space === 'kitchen' ? 0 : bathroomCount;
    const activeKitchens = space === 'bathroom' ? 0 : kitchenCount;

    const bathUnit =
      scope === 'rough_in' ? pricing.bathroomRoughIn : pricing.bathroomFullFinishing;
    const kitchenUnit =
      scope === 'rough_in' ? pricing.kitchenRoughIn : pricing.kitchenFullFinishing;

    const propMultipliers: Record<PropertyType, number> = {
      apartment: pricing.apartmentMultiplier,
      villa: pricing.villaMultiplier,
      commercial: pricing.commercialMultiplier,
    };

    const tierMultipliers: Record<FinishTier, number> = {
      economy: pricing.economyMultiplier,
      standard: pricing.standardMultiplier,
      luxury: pricing.luxuryMultiplier,
    };

    const base = activeBathrooms * bathUnit + activeKitchens * kitchenUnit;
    const tierFactor = scope === 'full_finishing' ? tierMultipliers[tier] : 1;
    const propFactor = propMultipliers[propertyType];

    const minPrice = Math.round((base * tierFactor * propFactor) / 100) * 100;
    const maxPrice = Math.round((minPrice * pricing.maxSpreadFactor) / 100) * 100;

    const totalUnits = activeBathrooms + activeKitchens;
    const daysMin = scope === 'rough_in' ? Math.max(2, totalUnits * 2) : Math.max(4, totalUnits * 4);
    const daysMax = daysMin + (scope === 'rough_in' ? 2 : 4);

    return {
      minPrice,
      maxPrice,
      estimatedTime: `${daysMin} إلى ${daysMax} أيام عمل`,
      activeBathrooms,
      activeKitchens,
    };
  }, [space, scope, propertyType, tier, bathroomCount, kitchenCount, pricing]);

  const handleApply = () => {
    const parts: string[] = [];
    if (calculation.activeBathrooms > 0) {
      parts.push(`حمامات: ${calculation.activeBathrooms}`);
    }
    if (calculation.activeKitchens > 0) {
      parts.push(`مطابخ: ${calculation.activeKitchens}`);
    }
    parts.push(FINISH_SCOPE_LABELS[scope]);
    if (scope === 'full_finishing') {
      parts.push(`مستوى ${FINISH_TIER_LABELS[tier]}`);
    }
    parts.push(PROPERTY_LABELS[propertyType]);
    parts.push(
      `${calculation.minPrice.toLocaleString('ar-EG')}–${calculation.maxPrice.toLocaleString('ar-EG')} ج.م`
    );

    const serviceId = space === 'kitchen' ? 'kitchen-plumbing' : 'bathroom-finishing';
    const serviceTitle =
      space === 'kitchen' ? 'تأسيس وتشطيب المطابخ' : 'تأسيس وتشطيب الحمامات';

    onApplyEstimate({
      serviceId,
      serviceTitle,
      summaryText: parts.join(' · '),
      minPrice: calculation.minPrice,
      maxPrice: calculation.maxPrice,
      estimatedTime: calculation.estimatedTime,
    });
  };

  return (
    <main className="flex-1 py-8 sm:py-12 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#526071] hover:text-[#0B192C] cursor-pointer"
        >
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
          <span>العودة إلى تسجيل الطلب</span>
        </button>

        <div className="space-y-2">
          <h1
            className="font-display font-extrabold text-[#0B192C] leading-tight"
            style={{ fontSize: 'clamp(1.65rem, 3vw, 2.25rem)', textWrap: 'balance' }}
          >
            حاسبة تكلفة التأسيس والتشطيب
          </h1>
          <p className="text-sm sm:text-base text-[#526071] leading-relaxed">
            مخصصة لأعمال تأسيس وتشطيب الحمامات والمطابخ فقط — باقي الخدمات يتم تحديد
            موعدها وتكلفتها بالتواصل معنا.
          </p>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 sm:p-8 space-y-6">
          {/* Space selector */}
          <div>
            <span className="block font-display text-sm font-bold text-[#0B192C] mb-2.5">
              نطاق العمل
            </span>
            <div className="grid grid-cols-3 gap-2 p-1 bg-[#E9EEF3] rounded-lg">
              {(
                [
                  { id: 'bathroom', label: 'حمامات' },
                  { id: 'kitchen', label: 'مطابخ' },
                  { id: 'both', label: 'حمامات ومطابخ' },
                ] as { id: TargetSpace; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSpace(item.id)}
                  className={`py-2.5 px-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    space === item.id
                      ? 'bg-white text-[#0B192C] shadow-sm'
                      : 'text-[#526071] hover:text-[#0B192C]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Scope selector */}
          <div>
            <span className="block font-display text-sm font-bold text-[#0B192C] mb-2.5">
              مرحلة التنفيذ
            </span>
            <div className="grid grid-cols-2 gap-2 p-1 bg-[#E9EEF3] rounded-lg">
              {(['rough_in', 'full_finishing'] as FinishScope[]).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setScope(item)}
                  className={`py-2.5 px-3 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    scope === item
                      ? 'bg-white text-[#0B192C] shadow-sm'
                      : 'text-[#526071] hover:text-[#0B192C]'
                  }`}
                >
                  {FINISH_SCOPE_LABELS[item]}
                </button>
              ))}
            </div>
          </div>

          {/* Counters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {space !== 'kitchen' && (
              <div>
                <span className="block font-display text-sm font-bold text-[#0B192C] mb-2">
                  عدد الحمامات
                </span>
                <div className="flex items-center justify-between bg-[#F7F8FA] border border-[#CBD5E1] rounded-lg p-1.5 h-12">
                  <button
                    type="button"
                    aria-label="زيادة عدد الحمامات"
                    disabled={bathroomCount >= 8}
                    onClick={() => setBathroomCount((n) => Math.min(8, n + 1))}
                    className="w-9 h-9 inline-flex items-center justify-center rounded-md hover:bg-white cursor-pointer disabled:opacity-40"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                  <span className="font-display font-bold text-lg text-[#0B192C] tabular-nums">
                    {bathroomCount}
                  </span>
                  <button
                    type="button"
                    aria-label="تقليل عدد الحمامات"
                    disabled={bathroomCount <= 1}
                    onClick={() => setBathroomCount((n) => Math.max(1, n - 1))}
                    className="w-9 h-9 inline-flex items-center justify-center rounded-md hover:bg-white cursor-pointer disabled:opacity-40"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {space !== 'bathroom' && (
              <div>
                <span className="block font-display text-sm font-bold text-[#0B192C] mb-2">
                  عدد المطابخ
                </span>
                <div className="flex items-center justify-between bg-[#F7F8FA] border border-[#CBD5E1] rounded-lg p-1.5 h-12">
                  <button
                    type="button"
                    aria-label="زيادة عدد المطابخ"
                    disabled={kitchenCount >= 5}
                    onClick={() => setKitchenCount((n) => Math.min(5, n + 1))}
                    className="w-9 h-9 inline-flex items-center justify-center rounded-md hover:bg-white cursor-pointer disabled:opacity-40"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                  <span className="font-display font-bold text-lg text-[#0B192C] tabular-nums">
                    {kitchenCount}
                  </span>
                  <button
                    type="button"
                    aria-label="تقليل عدد المطابخ"
                    disabled={kitchenCount <= 1}
                    onClick={() => setKitchenCount((n) => Math.max(1, n - 1))}
                    className="w-9 h-9 inline-flex items-center justify-center rounded-md hover:bg-white cursor-pointer disabled:opacity-40"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Property type */}
          <div>
            <span className="block font-display text-sm font-bold text-[#0B192C] mb-2.5">
              نوع الوحدة
            </span>
            <div className="grid grid-cols-3 gap-2 p-1 bg-[#E9EEF3] rounded-lg">
              {(['apartment', 'villa', 'commercial'] as PropertyType[]).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setPropertyType(item)}
                  className={`py-2.5 px-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    propertyType === item
                      ? 'bg-white text-[#0B192C] shadow-sm'
                      : 'text-[#526071] hover:text-[#0B192C]'
                  }`}
                >
                  {PROPERTY_LABELS[item]}
                </button>
              ))}
            </div>
          </div>

          {/* Finishing tier */}
          {scope === 'full_finishing' && (
            <div>
              <span className="block font-display text-sm font-bold text-[#0B192C] mb-2.5">
                مستوى التشطيب
              </span>
              <div className="grid grid-cols-3 gap-2 p-1 bg-[#E9EEF3] rounded-lg">
                {(['economy', 'standard', 'luxury'] as FinishTier[]).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setTier(item)}
                    className={`py-2.5 px-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      tier === item
                        ? 'bg-white text-[#0B192C] shadow-sm'
                        : 'text-[#526071] hover:text-[#0B192C]'
                    }`}
                  >
                    {FINISH_TIER_LABELS[item]}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Result card */}
          <div className="pt-6 border-t border-[#E2E8F0] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <div className="text-xs text-[#526071] mb-1">
                  التكلفة التقديرية (مصنعية وتنفيذ مبدئي)
                </div>
                <div className="font-display text-3xl sm:text-4xl font-extrabold text-[#0B192C] tabular-nums">
                  {calculation.minPrice.toLocaleString('ar-EG')} –{' '}
                  {calculation.maxPrice.toLocaleString('ar-EG')}{' '}
                  <span className="text-base font-bold text-[#526071]">ج.م</span>
                </div>
              </div>
              <div className="text-xs sm:text-sm text-[#526071]">
                المدة المتوقعة:{' '}
                <strong className="text-[#0B192C]">{calculation.estimatedTime}</strong>
              </div>
            </div>

            <p className="text-xs text-[#526071] leading-relaxed">
              هذا السعر تقريبي لمساعدتك في التخطيط، ولا يشمل الأدوات الصحية الفاخرة أو
              السيراميك، ويتم تأكيد السعر النهائي مكتوباً بعد المعاينة على الطبيعة.
            </p>

            <button
              type="button"
              onClick={handleApply}
              className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-6 text-sm sm:text-base font-bold text-white bg-[#0369A1] hover:bg-[#075985] rounded-xl transition-colors cursor-pointer"
            >
              <span>اعتماد التقدير وتسجيل الطلب</span>
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Note for other services */}
        <div className="p-4 bg-white border border-[#E2E8F0] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm text-[#526071]">
          <span>
            باقي الخدمات (كشف التسريبات الحراري، السخانات، فلاتر المياه، الطوارئ) يتم تحديد
            موعدها وتكلفتها بالتواصل المباشر.
          </span>
          <a
            href={buildWhatsAppDirectUrl(
              'السلام عليكم شركة الماسة للخدمات الفنية، أرغب في تحديد الموعد والتكلفة.'
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 font-semibold text-[#15803D] hover:underline whitespace-nowrap shrink-0"
          >
            <MessageCircle className="w-4 h-4" aria-hidden="true" />
            <span>واتساب {WHATSAPP_DISPLAY}</span>
          </a>
        </div>
      </div>
    </main>
  );
}
