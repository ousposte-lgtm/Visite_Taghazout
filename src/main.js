import './style.css'
import { subscribeProducts as _subscribe, getProducts as _fetchProducts } from './supabase.js'

// ══════════════════════════════════════════════════════
// FAST LOADING
// Reads from /products (same path as admin).
// Uses REST API to avoid Firebase SDK connection overhead.
// Strips images from cache to keep metadata fast on repeat visits.
// ══════════════════════════════════════════════════════

window._vtProducts = []

// ── All module-level state declared at top to avoid TDZ errors.
// JS IIFEs execute in order — any 'let' declared below an IIFE that
// references it causes a ReferenceError. Keep all state here.
let _cardRenderIndex = 0
let _currentPage = 'home'
let currentFilter = 'all'
let _galleryImages = []
let _galleryIndex = 0
let currentOrderProduct = ''
let cart = JSON.parse(localStorage.getItem('vt_cart') || '[]')


// ── HTML escape — prevents XSS when inserting Firebase data into innerHTML
function esc(str) {
  if (str == null) return ''
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
}



// ── STEP 1: Show cached metadata instantly (0ms, no network)
// Invalidate stale cache if written before 'featured' field existed
// ── Cache key: bump this string to invalidate all old caches instantly
const CACHE_KEY = 'vt_cache_v4'  // v4: strips emoji from cache, forces fresh SW

// ── STEP 1: Render from cache instantly (0ms) so products are visible on refresh.
// The cache stores only product metadata (no base64 images) to stay well under
// localStorage quota. Firebase data arrives ~300ms later and re-renders with images.
;(function loadFromCache() {
  try {
    // Clean up old cache keys from previous versions
    localStorage.removeItem('vt_meta_cache')
    localStorage.removeItem('vt_products')
    localStorage.removeItem('vt_img_cache')

    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed) || parsed.length === 0) return

    // Populate in-memory store from cache so renders have data immediately
    window._vtProducts = parsed
    // Do NOT set _firebaseLoaded — skeleton guards will still show skeletons
    // for grids that haven't rendered yet, while grids with cached data render instantly
  } catch(e) {
    try { localStorage.removeItem(CACHE_KEY) } catch(_) {}
  }
})()

// ── processProducts: update memory + cache + re-render everything
function processProducts(raw) {
  window._vtProducts = raw

  // Persist metadata only (strip base64 images to stay within localStorage limits)
  try {
    // Strip img/imgs (too large) AND emoji (prevents placeholder render from stale cache)
    const metaOnly = raw.map(({ img, imgs, emoji, ...meta }) => ({ ...meta, img: null, imgs: [] }))
    localStorage.setItem(CACHE_KEY, JSON.stringify(metaOnly))
  } catch(e) {
    try { localStorage.removeItem(CACHE_KEY) } catch(_) {}
  }

  // Mark loaded BEFORE rendering so skeleton guard never fires on real data
  window._firebaseLoaded = true

  renderHomeFeatured()
  renderProductsPage()
}

// ── STEP 2: Subscribe to real-time Firebase updates.
// onValue fires immediately with current data, then fires again on every
// add / edit / delete — so the shop page always matches Firebase exactly.
// A fast REST pre-fetch runs in parallel to bring image data before the
// SDK WebSocket connects (typically ~200ms faster on first load).
;(function subscribeProducts() {
  // Subscribe to real-time changes from Supabase.
  // _subscribe calls processProducts on initial load and every change.
  _subscribe(raw => processProducts(raw))
})()

// Inject images into rendered cards without re-rendering
function injectImages(imageCache) {
  if (!imageCache) return
  Object.entries(imageCache).forEach(([id, data]) => {
    const allImgs = (data.imgs && data.imgs.length) ? data.imgs : (data.img ? [data.img] : [])
    const src = allImgs[0]
    if (!src) return
    const p = window._vtProducts.find(x => String(x.id) === String(id))
    if (p) { p.img = src; p.imgs = allImgs }
    document.querySelectorAll(`[data-product-id="${id}"] .card-img-wrap`).forEach(wrap => {
      if (!wrap.querySelector('img')) {
        const img = document.createElement('img')
        img.className = 'card-img'
        img.loading = 'lazy'
        img.alt = ''
        img.src = src
        wrap.querySelector('.card-img-placeholder')?.remove()
        wrap.insertBefore(img, wrap.firstChild)
      }
    })
  })
}

