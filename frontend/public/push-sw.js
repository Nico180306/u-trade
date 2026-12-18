/* global self, clients */
// Manejador Web Push importado por el Service Worker de Workbox (`importScripts: ['/push-sw.js']`).

function resolveSafeUrl(rawUrl) {
  const fallback = new URL('/', self.location.origin).href
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return fallback
  }
  try {
    const parsed = new URL(rawUrl, self.location.origin)
    if (parsed.origin !== self.location.origin) {
      return fallback
    }
    return parsed.href
  } catch {
    return fallback
  }
}

function parsePushPayload(data) {
  if (!data) {
    return {
      title: 'U-Trade',
      body: 'Tienes una nueva notificación en U-Trade.',
      url: '/',
      tag: 'utrade-general',
    }
  }

  try {
    const parsed = data.json()
    if (parsed && typeof parsed === 'object') {
      return {
        title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title : 'U-Trade',
        body: typeof parsed.body === 'string' ? parsed.body : '',
        url: typeof parsed.url === 'string' ? parsed.url : '/',
        tag: typeof parsed.tag === 'string' && parsed.tag.trim() ? parsed.tag : undefined,
      }
    }
  } catch {
    // Fallback si el payload llega como texto plano.
  }

  let fallbackText = ''
  try {
    fallbackText = data.text()
  } catch {
    fallbackText = ''
  }

  return {
    title: 'U-Trade',
    body: fallbackText || 'Tienes una nueva notificación en U-Trade.',
    url: '/',
    tag: 'utrade-general',
  }
}

self.addEventListener('push', (event) => {
  const payload = parsePushPayload(event.data)
  const options = {
    body: payload.body,
    icon: '/icons/icon-192.png',
    badge: '/icons/favicon-32.png',
    data: { url: payload.url },
  }
  if (payload.tag) {
    options.tag = payload.tag
  }

  event.waitUntil(self.registration.showNotification(payload.title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const rawUrl =
    event.notification && event.notification.data && typeof event.notification.data.url === 'string'
      ? event.notification.data.url
      : '/'
  const targetUrl = resolveSafeUrl(rawUrl)

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windowClients) => {
      const sameOriginClient = windowClients.find((client) => {
        try {
          return new URL(client.url).origin === self.location.origin
        } catch {
          return false
        }
      })

      if (sameOriginClient) {
        try {
          if (sameOriginClient.url !== targetUrl && 'navigate' in sameOriginClient) {
            await sameOriginClient.navigate(targetUrl)
          }
        } catch {
          // Si navigate falla (ej. cliente restringido), igualmente enfocamos la pestaña.
        }
        return sameOriginClient.focus()
      }

      if (clients.openWindow) {
        return clients.openWindow(targetUrl)
      }
      return undefined
    }),
  )
})
