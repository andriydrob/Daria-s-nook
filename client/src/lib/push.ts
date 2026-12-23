import { endpoints } from '../api/endpoints'

export type PushState = 'unsupported' | 'ios-install' | 'denied' | 'off' | 'on'

// The endpoint this app last registered. iOS may hand out a new one; the server then drops the old,
// or the device would get every message twice
const STORED_ENDPOINT = 'nook-push-endpoint'

async function register(subscription: PushSubscription) {
  const previous = localStorage.getItem(STORED_ENDPOINT)
  await endpoints.subscribePush({ ...subscription.toJSON(), replaces: previous && previous !== subscription.endpoint ? previous : undefined })
  localStorage.setItem(STORED_ENDPOINT, subscription.endpoint)
}

/** On every app start: tells the server if this device's endpoint changed since last time. */
export async function syncPush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return
  if (Notification.permission !== 'granted') return
  const subscription = await (await navigator.serviceWorker.ready).pushManager.getSubscription()
  if (subscription && subscription.endpoint !== localStorage.getItem(STORED_ENDPOINT)) await register(subscription)
}

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches

/** Can this device get notifications right now, and has it subscribed? */
export async function pushState(): Promise<PushState> {
  // iOS Safari only exposes PushManager to apps added to the Home Screen
  if (isIos() && !isStandalone()) return 'ios-install'
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  const registration = await navigator.serviceWorker.ready
  return (await registration.pushManager.getSubscription()) ? 'on' : 'off'
}

/** Asks for permission (must run from a tap) and registers this device with the server. */
export async function enablePush(): Promise<PushState> {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off'
  const [{ publicKey }, registration] = await Promise.all([endpoints.pushKey(), navigator.serviceWorker.ready])
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(publicKey) }))
  await register(subscription)
  return 'on'
}

/** Stops notifications on this device only; other devices keep theirs. */
export async function disablePush() {
  const registration = await navigator.serviceWorker.ready
  const subscription = await registration.pushManager.getSubscription()
  localStorage.removeItem(STORED_ENDPOINT)
  if (!subscription) return
  await endpoints.unsubscribePush(subscription.endpoint).catch(() => {}) // the server forgets dead endpoints on its own
  await subscription.unsubscribe()
}

/** VAPID keys travel as base64url; the browser wants raw bytes. */
function base64UrlToBytes(value: string) {
  const base64 = (value + '='.repeat((4 - (value.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
}