// subscribeProducts() above replaces the old one-shot loadProducts() call

// ══════════════════════════════════════
// ── CART SYSTEM
// ══════════════════════════════════════

function saveCart() {
  localStorage.setItem('vt_cart', JSON.stringify(cart))
}

function getCartTotal() {
  return cart.reduce((sum, item) => sum + item.price * item.qty, 0)
}

function getCartCount() {
  return cart.reduce((sum, item) => sum + item.qty, 0)
}

function updateCartBadge() {
  const count = getCartCount()
  // Sync both badges
  const badges = [
    document.getElementById('navCartBadge'),
    document.getElementById('fabCartBadge')
  ]
  badges.forEach(badge => {
    if (!badge) return
    badge.textContent = count
    badge.style.display = count > 0 ? 'flex' : 'none'
  })
}

// Wire FAB click via JS to guarantee it always fires
document.addEventListener('DOMContentLoaded', () => {
  const fab = document.getElementById('fabCartBtn')
  if (fab) fab.addEventListener('click', () => openCart())
  const navBtn = document.getElementById('navCartBtn')
  if (navBtn) navBtn.addEventListener('click', () => openCart())
})

window.addToCart = function (id, selectedSize) {
  const p = getProducts().find(x => x.id === id)
  if (!p) return
  const size = selectedSize || 'L'
  const key = `${p.id}-${size}`
  const existing = cart.find(i => i.key === key)
  if (existing) {
    existing.qty += 1
  } else {
    cart.push({
      key,
      id: p.id,
      name: p.name,
      price: p.price,
      img: p.img || null,
      imgs: p.imgs || [],
      size,
      qty: 1
    })
  }
  saveCart()
  updateCartBadge()
  renderCartPanel()
  showToast(`✓ ${p.name} added to cart`)
}

window.removeFromCart = function (key) {
  cart = cart.filter(i => i.key !== key)
  saveCart()
  updateCartBadge()
  renderCartPanel()
}

window.updateQty = function (key, delta) {
  const item = cart.find(i => i.key === key)
  if (!item) return
  item.qty += delta
  if (item.qty <= 0) {
    cart = cart.filter(i => i.key !== key)
  }
  saveCart()
  updateCartBadge()
  renderCartPanel()
}

window.clearCart = function () {
  cart = []
  saveCart()
  updateCartBadge()
  renderCartPanel()
}

window.openCart = function () {
  closeMenu()
  backToCart() // always start at step 1
  document.getElementById('cartPanel').classList.add('open')
  document.getElementById('cartOverlay').classList.add('show')
  document.getElementById('fabCartBtn').style.display = 'none'
  document.body.style.overflow = 'hidden'
  renderCartPanel()
}

window.closeCart = function () {
  document.getElementById('cartPanel').classList.remove('open')
  document.getElementById('cartOverlay').classList.remove('show')
  document.getElementById('fabCartBtn').style.display = 'flex'
  document.body.style.overflow = ''
  backToCart()
}

window.goToCheckout = function () {
  if (cart.length === 0) return
  const step1 = document.getElementById('cartStep1')
  const step2 = document.getElementById('cartStep2')
  step1.style.display = 'none'
  step2.style.cssText = 'display:flex; height:100%;'
  document.getElementById('checkoutTotal').textContent = `MAD ${getCartTotal()}.00`
  // Push a history entry so the Android back button returns to cart step 1
  history.pushState({ page: _currentPage, cartStep: 'checkout' }, '', location.href)
}

window.backToCart = function () {
  const step1 = document.getElementById('cartStep1')
  const step2 = document.getElementById('cartStep2')
  if (step1) step1.style.display = 'flex'
  if (step2) step2.style.display = 'none'
}

window.sendOrderWhatsApp = function () {
  const name    = document.getElementById('co-name').value.trim()
  const phone   = document.getElementById('co-phone').value.trim()
  const city    = document.getElementById('co-city').value.trim()
  const address = document.getElementById('co-address').value.trim()
  const note    = document.getElementById('co-note').value.trim()

  if (!name || !phone || !city || !address) {
    showToast('Please fill in all required fields.')
    return
  }

  const lines = cart.map(i =>
    `  • ${i.name} (Size: ${i.size}) x${i.qty} — MAD ${i.price * i.qty}`
  ).join('\n')
  const total = getCartTotal()

  const msg = encodeURIComponent(
`Hello VISITE TAGHAZOUT! 🌊

━━━━━━━━━━━━━━━
👤 CUSTOMER DETAILS
━━━━━━━━━━━━━━━
Name: ${name}
Phone: ${phone}
City: ${city}
Address: ${address}${note ? `\nNote: ${note}` : ''}

━━━━━━━━━━━━━━━
🛒 ORDER DETAILS
━━━━━━━━━━━━━━━
${lines}

━━━━━━━━━━━━━━━
💰 TOTAL: MAD ${total}
━━━━━━━━━━━━━━━

Please confirm my order. شكراً! 🙏`
  )

  window.open(`https://wa.me/212688982289?text=${msg}`, '_blank')
}

