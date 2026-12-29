import { useEffect, useState } from 'react';
import {
  collection, doc, onSnapshot, query, serverTimestamp, setDoc, where,
} from 'firebase/firestore';
import { auth, db } from '../firebase';

// تقييم داخلي للعميل: يشوفه الفنيون والإدارة بس
const TAGS = ['دفع في ميعاده', 'كان موجود في الميعاد', 'اتأخر في الدفع', 'لغى بعد ما الفني وصل'];

export function CustomerRating({
  requestId, phone, technicianId, canRate = false,
}: {
  requestId: string;
  phone: string;
  technicianId?: string; // فاضي = الإدارة
  canRate?: boolean;
}) {
  const [ratings, setRatings] = useState<{ id: string; stars: number; tags: string[] }[] | null>(null);
  const [stars, setStars] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let stop = () => {};
    let active = true;
    (async () => {
      // يربط حساب الدخول ببطاقة الفني عشان قاعدة الأمان تتأكد إنه فني معتمد
      const uid = auth.currentUser?.uid;
      if (technicianId && uid) await setDoc(doc(db, 'tech_uids', uid), { technicianId });
      if (!active) return;
      stop = onSnapshot(
        query(collection(db, 'customer_ratings'), where('phone', '==', phone)),
        (s) => setRatings(s.docs.map((d) => ({
          id: d.id,
          stars: Number(d.data().stars) || 0,
          tags: (d.data().tags as string[]) ?? [],
        }))),
        () => setRatings(null)
      );
    })().catch(() => setRatings(null));
    return () => { active = false; stop(); };
  }, [phone, technicianId]);

  // لو الخدمة لسه مش متفعلة ما يظهرش حاجة
  if (ratings === null) return null;

  const average = ratings.length ? ratings.reduce((n, r) => n + r.stars, 0) / ratings.length : 0;
  const notes = [...new Set(ratings.flatMap((r) => r.tags))].map(
    (t) => `${t} (${ratings.filter((r) => r.tags.includes(t)).length})`
  );
  const rated = ratings.some((r) => r.id === requestId);

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await setDoc(doc(db, 'customer_ratings', requestId), {
        technicianId, phone, stars, tags, createdAt: serverTimestamp(),
      });
    } catch {
      setError('تعذر حفظ التقييم.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-2.5 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] text-xs space-y-2">
      <div className="font-bold">
        تقييم الفنيين للعميل (مش ظاهر للعميل):{' '}
        {ratings.length
          ? `${average.toFixed(1)} من 5 — ${ratings.length} تقييم`
          : 'لسه مفيش'}
      </div>
      {notes.length > 0 && <div>{notes.join('، ')}</div>}
      {canRate && technicianId && !rated && (
        <div className="space-y-2">
          <div className="flex items-center gap-1">
            قيّم العميل:
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" aria-label={`${n} نجوم`} onClick={() => setStars(n)}
                className={`text-2xl cursor-pointer ${n <= stars ? 'text-[#F59E0B]' : 'text-[#CBD5E1]'}`}>
                ★
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {TAGS.map((t) => (
              <button key={t} type="button"
                onClick={() => setTags(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t])}
                className={`h-8 px-3 rounded-full border font-bold cursor-pointer ${
                  tags.includes(t) ? 'bg-[#0B57C2] text-white border-[#0B57C2]' : 'bg-white border-[#D9E4F5]'
                }`}>
                {t}
              </button>
            ))}
          </div>
          <button type="button" disabled={!stars || busy} onClick={() => void save()}
            className="h-9 px-4 rounded-lg bg-[#0B57C2] text-white font-bold cursor-pointer disabled:opacity-50">
            حفظ التقييم
          </button>
          {error && <p role="alert" className="text-[#B91C1C] font-bold">{error}</p>}
        </div>
      )}
    </div>
  );
}
