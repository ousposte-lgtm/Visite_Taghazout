// ══════════════════════════════════════════════════════
// VISITE TAGHAZOUT — Service Worker
// Strategy:
//   • Static assets  → Cache-first (fast repeat loads)
//   • Firebase API   → Network-first (always fresh data)
//   • Product images → Stale-while-revalidate (fast + fresh)
//   • Offline        → Serve cached shell
// ══════════════════════════════════════════════════════

const CACHE_VERSION = 'vt-v8'  // bumped: forces fresh CSS/JS after placeholder removal
const STATIC_CACHE  = `${CACHE_VERSION}-static`
const IMAGE_CACHE   = `${CACHE_VERSION}-images`
const FONT_CACHE    = `${CACHE_VERSION}-fonts`

// Assets to pre-cache on install (the app shell)
const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
  '/logo.png',
]

// ── Install: pre-cache the app shell
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then(cache => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())   // activate immediately
  )
})

// ── Activate: delete old caches and take control
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(k => k.startsWith('vt-') && k !== STATIC_CACHE && k !== IMAGE_CACHE && k !== FONT_CACHE)
          .map(k => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  )
})

// ── Handle skip-waiting message from the app (sent on update)
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting()
})

// ── Fetch: route requests to the right strategy
self.addEventListener('fetch', event => {
  const { request } = event
  const url = new URL(request.url)

  // Skip non-GET requests and browser extensions
  if (request.method !== 'GET') return
  if (!url.protocol.startsWith('http')) return

  // ── Supabase API → Network-first, no cache
  if (url.hostname.includes('supabase.co') ||
      url.hostname.includes('supabase.in')) {
    event.respondWith(networkFirst(request, null))
    return
  }

  // ── Google Fonts CSS → Cache-first (versioned URLs)
  if (url.hostname === 'fonts.googleapis.com') {
    event.respondWith(cacheFirst(request, FONT_CACHE))
    return
  }

  // ── Google Fonts files → Cache-first
  if (url.hostname === 'fonts.gstatic.com') {
    event.respondWith(cacheFirst(request, FONT_CACHE))
    return
  }

  // ── Product images (base64 stored in Firebase) — skip SW cache
  // These are served inline from Firebase data, not as separate requests

  // ── Story / hero images → Stale-while-revalidate
  if (url.pathname.match(/\.(jpg|jpeg|png|webp|gif|svg)$/i) &&
      url.hostname === self.location.hostname) {
    event.respondWith(staleWhileRevalidate(request, IMAGE_CACHE))
    return
  }

  // ── Video → Network only (too large to cache)
  if (url.pathname.match(/\.(mp4|webm|ogg)$/i)) {
    return  // let browser handle range requests natively
  }

  // ── App shell (JS, CSS, HTML, manifest) → Cache-first with offline fallback
  // Never intercept /admin — let Firebase serve the correct admin.html
  if (url.hostname === self.location.hostname) {
    if (url.pathname === '/admin' || url.pathname.startsWith('/admin.html')) {
      return  // pass through to network
    }
    event.respondWith(cacheFirst(request, STATIC_CACHE, '/index.html'))
    return
  }

  // ── Everything else → Network with no caching
})

// ══════════════════════════════════════
// Caching strategies
// ══════════════════════════════════════

// Cache-first: return from cache, fetch if missing, store in cache
async function cacheFirst(request, cacheName, fallbackUrl = null) {
  const cache = await caches.open(cacheName)
  const cached = await cache.match(request)
  if (cached) return cached

  try {
    const response = await fetch(request)
    if (response.ok) {
      cache.put(request, response.clone())
    }
    return response
  } catch {
    if (fallbackUrl) {
      const fallback = await cache.match(fallbackUrl)
      if (fallback) return fallback
    }
    return new Response('Offline — content not available', {
      status: 503,
      headers: { 'Content-Type': 'text/plain' }
    })
  }
}

// Network-first: always try network, fall back to cache
async function networkFirst(request, cacheName) {
  try {
    const response = await fetch(request)
    if (cacheName && response.ok) {
      const cache = await caches.open(cacheName)
      cache.put(request, response.clone())
    }
    return response
  } catch {
    if (cacheName) {
      const cache = await caches.open(cacheName)
      const cached = await cache.match(request)
      if (cached) return cached
    }
    return new Response('[]', {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    })
  }
}

// Stale-while-revalidate: return cache immediately, refresh in background
async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName)
  const cached = await cache.match(request)

  // Kick off network fetch in background regardless
  const networkFetch = fetch(request).then(response => {
    if (response.ok) cache.put(request, response.clone())
    return response
  }).catch(() => null)

  return cached || await networkFetch
}
