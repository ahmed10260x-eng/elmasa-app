import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import { auth, db } from '../firebase';

export const CUSTOMER_RATING_TAGS = [
  'دفع في ميعاده',
  'كان موجود في الميعاد',
  'اتأخر في الدفع',
  'لغى بعد ما الفني وصل',
] as const;

export type CustomerRatingTag = (typeof CUSTOMER_RATING_TAGS)[number];

export interface CustomerRatingRecord {
  requestId: string;
  technicianId: string;
  phone: string;
  stars: number;
  tags: CustomerRatingTag[];
  createdAt: string;
}

export interface CustomerPhoneSummary {
  phone: string;
  count: number;
  avgStars: number;
  tagCounts: Record<string, number>;
}

const TECH_UIDS_COLLECTION = 'tech_uids';
const CUSTOMER_RATINGS_COLLECTION = 'customer_ratings';
const TECH_PHOTOS_COLLECTION = 'technician_photos';
const MAX_PHOTO_DATA_URL_LEN = 385_000;

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export function normalizePhoneKey(phone: string): string {
  return (phone || '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, '');
}

/**
 * Ensures tech_uids/{uid} exists with exact contract required by firestore.rules
 * so approved technicians can read customer_ratings.
 */
export async function ensureTechUidDoc(technicianId: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || !technicianId) return;
  try {
    const ref = doc(db, TECH_UIDS_COLLECTION, uid);
    const snap = await getDoc(ref);
    if (snap.exists() && snap.data()?.technicianId === technicianId) {
      return;
    }
    await setDoc(ref, { technicianId });
  } catch {
    // Non-blocking: will retry next session if offline or unapproved
  }
}

/**
 * Compresses an image file into a JPEG data URL strictly under 400,000 chars
 * (the exact limit enforced by firestore.rules on technician_photos).
 */
export async function compressTechnicianPhoto(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('READ_FAILED'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('IMAGE_LOAD_FAILED'));
    el.src = dataUrl;
  });

  const maxSide = 480;
  let w = img.width || maxSide;
  let h = img.height || maxSide;
  if (w > maxSide || h > maxSide) {
    if (w >= h) {
      h = Math.round((h * maxSide) / w);
      w = maxSide;
    } else {
      w = Math.round((w * maxSide) / h);
      h = maxSide;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('CANVAS_UNAVAILABLE');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  let quality = 0.82;
  let result = canvas.toDataURL('image/jpeg', quality);
  while (result.length > MAX_PHOTO_DATA_URL_LEN && quality > 0.35) {
    quality -= 0.1;
    result = canvas.toDataURL('image/jpeg', quality);
  }
  if (result.length > MAX_PHOTO_DATA_URL_LEN) {
    const small = document.createElement('canvas');
    small.width = Math.round(w * 0.7);
    small.height = Math.round(h * 0.7);
    const sctx = small.getContext('2d');
    if (sctx) {
      sctx.fillStyle = '#FFFFFF';
      sctx.fillRect(0, 0, small.width, small.height);
      sctx.drawImage(canvas, 0, 0, small.width, small.height);
      result = small.toDataURL('image/jpeg', 0.65);
    }
  }
  if (result.length > MAX_PHOTO_DATA_URL_LEN) {
    throw new Error('PHOTO_TOO_LARGE');
  }
  return result;
}

export async function uploadTechnicianPhoto(
  technicianId: string,
  file: File
): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('AUTH_REQUIRED');
  const photo = await compressTechnicianPhoto(file);
  await setDoc(doc(db, TECH_PHOTOS_COLLECTION, technicianId), {
    photo,
    authUid: uid,
    updatedAt: serverTimestamp(),
  });
  return photo;
}

export async function fetchTechnicianPhoto(technicianId: string): Promise<string | null> {
  if (!technicianId) return null;
  try {
    const snap = await getDoc(doc(db, TECH_PHOTOS_COLLECTION, technicianId));
    if (!snap.exists()) return null;
    const val = snap.data()?.photo;
    return typeof val === 'string' && val.startsWith('data:image/') ? val : null;
  } catch {
    return null;
  }
}

