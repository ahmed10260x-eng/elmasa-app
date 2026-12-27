import { useState } from 'react';
import { BRANDS } from '../data/brands';
import { compressProductImage } from '../services/requestsApi';

export interface ProductEdit {
  title: string;
  brand: string;
  imageData?: string | null; // undefined = بدون تغيير، null = حذف
}

export function ProductEditPanel({
  title: initialTitle,
  brand: initialBrand,
  image: initialImage,
  onSave,
  onClose,
}: {
  title: string;
  brand?: string;
  image?: string;
  onSave: (edit: ProductEdit) => Promise<void>;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [brand, setBrand] = useState(initialBrand ?? '');
  const [imageData, setImageData] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const shown = imageData === undefined ? initialImage : imageData;
  const field = 'h-10 px-3 bg-white border border-[#D9E4F5] rounded-lg text-sm w-full';

  const pick = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      setImageData(await compressProductImage(file));
    } catch {
      setError('تعذر قراءة الصورة. جرّب صورة أصغر.');
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (title.trim().length < 2) return setError('اكتب اسم الصنف.');
    setBusy(true);
    setError('');
    try {
      await onSave({ title: title.trim(), brand: brand.trim(), imageData });
      onClose();
    } catch (e) {
      setError(e instanceof Error && e.message === 'NEED_PRICE'
        ? 'اكتب سعر الصنف في خانته الأول، ثم احفظ.'
        : 'تعذر الحفظ. حاول مرة أخرى.');
      setBusy(false);
    }
  };

  return (
    <div className="md:col-span-4 p-3 rounded-xl bg-[#F8FAFF] border border-[#D9E4F5] space-y-2">
      <label className="block text-xs font-bold">
        اسم الصنف
        <input className={field} value={title} maxLength={140} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="block text-xs font-bold">
        الشركة / بلد الصنع
        <input className={field} value={brand} maxLength={40}
          placeholder="اختار من الأزرار أو اكتب اسم تاني" onChange={(e) => setBrand(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-1.5">
        {BRANDS.map((b) => (
          <button key={b} type="button" onClick={() => setBrand(b)}
            className={`h-8 px-3 rounded-full border text-xs font-bold cursor-pointer ${
              brand === b ? 'bg-[#0B57C2] text-white border-[#0B57C2]' : 'bg-white border-[#D9E4F5]'
            }`}>
            {b}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-3 text-xs font-bold">
        {shown && <img src={shown} alt={title} className="w-16 h-16 object-cover rounded-lg border" />}
        <label>
          صورة الصنف
          <input type="file" accept="image/*" className="block" onChange={(e) => void pick(e.target.files?.[0])} />
        </label>
        {shown && (
          <button type="button" className="text-[#B91C1C] cursor-pointer" onClick={() => setImageData(null)}>
            حذف الصورة
          </button>
        )}
      </div>
      {error && <p role="alert" className="text-xs font-bold text-[#B91C1C]">{error}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={() => void save()}
          className="h-9 px-4 rounded-lg bg-[#0B57C2] text-white text-xs font-bold cursor-pointer disabled:opacity-50">
          حفظ التعديل
        </button>
        <button type="button" onClick={onClose} className="h-9 px-4 rounded-lg border text-xs font-bold cursor-pointer">
          إلغاء
        </button>
      </div>
    </div>
  );
}