function renderCartPanel() {
  const body = document.getElementById('cartBody')
  const footer = document.getElementById('cartFooter')
  if (!body) return

  if (cart.length === 0) {
    body.innerHTML = `
      <div class="cart-empty">
        <div class="cart-empty-icon">🛒</div>
        <p>Your cart is empty</p>
        <button class="cart-shop-btn" onclick="closeCart(); showPage('products')">Browse Collection →</button>
      </div>`
    footer.style.display = 'none'
    return
  }

  body.innerHTML = cart.map(item => {
    // Always look up the freshest image from live Firebase data
    const liveP = getProducts().find(x => x.id === item.id)
    const allImgs = liveP ? ((liveP.imgs && liveP.imgs.length) ? liveP.imgs : (liveP.img ? [liveP.img] : [])) : []
    const imgSrc = allImgs[0] || item.img || null
    const imgHtml = imgSrc
      ? `<img src="${imgSrc}" alt="${esc(item.name)}" style="width:100%;height:100%;object-fit:cover;border-radius:2px;">`
      : `<div class="card-spinner" style="position:relative;top:auto;left:auto;margin:auto;width:24px;height:24px;"></div>`
    return `
    <div class="cart-item">
      <div class="cart-item-img">
        ${imgHtml}
      </div>
      <div class="cart-item-info">
        <div class="cart-item-name">${esc(item.name)}</div>
        <div class="cart-item-meta">Size: ${esc(item.size)}</div>
        <div class="cart-item-price">MAD ${esc(String(item.price))}.00</div>
        <div class="cart-item-qty">
          <button class="qty-btn" onclick="updateQty('${item.key}', -1)">−</button>
          <span>${item.qty}</span>
          <button class="qty-btn" onclick="updateQty('${item.key}', 1)">+</button>
        </div>
      </div>
      <button class="cart-item-remove" onclick="removeFromCart('${item.key}')" title="Remove">✕</button>
    </div>`
  }).join('')

  footer.style.display = 'block'
  document.getElementById('cartTotal').textContent = `MAD ${getCartTotal()}.00`
}

// ── DATA
function getProducts() {
  return window._vtProducts || []
}

// ── NAVIGATION
// ── History & scroll management ──────────────────────────
const SCROLL_KEY = (page) => `vt_scroll_${page}`

// Save current page's scroll position before leaving
function saveScroll(page) {
  if (page) sessionStorage.setItem(SCROLL_KEY(page), String(window.scrollY))
}

// Restore scroll for a page, or go to top
function restoreScroll(page, smooth) {
  const saved = sessionStorage.getItem(SCROLL_KEY(page))
  if (saved && parseInt(saved) > 0) {
    // Defer so the page is fully painted before scrolling
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        window.scrollTo({ top: parseInt(saved), behavior: smooth ? 'smooth' : 'instant' })
      })
    })
  } else {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
}

// The page currently visible (tracked internally)

// Core display logic — does NOT touch history (called by showPage & popstate handler)
function _displayPage(page, opts = {}) {
  const { restoreScroll: doRestore = false, smooth = false, productId = null } = opts
  const incoming = document.getElementById('page-' + page)
  if (!incoming) return

  document.querySelectorAll('.page').forEach(p => p.classList.remove('active', 'page-entering'))

  incoming.classList.add('active')
  void incoming.offsetWidth
  incoming.classList.add('page-entering')

  closeMenu()
  if (page === 'products') renderProductsPage()
  if (page === 'home') renderHomeFeatured()

  if (doRestore) {
    restoreScroll(page, smooth)
  } else {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }

  _currentPage = page
}

