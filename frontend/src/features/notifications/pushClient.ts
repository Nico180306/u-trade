import { deletePushSubscription, type PushSubscriptionCreateRequest } from './api'

export type PushPermissionState = NotificationPermission | 'unsupported'

export class PushClientError extends Error {
  readonly code:
    | 'UNSUPPORTED'
    | 'IOS_INSTALL_REQUIRED'
    | 'PERMISSION_DENIED'
    | 'PERMISSION_DISMISSED'
    | 'SW_UNAVAILABLE'
    | 'INVALID_SUBSCRIPTION'

  constructor(
    code:
      | 'UNSUPPORTED'
      | 'IOS_INSTALL_REQUIRED'
      | 'PERMISSION_DENIED'
      | 'PERMISSION_DISMISSED'
      | 'SW_UNAVAILABLE'
      | 'INVALID_SUBSCRIPTION',
    message: string,
  ) {
    super(message)
    this.name = 'PushClientError'
    this.code = code
  }
}

/** Convierte una llave pública VAPID en base64url (sin padding) a `Uint8Array` para PushManager. */
export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const buffer = new ArrayBuffer(rawData.length)
  const outputArray = new Uint8Array(buffer)
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

function arrayBufferToBase64Url(buffer: ArrayBuffer | null): string {
  if (!buffer) return ''
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i])
  }
  return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  )
}

export function getNotificationPermission(): PushPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported'
  }
  return Notification.permission
}

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent || ''
  const isClassicIos = /iPad|iPhone|iPod/i.test(ua)
  const isIpadOs = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1
  return isClassicIos || isIpadOs
}

export function isStandaloneDisplayMode(): boolean {
  if (typeof window === 'undefined') return false
  const nav = navigator as Navigator & { standalone?: boolean }
  if (nav.standalone === true) return true
  return typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches
}

/** En iOS Safari las notificaciones Web Push solo están disponibles cuando la PWA está instalada. */
export function needsIosHomeScreenInstall(): boolean {
  return isIosDevice() && !isStandaloneDisplayMode()
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    let settled = false
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true
        resolve(null)
      }
    }, ms)
    promise.then(
      (value) => {
        if (!settled) {
          settled = true
          window.clearTimeout(timer)
          resolve(value)
        }
      },
      () => {
        if (!settled) {
          settled = true
          window.clearTimeout(timer)
          resolve(null)
        }
      },
    )
  })
}

async function getServiceWorkerRegistration(timeoutMs = 4000): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null
  }
  try {
    const existing = await navigator.serviceWorker.getRegistration()
    if (existing) {
      return existing
    }
  } catch {
    // Continúa intentando con `ready`.
  }
  return withTimeout(navigator.serviceWorker.ready, timeoutMs)
}

export async function getExistingPushSubscription(timeoutMs = 2500): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null
  const registration = await getServiceWorkerRegistration(timeoutMs)
  if (!registration || !registration.pushManager) return null
  try {
    return await registration.pushManager.getSubscription()
  } catch {
    return null
  }
}

function extractSubscriptionPayload(subscription: PushSubscription): PushSubscriptionCreateRequest {
  const json = typeof subscription.toJSON === 'function' ? subscription.toJSON() : {}
  const p256dh = json.keys?.p256dh || arrayBufferToBase64Url(subscription.getKey('p256dh'))
  const auth = json.keys?.auth || arrayBufferToBase64Url(subscription.getKey('auth'))
  if (!subscription.endpoint || !p256dh || !auth) {
    throw new PushClientError(
      'INVALID_SUBSCRIPTION',
      'El navegador devolvió una suscripción push incompleta. Intenta de nuevo.',
    )
  }
  return {
    endpoint: subscription.endpoint,
    keys: { p256dh, auth },
    user_agent: (navigator.userAgent || '').slice(0, 255),
  }
}

/**
 * Solicita permiso (solo tras acción explícita del usuario) y suscribe el navegador al servicio push.
 */
export async function subscribeCurrentDevice(publicKey: string): Promise<PushSubscriptionCreateRequest> {
  if (needsIosHomeScreenInstall()) {
    throw new PushClientError(
      'IOS_INSTALL_REQUIRED',
      'Instala U-Trade en tu pantalla de inicio para activar las notificaciones en iOS.',
    )
  }
  if (!isPushSupported()) {
    throw new PushClientError(
      'UNSUPPORTED',
      'Este navegador no admite notificaciones push.',
    )
  }

  let permission: NotificationPermission = Notification.permission
  if (permission === 'default') {
    permission = await Notification.requestPermission()
  }
  if (permission === 'denied') {
    throw new PushClientError(
      'PERMISSION_DENIED',
      'Bloqueaste las notificaciones en tu navegador. Actívalas desde los ajustes del sitio.',
    )
  }
  if (permission !== 'granted') {
    throw new PushClientError(
      'PERMISSION_DISMISSED',
      'No se otorgó permiso para enviar notificaciones.',
    )
  }

  const registration = await getServiceWorkerRegistration(5000)
  if (!registration || !registration.pushManager) {
    throw new PushClientError(
      'SW_UNAVAILABLE',
      'El servicio en segundo plano todavía no está listo. Recarga la página e intenta de nuevo.',
    )
  }

  let subscription = await registration.pushManager.getSubscription()
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    })
  }

  return extractSubscriptionPayload(subscription)
}

/**
 * Desactiva la suscripción actual en backend y en el navegador.
 * Pensada para usarse tanto al apagar el switch como en el cierre de sesión (best-effort).
 */
export async function unsubscribeCurrentDeviceBestEffort(): Promise<void> {
  if (!isPushSupported()) return
  const subscription = await getExistingPushSubscription(1500)
  if (!subscription) return

  if (subscription.endpoint) {
    try {
      await deletePushSubscription(subscription.endpoint)
    } catch {
      // Best-effort: nunca bloquea el cierre de sesión ni la desactivación local.
    }
  }

  try {
    await subscription.unsubscribe()
  } catch {
    // Best-effort.
  }
}
