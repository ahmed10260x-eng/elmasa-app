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

import { CALC_ADDONS, CALC_POINTS } from '../data/calculatorExtras';
import { CalculatorMaterials } from './CalculatorMaterials';

interface FinishingCalculatorPageProps {
  onOpenStore: () => void;
  onBack: () => void;
  onApplyEstimate: (estimate: BookingEstimate) => void;
}

type TargetSpace = 'bathroom' | 'kitchen' | 'both';

export function FinishingCalculatorPage({
  onBack,
  onApplyEstimate,
  onOpenStore,
}: FinishingCalculatorPageProps) {
  const [mode, setMode] = useState<'rooms' | 'points'>('rooms');
  const [points, setPoints] = useState<Record<string, number>>({});
  const [addons, setAddons] = useState<string[]>([]);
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
    const pointCount = (room: 'bathroom' | 'kitchen') =>
      CALC_POINTS.filter((p) => p.room === room).reduce((n, p) => n + (points[p.id] ?? 0), 0);
    const byPoints = mode === 'points';
    const activeBathrooms = byPoints || space === 'kitchen' ? 0 : bathroomCount;
    const activeKitchens = byPoints || space === 'bathroom' ? 0 : kitchenCount;
    const bathPoints = byPoints ? pointCount('bathroom') : 0;
    const kitchenPoints = byPoints ? pointCount('kitchen') : 0;

    // سعر التشطيب فقط = سعر (تأسيس وتشطيب) ناقص سعر التأسيس
    const unit = (rough: number, full: number) =>
      scope === 'rough_in' ? rough : scope === 'finishing_only' ? Math.max(0, full - rough) : full;
    const bathUnit = unit(pricing.bathroomRoughIn, pricing.bathroomFullFinishing);
    const kitchenUnit = unit(pricing.kitchenRoughIn, pricing.kitchenFullFinishing);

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

    // في الحساب بالنقاط: الحمام القياسي 4 نقاط والمطبخ نقطتين
    const bathBase = byPoints ? (bathPoints * bathUnit) / 4 : activeBathrooms * bathUnit;
    const kitchenBase = byPoints ? (kitchenPoints * kitchenUnit) / 2 : activeKitchens * kitchenUnit;
    const base = bathBase + kitchenBase;
    const tierFactor = scope !== 'rough_in' ? tierMultipliers[tier] : 1;
    const propFactor = propMultipliers[propertyType];

    const workMin = Math.round((base * tierFactor * propFactor) / 100) * 100;
    const workMax = Math.round((workMin * pricing.maxSpreadFactor) / 100) * 100;
    const chosen = CALC_ADDONS.filter((a) => addons.includes(a.id));
    const extra = chosen.reduce((n, a) => n + (a.price ?? 0), 0);
    const minPrice = workMin + extra;
    const maxPrice = workMax + extra;

    const money = (n: number) => `${Math.round(n).toLocaleString('ar-EG')} ج.م`;
    const factor = tierFactor * propFactor;
    const details: [string, string][] = [];
    if (bathBase > 0) {
      details.push([byPoints ? `نقاط الحمام (${bathPoints})` : `الحمامات (${activeBathrooms} × ${money(bathUnit * factor)})`, money(bathBase * factor)]);
    }
    if (kitchenBase > 0) {
      details.push([byPoints ? `نقاط المطبخ (${kitchenPoints})` : `المطابخ (${activeKitchens} × ${money(kitchenUnit * factor)})`, money(kitchenBase * factor)]);
    }
    for (const a of chosen) details.push([a.label, a.price === null ? 'بعد المعاينة' : money(a.price)]);

    const totalUnits = byPoints
      ? Math.ceil(bathPoints / 4 + kitchenPoints / 2)
      : activeBathrooms + activeKitchens;
    const daysMin = scope !== 'full_finishing' ? Math.max(2, totalUnits * 2) : Math.max(4, totalUnits * 4);
    const daysMax = daysMin + (scope !== 'full_finishing' ? 2 : 4);

    return {
      minPrice,
      maxPrice,
      estimatedTime: `${daysMin} إلى ${daysMax} أيام عمل`,
      activeBathrooms,
      activeKitchens,
      bathPoints,
      kitchenPoints,
      details,
      empty: base === 0,
    };
  }, [space, scope, propertyType, tier, bathroomCount, kitchenCount, pricing, mode, points, addons]);

  const handleApply = () => {
    const parts: string[] = [];
    if (calculation.activeBathrooms > 0) {
      parts.push(`حمامات: ${calculation.activeBathrooms}`);
    }
    if (calculation.activeKitchens > 0) {
      parts.push(`مطابخ: ${calculation.activeKitchens}`);
    }
    if (mode === 'points') {
      parts.push(
        CALC_POINTS.filter((p) => points[p.id]).map((p) => `${p.label}: ${points[p.id]}`).join('، ')
      );
    }
    for (const a of CALC_ADDONS) if (addons.includes(a.id)) parts.push(a.label);
    parts.push(FINISH_SCOPE_LABELS[scope]);
    if (scope !== 'rough_in') {
      parts.push(`مستوى ${FINISH_TIER_LABELS[tier]}`);
    }
    parts.push(PROPERTY_LABELS[propertyType]);
    parts.push(
      `${calculation.minPrice.toLocaleString('ar-EG')}–${calculation.maxPrice.toLocaleString('ar-EG')} ج.م`
    );

    const kitchenOnly =
      mode === 'points' ? calculation.bathPoints === 0 : space === 'kitchen';
    const serviceId = kitchenOnly ? 'kitchen-plumbing' : 'bathroom-finishing';
    const serviceTitle = `${FINISH_SCOPE_LABELS[scope]} ${kitchenOnly ? 'المطابخ' : 'الحمامات'}`;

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
          <div className="grid grid-cols-2 gap-2 p-1 bg-[#E9EEF3] rounded-lg">
            {([['rooms', 'بعدد الحمامات والمطابخ'], ['points', 'بعدد النقاط']] as const).map(([k, label]) => (
              <button key={k} type="button" onClick={() => setMode(k)}
                className={`py-2.5 px-1 text-xs sm:text-sm font-medium rounded-md cursor-pointer ${
                  mode === k ? 'bg-white shadow-sm' : 'text-[#526071]'
                }`}>
                {label}
              </button>
            ))}
          </div>

          {mode === 'points' && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {CALC_POINTS.map((p) => (
                <label key={p.id} className="text-xs font-bold">
                  {p.label}
                  <input type="number" min={0} max={30} inputMode="numeric" placeholder="0"
                    className="block w-full h-11 mt-1 px-3 bg-[#F7F8FA] border border-[#CBD5E1] rounded-lg text-sm"
                    value={points[p.id] || ''}
                    onChange={(e) => setPoints({ ...points, [p.id]: Math.max(0, Math.min(30, Math.round(Number(e.target.value) || 0))) })} />
                </label>
              ))}
            </div>
          )}

          {/* Space selector */}
          <div className={mode === 'points' ? 'hidden' : ''}>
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
            <div className="grid grid-cols-3 gap-2 p-1 bg-[#E9EEF3] rounded-lg">
              {(['rough_in', 'finishing_only', 'full_finishing'] as FinishScope[]).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setScope(item)}
                  className={`py-2.5 px-1 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer ${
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
          <div className={mode === 'points' ? 'hidden' : 'grid grid-cols-1 sm:grid-cols-2 gap-4'}>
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
          {scope !== 'rough_in' && (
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

          <div>
            <span className="block font-display text-sm font-bold text-[#0B192C] mb-2">إضافات</span>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {CALC_ADDONS.map((a) => (
                <label key={a.id} className="flex items-center gap-2 p-2.5 border border-[#E2E8F0] rounded-lg cursor-pointer">
                  <input type="checkbox" checked={addons.includes(a.id)}
                    onChange={(e) => setAddons(e.target.checked ? [...addons, a.id] : addons.filter((x) => x !== a.id))} />
                  <span>
                    {a.label}
                    {a.price !== null && ` (+${a.price.toLocaleString('ar-EG')} ج.م)`}
                  </span>
                </label>
              ))}
            </div>
          </div>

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

            {calculation.details.length > 0 && (
              <ul className="text-xs divide-y divide-[#E2E8F0] border-y border-[#E2E8F0]">
                {calculation.details.map(([label, value]) => (
                  <li key={label} className="py-2 flex justify-between gap-2">
                    <span>{label}</span>
                    <strong>{value}</strong>
                  </li>
                ))}
              </ul>
            )}

            <p className="text-xs text-[#526071] leading-relaxed">
              هذا السعر تقريبي لمساعدتك في التخطيط، ولا يشمل الأدوات الصحية الفاخرة أو
              السيراميك، ويتم تأكيد السعر النهائي مكتوباً بعد المعاينة على الطبيعة.
            </p>

            <button
              type="button"
              onClick={handleApply}
              disabled={calculation.empty}
              className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-6 text-sm sm:text-base font-bold text-white bg-[#0369A1] hover:bg-[#075985] rounded-xl transition-colors cursor-pointer"
            >
              <span>اعتماد التقدير وتسجيل الطلب</span>
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            </button>

            {!calculation.empty && (
              <a
                href={buildWhatsAppDirectUrl(
                  `تقدير من حاسبة الماسة:\n${FINISH_SCOPE_LABELS[scope]} - ${PROPERTY_LABELS[propertyType]}\n` +
                    calculation.details.map(([l, v]) => `- ${l}: ${v}`).join('\n') +
                    `\nالإجمالي التقريبي: ${calculation.minPrice.toLocaleString('ar-EG')} – ${calculation.maxPrice.toLocaleString('ar-EG')} ج.م`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-[#15803D] text-white text-sm font-bold"
              >
                <MessageCircle className="w-4 h-4" aria-hidden="true" />
                ابعت التقدير واتساب
              </a>
            )}
          </div>
        </div>

        {mode === 'rooms' && (
          <CalculatorMaterials
            bathrooms={calculation.activeBathrooms}
            kitchens={calculation.activeKitchens}
            scope={scope}
            onOpenStore={onOpenStore}
          />
        )}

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