// Public showPage — saves scroll of the outgoing page, pushes history
window.showPage = function (page, opts = {}) {
  if (page === _currentPage && page !== 'detail') return  // no-op if already there

  // Save scroll of the page we're leaving
  saveScroll(_currentPage)

  // Build the history state
  const state = { page, ...opts }
  const url = page === 'home' ? '/' : `#${page}`
  history.pushState(state, '', url)

  _displayPage(page, { restoreScroll: false })
}

// Browser / device back (and forward)
window.addEventListener('popstate', (e) => {
  const state = e.state
  const page = state?.page || 'home'
  const productId = state?.productId || null

  // If we pushed a checkout state, back button returns to cart step 1
  if (state?.cartStep === 'checkout') {
    backToCart()
    return
  }

  // If cart is open and user presses back, close it
  const cartPanel = document.getElementById('cartPanel')
  if (cartPanel && cartPanel.classList.contains('open')) {
    closeCart()
    return
  }

  saveScroll(_currentPage)

  if (page === 'detail' && productId) {
    window.viewProduct(productId, null, { historyPush: false })
  } else {
    _displayPage(page, { restoreScroll: true, smooth: true })
  }
})

// Seed initial history entry so we can always pop back to home
;(function initHistory() {
  const hash = location.hash
  let initPage = 'home'
  let initProductId = null

  if (hash.startsWith('#product-')) {
    initProductId = parseInt(hash.replace('#product-', ''))
    initPage = 'detail'
  } else if (hash === '#products') {
    initPage = 'products'
  }

  // Replace the current entry with the resolved page state
  history.replaceState({ page: initPage, productId: initProductId }, '', location.pathname + location.search + (initPage !== 'home' ? location.hash : ''))

  // If landing directly on a product or shop page, show it
  if (initPage === 'detail' && initProductId) {
    // Wait for products to load, then render
    const tryRender = () => {
      const products = window._vtProducts || []
      if (products.length) {
        window.viewProduct(initProductId, null, { historyPush: false })
      } else {
        setTimeout(tryRender, 100)
      }
    }
    setTimeout(tryRender, 200)
  } else if (initPage === 'products') {
    // Show the page frame immediately (nav, header, filter bar visible).
    // processProducts() will call renderProductsPage() once onValue fires,
    // which re-renders the grid with real data automatically.
    _displayPage('products')
  }
})()

window.toggleMenu = function () {
  const nav = document.getElementById('navLinks')
  const btn = document.getElementById('hamburgerBtn')
  const overlay = document.getElementById('navOverlay')
  const isOpen = nav.classList.contains('open')
  if (isOpen) {
    nav.classList.remove('open')
    btn.classList.remove('open')
    overlay.classList.remove('show')
    document.body.style.overflow = ''
  } else {
    nav.classList.add('open')
    btn.classList.add('open')
    overlay.classList.add('show')
    document.body.style.overflow = 'hidden'
  }
}

function closeMenu() {
  const nav = document.getElementById('navLinks')
  const btn = document.getElementById('hamburgerBtn')
  const overlay = document.getElementById('navOverlay')
  if (!nav) return
  nav.classList.remove('open')
  btn && btn.classList.remove('open')
  overlay && overlay.classList.remove('show')
  document.body.style.overflow = ''
}

window.scrollToSection = function (id) {
  closeMenu()
  // Navigate home (with history), then scroll to section
  const alreadyHome = _currentPage === 'home'
  if (!alreadyHome) window.showPage('home')
  setTimeout(() => {
    const el = document.getElementById(id)
    if (el) el.scrollIntoView({ behavior: 'smooth' })
  }, alreadyHome ? 0 : 400)
}

// ── Image reveal — called by onload / onerror on every card image
window._cardImgReady = function(img, ok) {
  try {
    const wrap = img.closest('.card-img-wrap')
    if (!wrap) return
    wrap.classList.remove('card-img-loading')
    const spinner = wrap.querySelector('.card-spinner')
    if (spinner) spinner.remove()
    if (ok && img.naturalWidth > 0) {
      img.classList.add('card-img-ready')   // triggers CSS fade-in (0.25s)
    } else {
      img.style.display = 'none'
    }
  } catch(e) {}
}