export async function fetchTechnicianPhotosMap(
  technicianIds: string[]
): Promise<Record<string, string>> {
  const unique = Array.from(new Set(technicianIds.filter(Boolean))).slice(0, 40);
  const entries = await Promise.all(
    unique.map(async (id) => {
      const photo = await fetchTechnicianPhoto(id);
      return photo ? ([id, photo] as const) : null;
    })
  );
  const map: Record<string, string> = {};
  for (const entry of entries) {
    if (entry) map[entry[0]] = entry[1];
  }
  return map;
}

export async function submitCustomerRating(input: {
  requestId: string;
  technicianId: string;
  phone: string;
  stars: number;
  tags: CustomerRatingTag[];
}): Promise<CustomerRatingRecord> {
  const allowedSet = new Set<string>(CUSTOMER_RATING_TAGS);
  const cleanTags = Array.from(new Set(input.tags))
    .filter((t): t is CustomerRatingTag => allowedSet.has(t))
    .slice(0, 4);
  const intStars = Math.min(5, Math.max(1, Math.round(input.stars)));

  await setDoc(doc(db, CUSTOMER_RATINGS_COLLECTION, input.requestId), {
    technicianId: input.technicianId,
    phone: input.phone,
    stars: intStars,
    tags: cleanTags,
    createdAt: serverTimestamp(),
  });

  return {
    requestId: input.requestId,
    technicianId: input.technicianId,
    phone: input.phone,
    stars: intStars,
    tags: cleanTags,
    createdAt: new Date().toISOString(),
  };
}

export async function fetchCustomerRatings(): Promise<CustomerRatingRecord[]> {
  try {
    const snap = await getDocs(collection(db, CUSTOMER_RATINGS_COLLECTION));
    const list: CustomerRatingRecord[] = [];
    for (const d of snap.docs.slice(0, 300)) {
      const data = d.data();
      const rawTags = Array.isArray(data.tags) ? data.tags : [];
      const tags = rawTags.filter((t): t is CustomerRatingTag =>
        (CUSTOMER_RATING_TAGS as readonly string[]).includes(String(t))
      );
      list.push({
        requestId: d.id,
        technicianId: String(data.technicianId ?? ''),
        phone: String(data.phone ?? ''),
        stars: Math.min(5, Math.max(1, Number(data.stars) || 0)),
        tags,
        createdAt: toIso(data.createdAt),
      });
    }
    return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    return [];
  }
}

export function buildCustomerSummaryByPhone(
  ratings: CustomerRatingRecord[]
): Record<string, CustomerPhoneSummary> {
  const grouped: Record<string, { sum: number; count: number; phone: string; tagCounts: Record<string, number> }> = {};
  for (const r of ratings) {
    const key = normalizePhoneKey(r.phone);
    if (!key) continue;
    if (!grouped[key]) {
      grouped[key] = { sum: 0, count: 0, phone: r.phone, tagCounts: {} };
    }
    grouped[key].sum += r.stars;
    grouped[key].count += 1;
    for (const tag of r.tags) {
      grouped[key].tagCounts[tag] = (grouped[key].tagCounts[tag] ?? 0) + 1;
    }
  }
  const result: Record<string, CustomerPhoneSummary> = {};
  for (const [k, v] of Object.entries(grouped)) {
    result[k] = {
      phone: v.phone,
      count: v.count,
      avgStars: Math.round((v.sum / v.count) * 10) / 10,
      tagCounts: v.tagCounts,
    };
  }
  return result;
}

export async function fetchCustomerRatingsCountSafe(): Promise<number> {
  try {
    const snap = await getDocs(collection(db, CUSTOMER_RATINGS_COLLECTION));
    return Math.min(snap.size, 300);
  } catch {
    return 0;
  }
}
