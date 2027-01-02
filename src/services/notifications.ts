const LOGO_URL = '/assets/aistudio/___________________________1c54099b.png';
const PREF_KEY = 'almasa_tech_notifications_enabled_v1';

export type TechNotificationState = 'unsupported' | 'default' | 'granted' | 'denied';

export function getTechNotificationPermission(): TechNotificationState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export function isTechNotificationPrefEnabled(): boolean {
  try {
    return window.localStorage.getItem(PREF_KEY) === '1';
  } catch {
    return false;
  }
}

export function setTechNotificationPrefEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(PREF_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

export async function requestTechNotificationPermission(): Promise<TechNotificationState> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    if (result === 'granted') {
      setTechNotificationPrefEnabled(true);
      void tryRegisterPushSubscription();
    }
    return result;
  } catch {
    return Notification.permission;
  }
}

export function playOrderAlertChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const freqs = [587.33, 880];
    freqs.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.14);
      gain.gain.setValueAtTime(0.001, now + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.14, now + i * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.26);
    });
    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 700);
  } catch {
    // Ignore autoplay restrictions
  }
}

export async function showTechOrderNotification(input: {
  title: string;
  body: string;
  tag: string;
  url?: string;
}): Promise<boolean> {
  playOrderAlertChime();
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') return false;

  const targetUrl = input.url || '/';
  const options: NotificationOptions = {
    body: input.body,
    icon: LOGO_URL,
    badge: LOGO_URL,
    tag: input.tag,
    dir: 'rtl',
    lang: 'ar',
    data: { url: targetUrl },
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(input.title, options);
        return true;
      }
    }
  } catch {
    // Fallback to Window Notification below
  }

  try {
    const n = new Notification(input.title, options);
    n.onclick = () => {
      window.focus();
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i += 1) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

export async function tryRegisterPushSubscription(): Promise<PushSubscription | null> {
  const vapidPublicKey = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined)?.trim();
  if (!vapidPublicKey) return null;
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return null;
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    const existing = await reg.pushManager.getSubscription();
    if (existing) return existing;
    return await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
    });
  } catch {
    return null;
  }
}

export function isWebPushConfigured(): boolean {
  return Boolean((import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined)?.trim());
}