// ── RENDER CARDS
function makeCard(p) {
  const allImgs = (p.imgs && p.imgs.length) ? p.imgs : (p.img ? [p.img] : [])
  const imgSrc = allImgs[0] || null

  let imgHtml = ''
  let spinnerHtml = ''
  let wrapClass = 'card-img-wrap'

  // Always show spinner while loading — never show the emoji placeholder icon
  wrapClass += ' card-img-loading'
  spinnerHtml = '<div class="card-spinner"></div>'

  if (imgSrc) {
    const isEager = _cardRenderIndex < 4
    const loadAttr = isEager ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"'
    // No inline onload/onerror — wireGridListeners attaches them after DOM paint
    imgHtml = `<img class="card-img" src="${imgSrc}" alt="${p.name}" ${loadAttr}>`
  }
  // No imgSrc: spinner stays visible, no image element rendered

  _cardRenderIndex++
  const safeId = parseInt(p.id) || 0  // ensure numeric, never executable
  const badge = p.badge ? `<div class="card-badge">${esc(p.badge)}</div>` : ''
  return `
    <div class="product-card" data-product-id="${safeId}" onclick="viewProduct(${safeId}, this)">
      <div class="${wrapClass}">${spinnerHtml}${imgHtml}${badge}
        <div class="card-overlay">
          <button class="card-overlay-btn" onclick="event.stopPropagation(); viewProduct(${safeId})">View Product</button>
        </div>
      </div>
      <div class="card-body">
        <div class="card-name">${esc(p.name)}</div>
        <div class="card-price">MAD ${esc(String(p.price))}.00 <span>/ piece</span></div>
      </div>
    </div>`
}

// ── After render: wire image load handling after browser paints the spinner.
// rAF ensures at least one paint frame with the spinner visible before any
// image reveal fires — for both cached and non-cached images.
function wireGridListeners(gridEl) {
  if (!gridEl) return
  requestAnimationFrame(() => {
    gridEl.querySelectorAll('.card-img').forEach(img => {
      if (img.complete) {
        // Cached image: already decoded, reveal after a short pause (100ms)
        // so spinner is visibly animated before disappearing
        setTimeout(() => window._cardImgReady(img, img.naturalWidth > 0), 50)
      } else {
        // Not yet loaded: attach handlers now, they fire when network delivers
        img.onload  = () => window._cardImgReady(img, true)
        img.onerror = () => window._cardImgReady(img, false)
      }
    })
  })
}

function renderHomeFeatured() {
  const el = document.getElementById('home-products-grid')
  if (!el) return

  const featured = getProducts().filter(p => p.featured === true)

  if (!window._firebaseLoaded) {
    if (featured.length > 0) {
      // Cache hit — render real cards immediately, no skeleton flash
      const newKey = featured.map(p => p.id).join(',')
      if (el.dataset.renderKey === newKey) return
      el.dataset.renderKey = newKey
      _cardRenderIndex = 0
      el.innerHTML = featured.map(makeCard).join('')
      wireGridListeners(el)
      observeFadeIns(el)
    } else if (!el.dataset.renderKey) {
      // No cache — show skeleton until Firebase arrives
      el.innerHTML = makeSkeletonCards(4)
      el.dataset.renderKey = '__skeleton__'
    }
    // Already showing skeleton or real cards — do nothing until Firebase arrives
    return
  }

  // Firebase loaded — render authoritative data
  const newKey = (featured.map(p => p.id + ':' + (p.img ? '1' : '0')).join(',')) || '__empty__'
  if (el.dataset.renderKey === newKey) return
  el.dataset.renderKey = newKey

  _cardRenderIndex = 0
  el.innerHTML =
    featured.length
      ? featured.map(makeCard).join('')
      : '<div style="grid-column:1/-1;text-align:center;padding:60px;opacity:0.3;font-size:0.75rem">No featured products yet.</div>'

  wireGridListeners(el)
  observeFadeIns(el)
}

function makeSkeletonCards(count = 4) {
  return Array.from({ length: count }, () => `
    <div class="skeleton-card" style="border-radius:16px;overflow:hidden">
      <div class="skeleton skeleton-img"></div>
      <div class="skeleton-body">
        <div class="skeleton skeleton-title"></div>
        <div class="skeleton skeleton-price"></div>
      </div>
    </div>`).join('')
}

