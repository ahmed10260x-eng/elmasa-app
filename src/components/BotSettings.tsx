import { useEffect, useState } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { BOT_DEFAULTS } from '../data/botDefaults';

const field = 'h-11 px-3 border border-[#D9E4F5] rounded-lg text-sm bg-white';

// أسعار ومناطق الرد الآلي على الواتساب
export function BotSettings() {
  const [open, setOpen] = useState(false);
  const [areas, setAreas] = useState(BOT_DEFAULTS.areas);
  const [prices, setPrices] = useState<string[][]>(BOT_DEFAULTS.prices);
  const [message, setMessage] = useState('');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    getDoc(doc(db, 'bot_config', 'main'))
      .then((s) => {
        if (s.exists()) {
          const saved = JSON.parse(String(s.data().data));
          setAreas(saved.areas);
          setPrices(saved.prices);
        }
        setLoaded(true);
      })
      .catch(() => setMessage('الأسعار المحفوظة مش متاحة. لازم قاعدة الأمان تتنشر.'));
  }, []);

  const save = async () => {
    setMessage('جاري الحفظ...');
    try {
      const data = JSON.stringify({ areas: areas.trim(), prices: prices.filter((p) => p[0].trim()) });
      await setDoc(doc(db, 'bot_config', 'main'), { data });
      setMessage('اتحفظ ✓');
    } catch {
      setMessage('تعذر الحفظ. تأكد إن قاعدة الأمان اتنشرت.');
    }
  };

  const edit = (i: number, j: number, v: string) =>
    setPrices(prices.map((row, n) => (n === i ? row.map((c, m) => (m === j ? v : c)) : row)));

  return (
    <div className="p-3 rounded-xl border border-[#D9E4F5] bg-white space-y-2">
      <button type="button" onClick={() => setOpen(!open)} className="text-sm font-bold text-[#0B57C2] cursor-pointer">
        أسعار ومناطق الرد الآلي {open ? '▲' : '▼'}
      </button>
      {open && (
        <>
          <label className="block text-xs font-bold">
            المناطق اللي بنخدمها
            <input className={`${field} w-full`} value={areas} onChange={(e) => setAreas(e.target.value)} />
          </label>
          {prices.map(([name, price], i) => (
            <div key={i} className="flex gap-2">
              <input className={`${field} flex-1 min-w-0`} aria-label="الخدمة" value={name}
                onChange={(e) => edit(i, 0, e.target.value)} />
              <input className={`${field} w-32`} aria-label="السعر" value={price}
                onChange={(e) => edit(i, 1, e.target.value)} />
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setPrices([...prices, ['', '']])}
              className="h-10 px-4 rounded-lg border border-[#D9E4F5] text-xs font-bold cursor-pointer">
              + خدمة
            </button>
            <button type="button" disabled={!loaded} onClick={() => void save()}
              className="h-10 px-5 rounded-lg bg-[#0B57C2] text-white text-sm font-bold cursor-pointer disabled:opacity-50">
              حفظ
            </button>
            <span className="text-xs font-bold">{message}</span>
          </div>
          <p className="text-xs text-[#5B626D]">لمسح خدمة امسح اسمها واضغط حفظ.</p>
        </>
      )}
    </div>
  );
}
