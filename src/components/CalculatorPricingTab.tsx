import { useEffect, useState } from 'react';
import { Calculator, CheckCircle2, Loader2, RotateCcw, Save } from 'lucide-react';
import {
  CalculatorPricingConfig,
  DEFAULT_CALCULATOR_PRICING,
} from '../data/services';
import {
  fetchCalculatorPricing,
  saveCalculatorPricing,
} from '../services/requestsApi';

export function CalculatorPricingTab() {
  const [form, setForm] = useState<CalculatorPricingConfig>({
    ...DEFAULT_CALCULATOR_PRICING,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchCalculatorPricing()
      .then((cfg) => {
        if (active) setForm(cfg);
      })
      .catch(() => {
        if (active) setError('تعذر تحميل الأسعار الحالية من قاعدة البيانات.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const updateNum = (key: keyof Omit<CalculatorPricingConfig, 'updatedAt'>, raw: string) => {
    const val = Number(raw);
    setSuccess(null);
    setError(null);
    setForm((prev) => ({
      ...prev,
      [key]: Number.isFinite(val) ? val : 0,
    }));
  };

  const handleResetDefaults = () => {
    setForm({ ...DEFAULT_CALCULATOR_PRICING, updatedAt: form.updatedAt });
    setSuccess(null);
    setError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const priceKeys: Array<keyof Omit<CalculatorPricingConfig, 'updatedAt'>> = [
      'bathroomRoughIn',
      'bathroomFullFinishing',
      'kitchenRoughIn',
      'kitchenFullFinishing',
    ];
    for (const k of priceKeys) {
      if (!Number.isFinite(form[k]) || form[k] < 100 || form[k] > 1_000_000) {
        setError('يرجى إدخال أسعار أساسية صحيحة بين 100 و 1,000,000 ج.م.');
        return;
      }
    }
    const multKeys: Array<keyof Omit<CalculatorPricingConfig, 'updatedAt'>> = [
      'apartmentMultiplier',
      'villaMultiplier',
      'commercialMultiplier',
      'economyMultiplier',
      'standardMultiplier',
      'luxuryMultiplier',
    ];
    for (const k of multKeys) {
      if (!Number.isFinite(form[k]) || form[k] < 0.5 || form[k] > 5) {
        setError('يجب أن تكون المعاملات بين 0.5 و 5.');
        return;
      }
    }
    if (!Number.isFinite(form.maxSpreadFactor) || form.maxSpreadFactor < 1 || form.maxSpreadFactor > 3) {
      setError('نسبة الحد الأعلى للنطاق يجب أن تكون بين 1 و 3 (مثال: 1.22).');
      return;
    }

    setSaving(true);
    try {
      const saved = await saveCalculatorPricing({
        bathroomRoughIn: form.bathroomRoughIn,
        bathroomFullFinishing: form.bathroomFullFinishing,
        kitchenRoughIn: form.kitchenRoughIn,
        kitchenFullFinishing: form.kitchenFullFinishing,
        apartmentMultiplier: form.apartmentMultiplier,
        villaMultiplier: form.villaMultiplier,
        commercialMultiplier: form.commercialMultiplier,
        economyMultiplier: form.economyMultiplier,
        standardMultiplier: form.standardMultiplier,
        luxuryMultiplier: form.luxuryMultiplier,
        maxSpreadFactor: form.maxSpreadFactor,
      });
      setForm(saved);
      setSuccess('تم حفظ أسعار الحاسبة في قاعدة البيانات وتحديثها للعملاء فوراً.');
    } catch {
      setError('تعذر حفظ التعديلات. هذه الصفحة متاحة للمدير العام فقط.');
    } finally {
      setSaving(false);
    }
  };

  const sampleMin =
    Math.round((form.bathroomFullFinishing * form.standardMultiplier * form.apartmentMultiplier) / 100) * 100;
  const sampleMax = Math.round((sampleMin * form.maxSpreadFactor) / 100) * 100;

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 gap-2 text-sm text-[#526071]">
        <Loader2 className="w-5 h-5 animate-spin text-[#0369A1]" />
        <span>جاري تحميل أسعار الحاسبة...</span>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-extrabold text-[#0B192C] inline-flex items-center gap-2">
            <Calculator className="w-5 h-5 text-[#0369A1]" aria-hidden="true" />
            <span>إدارة أسعار حاسبة التكلفة</span>
          </h2>
          <p className="text-xs sm:text-sm text-[#526071] mt-0.5">
            تُحفظ الأسعار في Firestore وتُحدَّث تلقائياً لدى جميع العملاء في صفحة الحاسبة. التعديل للمدير العام فقط.
          </p>
        </div>
        {form.updatedAt && (
          <span className="text-xs text-[#526071] tabular-nums">
            آخر تحديث:{' '}
            {new Date(form.updatedAt).toLocaleString('ar-EG', {
              dateStyle: 'medium',
              timeStyle: 'short',
            })}
          </span>
        )}
      </div>

      {/* Base prices */}
      <div className="p-4 sm:p-5 rounded-xl bg-[#F7F8FA] border border-[#E2E8F0] space-y-4">
        <h3 className="font-display text-sm font-bold text-[#0B192C]">
          الأسعار الأساسية للوحدة (ج.م)
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="space-y-1 text-xs font-medium text-[#334155]">
            <span>تأسيس حمام</span>
            <input
              type="number"
              min={100}
              max={1000000}
              value={form.bathroomRoughIn}
              onChange={(e) => updateNum('bathroomRoughIn', e.target.value)}
              className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm tabular-nums text-[#0B192C]"
            />
          </label>
          <label className="space-y-1 text-xs font-medium text-[#334155]">
            <span>تأسيس وتشطيب حمام</span>
            <input
              type="number"
              min={100}
              max={1000000}
              value={form.bathroomFullFinishing}
              onChange={(e) => updateNum('bathroomFullFinishing', e.target.value)}
              className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm tabular-nums text-[#0B192C]"
            />
          </label>
          <label className="space-y-1 text-xs font-medium text-[#334155]">
            <span>تأسيس مطبخ</span>
            <input
              type="number"
              min={100}
              max={1000000}
              value={form.kitchenRoughIn}
              onChange={(e) => updateNum('kitchenRoughIn', e.target.value)}
              className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm tabular-nums text-[#0B192C]"
            />
          </label>
          <label className="space-y-1 text-xs font-medium text-[#334155]">
            <span>تأسيس وتشطيب مطبخ</span>
            <input
              type="number"
              min={100}
              max={1000000}
              value={form.kitchenFullFinishing}
              onChange={(e) => updateNum('kitchenFullFinishing', e.target.value)}
              className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm tabular-nums text-[#0B192C]"
            />
          </label>
        </div>
      </div>

      {/* Multipliers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-4 sm:p-5 rounded-xl bg-[#F7F8FA] border border-[#E2E8F0] space-y-4">
          <h3 className="font-display text-sm font-bold text-[#0B192C]">
            معاملات نوع الوحدة
          </h3>
          <div className="grid grid-cols-3 gap-3">
            <label className="space-y-1 text-xs font-medium text-[#334155]">
              <span>شقة</span>
              <input
                type="number"
                step="0.01"
                min={0.5}
                max={5}
                value={form.apartmentMultiplier}
                onChange={(e) => updateNum('apartmentMultiplier', e.target.value)}
                className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm tabular-nums text-[#0B192C]"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-[#334155]">
              <span>فيلا</span>
              <input
                type="number"
                step="0.01"
                min={0.5}
                max={5}
                value={form.villaMultiplier}
                onChange={(e) => updateNum('villaMultiplier', e.target.value)}
                className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm tabular-nums text-[#0B192C]"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-[#334155]">
              <span>تجاري / إداري</span>
              <input
                type="number"
                step="0.01"
                min={0.5}
                max={5}
                value={form.commercialMultiplier}
                onChange={(e) => updateNum('commercialMultiplier', e.target.value)}
                className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm tabular-nums text-[#0B192C]"
              />
            </label>
          </div>
        </div>

        <div className="p-4 sm:p-5 rounded-xl bg-[#F7F8FA] border border-[#E2E8F0] space-y-4">
          <h3 className="font-display text-sm font-bold text-[#0B192C]">
            معاملات مستوى التشطيب والحد الأعلى
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label className="space-y-1 text-xs font-medium text-[#334155]">
              <span>اقتصادي</span>
              <input
                type="number"
                step="0.01"
                min={0.5}
                max={5}
                value={form.economyMultiplier}
                onChange={(e) => updateNum('economyMultiplier', e.target.value)}
                className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm tabular-nums text-[#0B192C]"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-[#334155]">
              <span>قياسي</span>
              <input
                type="number"
                step="0.01"
                min={0.5}
                max={5}
                value={form.standardMultiplier}
                onChange={(e) => updateNum('standardMultiplier', e.target.value)}
                className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm tabular-nums text-[#0B192C]"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-[#334155]">
              <span>فاخر</span>
              <input
                type="number"
                step="0.01"
                min={0.5}
                max={5}
                value={form.luxuryMultiplier}
                onChange={(e) => updateNum('luxuryMultiplier', e.target.value)}
                className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm tabular-nums text-[#0B192C]"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-[#334155]">
              <span>معامل الحد الأعلى</span>
              <input
                type="number"
                step="0.01"
                min={1}
                max={3}
                value={form.maxSpreadFactor}
                onChange={(e) => updateNum('maxSpreadFactor', e.target.value)}
                className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm tabular-nums text-[#0B192C]"
              />
            </label>
          </div>
        </div>
      </div>

      {/* Live Preview */}
      <div className="p-4 rounded-xl bg-[#F0F9FF] border border-[#BAE6FD] flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
        <span className="text-[#0C4A6E] font-medium">
          معاينة سريعة (حمام واحد · تأسيس وتشطيب · شقة · مستوى قياسي):
        </span>
        <strong className="font-display text-base text-[#0369A1] tabular-nums">
          {sampleMin.toLocaleString('ar-EG')} – {sampleMax.toLocaleString('ar-EG')} ج.م
        </strong>
      </div>

      {error && (
        <p role="alert" className="text-xs font-bold text-[#B91C1C]">
          {error}
        </p>
      )}
      {success && (
        <div className="p-3 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs font-bold text-[#065F46] inline-flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleResetDefaults}
          disabled={saving}
          className="h-10 px-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#526071] border border-[#CBD5E1] hover:bg-[#F7F8FA] rounded-lg cursor-pointer disabled:opacity-50"
        >
          <RotateCcw className="w-4 h-4" />
          <span>استعادة القيم الافتراضية</span>
        </button>

        <button
          type="submit"
          disabled={saving}
          className="h-10 px-6 inline-flex items-center gap-2 text-sm font-bold text-white bg-[#0369A1] hover:bg-[#075985] rounded-lg cursor-pointer disabled:opacity-60"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>{saving ? 'جاري الحفظ...' : 'حفظ الأسعار'}</span>
        </button>
      </div>
    </form>
  );
}