function renderProductsPage() {
  const el = document.getElementById('products-grid-page')
  if (!el) return

  const all = getProducts()
  const filtered = currentFilter === 'all' ? all : all.filter(p => p.category === currentFilter)

  if (!window._firebaseLoaded) {
    if (filtered.length > 0) {
      // Cache hit — render real cards immediately, no skeleton flash
      const newKey = filtered.map(p => p.id).join(',') + ':' + currentFilter
      if (el.dataset.renderKey === newKey) return
      el.dataset.renderKey = newKey
      _cardRenderIndex = 0
      el.innerHTML = filtered.map(makeCard).join('')
      wireGridListeners(el)
      observeFadeIns(el)
    } else if (el.dataset.renderKey !== '__skeleton__') {
      // No cache — show skeleton until Firebase arrives
      el.innerHTML = makeSkeletonCards(8)
      el.dataset.renderKey = '__skeleton__'
    }
    return
  }

  // Firebase loaded — render authoritative data
  const newKey = (filtered.map(p => p.id + ':' + (p.img ? '1' : '0')).join(',') || '__empty__') + ':' + currentFilter
  if (el.dataset.renderKey === newKey) return
  el.dataset.renderKey = newKey

  _cardRenderIndex = 0
  el.innerHTML = filtered.length
    ? filtered.map(makeCard).join('')
    : '<div style="grid-column:1/-1;text-align:center;padding:80px;opacity:0.3;font-size:0.75rem;letter-spacing:0.2em">No products in this category.</div>'

  wireGridListeners(el)
  observeFadeIns(el)
}

window.filterProducts = function (btn, cat) {
  currentFilter = cat
  document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'))
  btn.classList.add('active')
  // Clear dirty-check key so the filter change always triggers a full re-render
  const el = document.getElementById('products-grid-page')
  if (el) el.dataset.renderKey = ''
  renderProductsPage()
}

// ── Gallery state
window.setGalleryIndex = function setGalleryIndex(index) {
  if (!_galleryImages.length) return
  _galleryIndex = Math.max(0, Math.min(index, _galleryImages.length - 1))
  const src = _galleryImages[_galleryIndex]

  // Update main image
  const mainImg = document.getElementById('detailMainImg')
  if (mainImg) {
    mainImg.style.opacity = '0'
    mainImg.style.transform = 'scale(0.98)'
    setTimeout(() => {
      mainImg.src = src
      mainImg.style.opacity = '1'
      mainImg.style.transform = 'scale(1)'
    }, 120)
  }

  // Update dots
  document.querySelectorAll('.detail-dot').forEach((d, i) => {
    d.classList.toggle('active', i === _galleryIndex)
  })

  // Update thumbnails
  document.querySelectorAll('.detail-thumb').forEach((t, i) => {
    t.classList.toggle('active', i === _galleryIndex)
  })
}

function initSwipeGallery(wrap) {
  let startX = 0, startY = 0, isDragging = false, hasMoved = false

  wrap.addEventListener('touchstart', e => {
    startX = e.touches[0].clientX
    startY = e.touches[0].clientY
    isDragging = true
    hasMoved = false
  }, { passive: true })

  wrap.addEventListener('touchmove', e => {
    if (!isDragging) return
    const dx = e.touches[0].clientX - startX
    const dy = e.touches[0].clientY - startY
    if (Math.abs(dx) > Math.abs(dy)) hasMoved = true
  }, { passive: true })

  wrap.addEventListener('touchend', e => {
    if (!isDragging || !hasMoved) { isDragging = false; return }
    const dx = e.changedTouches[0].clientX - startX
    if (Math.abs(dx) > 40) {
      if (dx < 0) setGalleryIndex(_galleryIndex + 1)
      else setGalleryIndex(_galleryIndex - 1)
    }
    isDragging = false
  }, { passive: true })

  // Mouse drag for desktop too
  let mouseStartX = 0, mouseDown = false
  wrap.addEventListener('mousedown', e => { mouseStartX = e.clientX; mouseDown = true })
  wrap.addEventListener('mouseup', e => {
    if (!mouseDown) return
    const dx = e.clientX - mouseStartX
    if (Math.abs(dx) > 40) {
      if (dx < 0) setGalleryIndex(_galleryIndex + 1)
      else setGalleryIndex(_galleryIndex - 1)
    }
    mouseDown = false
  })
  wrap.addEventListener('mouseleave', () => { mouseDown = false })
}

