import { addDoc, collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../firebase';

export interface LedgerEntry {
  id: string;
  customerName: string;
  phone: string;
  amount: number; // موجب = دين على العميل، سالب = دفعة منه
  note: string;
  createdAt: Date;
}

const col = (uid: string, name: 'costs' | 'ledger') => collection(db, 'partner_books', uid, name);

export const subscribeCosts = (
  uid: string,
  onData: (costs: Record<string, number>) => void,
  onError: (e: Error) => void
) =>
  onSnapshot(
    col(uid, 'costs'),
    (s) => onData(Object.fromEntries(s.docs.map((d) => [d.id, Number(d.data().cost) || 0]))),
    onError
  );

export const saveCost = (uid: string, productId: string, cost: number) =>
  setDoc(doc(col(uid, 'costs'), productId), { cost });

export const subscribeLedger = (
  uid: string,
  onData: (entries: LedgerEntry[]) => void,
  onError: (e: Error) => void
) =>
  onSnapshot(
    col(uid, 'ledger'),
    (s) =>
      onData(
        s.docs
          .map((d) => {
            const x = d.data({ serverTimestamps: 'estimate' });
            return {
              id: d.id,
              customerName: String(x.customerName ?? ''),
              phone: String(x.phone ?? ''),
              amount: Number(x.amount) || 0,
              note: String(x.note ?? ''),
              createdAt: x.createdAt?.toDate?.() ?? new Date(),
            };
          })
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      ),
    onError
  );

export const addLedgerEntry = (uid: string, e: Omit<LedgerEntry, 'id' | 'createdAt'>) =>
  addDoc(col(uid, 'ledger'), { ...e, createdAt: serverTimestamp() });

export const deleteLedgerEntry = (uid: string, id: string) => deleteDoc(doc(col(uid, 'ledger'), id));
