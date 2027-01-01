// العميل من غير تسجيل: بياناته وأرقام طلباته محفوظة على جهازه بس
const KEY = 'almasa-guest';

export interface GuestProfile {
  name: string;
  phone: string;
  area: string;
  address: string;
  codes: string[];
}

export function loadGuest(): GuestProfile | null {
  try {
    const g = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return g && typeof g.phone === 'string' && Array.isArray(g.codes) ? g : null;
  } catch {
    return null;
  }
}

export function saveGuest(r: {
  customerName: string; phone: string; area: string; address: string; referenceCode: string;
}): void {
  try {
    const codes = [r.referenceCode, ...(loadGuest()?.codes ?? []).filter((c) => c !== r.referenceCode)].slice(0, 20);
    localStorage.setItem(KEY, JSON.stringify({
      name: r.customerName, phone: r.phone, area: r.area, address: r.address, codes,
    }));
  } catch {
    // التخزين غير متاح
  }
}

export function clearGuest(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // التخزين غير متاح
  }
}

// علامة الطلب اللي الإدارة سجلته: عروض الفنيين عليه تروح للإدارة
export const ADMIN_MARK = 'طلب الإدارة';