window.viewProduct = function (id, cardEl, opts = {}) {
  const { historyPush = true } = opts
  const p = getProducts().find(x => x.id === id)
  if (!p) return

  // Trigger press feedback on the clicked card
  const card = cardEl || document.querySelector(`[data-product-id="${id}"]`)
  if (card) {
    card.classList.add('pressing')
    card.addEventListener('animationend', () => card.classList.remove('pressing'), { once: true })
  }

  // Save scroll of the outgoing page before navigating
  saveScroll(_currentPage)

  // Push a history entry for this product (unless called from popstate)
  if (historyPush) {
    history.pushState({ page: 'detail', productId: id }, '', `#product-${id}`)
  }

  // Build images array — support both old (img) and new (imgs) format
  let images = (p.imgs && p.imgs.length) ? p.imgs : (p.img ? [p.img] : [])
  _galleryImages = images
  _galleryIndex = 0

  const mainImgHtml = images.length
    ? `<img class="detail-img" id="detailMainImg" src="${images[0]}" alt="${p.name}" draggable="false">`
    : `<div class="detail-img-placeholder"><div class="dp">${p.emoji || '👕'}</div></div>`

  // Dots indicator for mobile swipe
  const dotsHtml = images.length > 1
    ? `<div class="detail-dots" style="display:flex">${images.map((_, i) => `<span class="detail-dot${i === 0 ? ' active' : ''}"></span>`).join('')}</div>`
    : ''

  const thumbnailsHtml = images.length > 1 ? `
    <div class="detail-thumbnails">
      ${images.map((src, i) => `
        <button class="detail-thumb${i === 0 ? ' active' : ''}" onclick="setGalleryIndex(${i})">
          <img src="${esc(src)}" alt="View ${i+1}" draggable="false">
        </button>`).join('')}
    </div>` : ''

  document.getElementById('detail-content').innerHTML = `
    <div class="detail-gallery-col">
      <div class="detail-img-wrap" id="detailImgWrap">
        ${mainImgHtml}
      </div>
      ${dotsHtml}
      ${thumbnailsHtml}
    </div>
    <div class="detail-info-col">
      <p class="detail-tag">● ${esc(p.category.toUpperCase())}</p>
      <h1 class="detail-name">${esc(p.name)}</h1>
      <div class="detail-price">MAD ${esc(String(p.price))}.00</div>
      <p class="detail-desc">${esc(p.description)}</p>
      <div class="detail-sizes">
        <h4>Select Size</h4>
        <div class="size-btns" id="detailSizeBtns">
          ${(p.sizes && p.sizes.length ? p.sizes : ['S','M','L','XL','XXL'])
            .map((s, i) => `<button class="size-btn${i === 0 ? ' active' : ''}" onclick="selectSize(this)">${esc(s)}</button>`)
            .join('')}
        </div>
      </div>
      <div class="detail-btns">
        <button class="btn-add-cart" onclick="addToCart(${parseInt(p.id) || 0}, getSelectedSize())">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 01-8 0"/></svg>
          Add to Cart
        </button>
        <button class="btn-back-shop" onclick="showPage('products')">← Back to Shop</button>
      </div>
    </div>`

  // Display detail page (bypass showPage to avoid double history push)
  _displayPage('detail')

  requestAnimationFrame(() => {
    const wrap = document.getElementById('detailImgWrap')
    if (wrap && images.length > 1) initSwipeGallery(wrap)
  })
}

window.switchDetailImg = function(btn, src) {
  const index = parseInt(btn.dataset.index || 0)
  setGalleryIndex(index)
}

window.getSelectedSize = function () {
  const active = document.querySelector('#detailSizeBtns .size-btn.active')
  return active ? active.textContent : 'L'
}

window.selectSize = function (btn) {
  document.querySelectorAll('.size-btn').forEach(b => b.classList.remove('active'))
  btn.classList.add('active')
}

// ── ORDER
window.openOrderModal = function (name, price) {
  currentOrderProduct = `${name} – MAD ${price}`
  document.getElementById('orderModal').classList.add('open')
}
window.closeModal = function () {
  document.getElementById('orderModal').classList.remove('open')
}
window.confirmOrder = function () {
  const name = document.getElementById('orderName').value.trim()
  const phone = document.getElementById('orderPhone').value.trim()
  if (!name || !phone) { showToast('Please fill in your name and phone.'); return }
  const size = document.getElementById('orderSize').value || 'L'
  const city = document.getElementById('orderCity').value || 'N/A'
  const msg = encodeURIComponent(`Hello VISITE TAGHAZOUT! 🌊\n\nOrder:\n📦 ${currentOrderProduct}\nSize: ${size}\n\nName: ${name}\nPhone: ${phone}\nCity: ${city}\n\nPlease confirm. شكراً!`)
  window.open(`https://wa.me/212688982289?text=${msg}`, '_blank')
  window.closeModal()
}
window.openWhatsApp = function (name, price) {
  const msg = name
    ? encodeURIComponent(`Hello! I want to order: ${name} – MAD ${price} 🌊`)
    : encodeURIComponent(`Hello VISITE TAGHAZOUT! I'd like to order a hoodie. 🌊`)
  window.open(`https://wa.me/212688982289?text=${msg}`, '_blank')
}

