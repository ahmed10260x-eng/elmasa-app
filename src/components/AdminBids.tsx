import { useEffect, useState } from 'react';
import { OrderBid, ServiceRequest, Technician } from '../data/services';
import { assignTechnicianToRequestInFirestore, fetchBidsForOrder } from '../services/requestsApi';

// عروض الفنيين على طلب سجلته الإدارة
export function AdminBids({ order, technicians }: { order: ServiceRequest; technicians: Technician[] }) {
  const [bids, setBids] = useState<OrderBid[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = () => {
    setError('');
    fetchBidsForOrder(order.referenceCode).then(setBids).catch(() => setError('تعذر تحميل العروض.'));
  };
  useEffect(load, [order.referenceCode]);

  const choose = async (bid: OrderBid) => {
    const tech = technicians.find((t) => t.id === bid.technicianId);
    if (!tech) return setError('الفني ده مش موجود في القائمة.');
    setBusy(true);
    try {
      // التوجيه بالسعر بيحسب نسبة التطبيق ويسجلها
      await assignTechnicianToRequestInFirestore(order, tech, 'assigned', bid.proposedPrice);
    } catch {
      setError('تعذر توجيه الطلب.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-3 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] text-xs space-y-2">
      <div className="flex justify-between font-bold">
        <span>عروض الفنيين (للإدارة بس): {bids?.length ?? '…'}</span>
        <button type="button" onClick={load} className="text-[#0B57C2] cursor-pointer">تحديث</button>
      </div>
      {bids?.map((b) => (
        <div key={b.id} className="flex flex-wrap items-center gap-2">
          <strong>{b.technicianName}</strong>
          <span>{b.proposedPrice.toLocaleString('ar-EG')} ج.م</span>
          <span className="flex-1">{b.message}</span>
          <button type="button" disabled={busy} onClick={() => void choose(b)}
            className="h-8 px-3 rounded-lg bg-[#0B57C2] text-white font-bold cursor-pointer disabled:opacity-50">
            اختيار وتوجيه
          </button>
        </div>
      ))}
      {error && <p role="alert" className="text-[#B91C1C] font-bold">{error}</p>}
    </div>
  );
}
