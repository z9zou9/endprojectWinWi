import { useEffect, useRef } from "react";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

let notificationAudio: HTMLAudioElement | null = null;
function getNotificationAudio(): HTMLAudioElement {
  if (!notificationAudio) {
    notificationAudio = new Audio(`${BASE}/sounds/notification.wav`);
    notificationAudio.volume = 0.7;
  }
  return notificationAudio;
}

function playNotificationSound() {
  try {
    const audio = getNotificationAudio();
    audio.currentTime = 0;
    audio.play().catch(() => {});
  } catch {
    // silently ignore — audio may not be allowed
  }
}

async function getVapidPublicKey(): Promise<string | null> {
  try {
    const res = await fetch(`${BASE}/api/push/vapid-public-key`);
    if (!res.ok) return null;
    const data = await res.json();
    return data.publicKey ?? null;
  } catch {
    return null;
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)));
}

async function subscribe(reg: ServiceWorkerRegistration, publicKey: string): Promise<void> {
  const existing = await reg.pushManager.getSubscription();
  if (existing) {
    await sendToServer(existing);
    return;
  }
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(publicKey),
  });
  await sendToServer(sub);
}

async function sendToServer(sub: PushSubscription): Promise<void> {
  try {
    await fetch(`${BASE}/api/push/subscribe`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(sub.toJSON()),
    });
  } catch {
    // silently fail — will retry next session
  }
}

export function usePushNotifications(isLoggedIn: boolean): void {
  const attempted = useRef(false);

  // Listen for service worker messages (e.g. play notification sound)
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    const handleMessage = (event: MessageEvent) => {
      if (event.data?.type === "PLAY_NOTIFICATION_SOUND") {
        playNotificationSound();
      }
    };

    navigator.serviceWorker.addEventListener("message", handleMessage);
    return () => navigator.serviceWorker.removeEventListener("message", handleMessage);
  }, []);

  // Silently register push subscription if permission is already granted
  // (the NotificationPermissionModal handles requesting permission)
  useEffect(() => {
    if (!isLoggedIn || attempted.current) return;
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
    if (!("Notification" in window) || Notification.permission !== "granted") return;

    attempted.current = true;

    const register = async () => {
      try {
        const publicKey = await getVapidPublicKey();
        if (!publicKey) return;

        // scope: `${BASE}/` resolves to `/` when app is at root (BASE = ""),
        // ensuring the service worker covers the full origin as expected.
        const reg = await navigator.serviceWorker.register(`${BASE}/sw.js`, { scope: `${BASE}/` });
        await navigator.serviceWorker.ready;

        await subscribe(reg, publicKey);
      } catch {
        // silently fail
      }
    };

    register();
  }, [isLoggedIn]);
}