function showToast(msg) {
  const t = document.getElementById('toast')
  t.textContent = msg
  t.classList.add('show')
  setTimeout(() => t.classList.remove('show'), 3000)
}

// ── SCROLL ANIMATIONS
// Shared IntersectionObserver — handles both static and dynamic .fade-in elements
const _fadeObserver = new IntersectionObserver(entries => {
  entries.forEach(e => {
    if (e.isIntersecting) {
      e.target.classList.add('visible')
      _fadeObserver.unobserve(e.target)  // stop watching once visible
    }
  })
}, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' })

// Observe static .fade-in elements on page load
document.querySelectorAll('.fade-in').forEach(el => _fadeObserver.observe(el))

// Called after each dynamic render to observe new cards inside a container
function observeFadeIns(container) {
  if (!container) return
  container.querySelectorAll('.fade-in:not(.visible)').forEach(el => _fadeObserver.observe(el))
}

// ── INIT — pre-render skeletons immediately on both grids
// (_firebaseLoaded is false here, so both functions show skeleton cards)
renderHomeFeatured()
renderProductsPage()
updateCartBadge()

// ── Hero video: fade in once playing, handle autoplay policy
;(function initHeroVideo() {
  const v = document.querySelector('.hero-video')
  if (!v) return
  const show = () => v.classList.add('playing')
  v.addEventListener('playing', show, { once: true })
  v.addEventListener('canplaythrough', () => {
    v.play().then(show).catch(() => {
      // Autoplay blocked (some browsers) — show fallback bg, hide video
      v.style.display = 'none'
    })
  }, { once: true })
})()

// ══════════════════════════════════════════════════════
// SWIPE BACK — right-swipe from left edge goes back
// Works anywhere in the app on mobile
// ══════════════════════════════════════════════════════
;(function initSwipeBack() {
  let _touchStartX = 0
  let _touchStartY = 0
  let _tracking = false

  document.addEventListener('touchstart', e => {
    const touch = e.touches[0]
    // Only track touches starting within 30px of the left edge
    _touchStartX = touch.clientX
    _touchStartY = touch.clientY
    _tracking = touch.clientX <= 30
  }, { passive: true })

  document.addEventListener('touchend', e => {
    if (!_tracking) return
    const touch = e.changedTouches[0]
    const dx = touch.clientX - _touchStartX
    const dy = Math.abs(touch.clientY - _touchStartY)

    // Swipe right: horizontal > 80px, vertical drift < 60px
    if (dx > 80 && dy < 60) {
      history.back()
    }
    _tracking = false
  }, { passive: true })
})()

// ══════════════════════════════════════════════════════
// PWA — Service Worker registration & install prompt
// ══════════════════════════════════════════════════════

;(function initPWA() {
  // ── Register service worker
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/' })
        .then(reg => {
          // When a new SW is waiting, reload to activate it
          reg.addEventListener('updatefound', () => {
            const newWorker = reg.installing
            if (!newWorker) return
            newWorker.addEventListener('statechange', () => {
              if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                // New version available — silently update on next navigation
                newWorker.postMessage({ type: 'SKIP_WAITING' })
              }
            })
          })
        })
        .catch(err => console.warn('SW registration failed:', err))

      // Reload once when a new SW takes control
      let refreshing = false
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!refreshing) { refreshing = true; window.location.reload() }
      })
    })
  }

  // ── "Add to Home Screen" install prompt
  let _installPrompt = null

  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault()
    _installPrompt = e
    // Show a subtle install button if one exists in the DOM
    const btn = document.getElementById('pwaInstallBtn')
    if (btn) btn.style.display = 'flex'
  })

  window.addEventListener('appinstalled', () => {
    _installPrompt = null
    const btn = document.getElementById('pwaInstallBtn')
    if (btn) btn.style.display = 'none'
  })

  // Expose so other code can trigger install programmatically if needed
  window.vtInstallApp = function () {
    if (_installPrompt) {
      _installPrompt.prompt()
      _installPrompt.userChoice.then(() => { _installPrompt = null })
    }
  }
})()
