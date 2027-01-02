import { useEffect, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { compressProductImage } from '../services/requestsApi';

// صورة الفني: يرفعها بنفسه، والعميل يشوفها عشان يعرفه
export function TechPhoto({ technicianId, editable = false }: { technicianId: string; editable?: boolean }) {
  const [photo, setPhoto] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    getDoc(doc(db, 'technician_photos', technicianId))
      .then((s) => active && setPhoto(String(s.data()?.photo ?? '')))
      .catch(() => {});
    return () => { active = false; };
  }, [technicianId]);

  const pick = async (file?: File) => {
    if (!file) return;
    setMessage('جاري رفع الصورة...');
    try {
      const data = await compressProductImage(file);
      await setDoc(doc(db, 'technician_photos', technicianId), {
        photo: data, authUid: auth.currentUser?.uid ?? '', updatedAt: serverTimestamp(),
      });
      setPhoto(data);
      setMessage('الصورة اتحفظت ✓');
    } catch {
      setMessage('تعذر حفظ الصورة. جرّب صورة أصغر أو بلّغ الإدارة.');
    }
  };

  if (!editable && !photo) return null;
  return (
    <div className="flex items-center gap-3">
      {photo ? (
        <img src={photo} alt="صورة الفني" className="w-16 h-16 rounded-full object-cover border-2 border-[#0B57C2]" />
      ) : (
        <div className="w-16 h-16 rounded-full bg-[#D9E4F5] grid place-items-center text-2xl">فني</div>
      )}
      {editable && (
        <label className="h-11 px-4 rounded-xl bg-[#0B57C2] text-white text-sm font-bold inline-flex items-center cursor-pointer">
          {photo ? 'غيّر صورتي' : 'ضيف صورتك'}
          <input type="file" accept="image/*" className="sr-only" onChange={(e) => void pick(e.target.files?.[0])} />
        </label>
      )}
      {message && <span className="text-xs font-bold">{message}</span>}
    </div>
  );
}
