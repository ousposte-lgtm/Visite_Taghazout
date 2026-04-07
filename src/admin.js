import './admin.css'
import { supabase, signIn, signOutUser, onAuthChange, subscribeProducts, upsertProduct, deleteProduct, getProducts as fetchProducts } from './supabase.js'

// ── HTML escape — prevents XSS from Firebase data rendered into innerHTML
function esc(str) {
  if (str == null) return ''
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
}

// ── SUPABASE SETUP
window._vtProducts = []

// Real-time product subscription
subscribeProducts(products => {
  window._vtProducts = products

  // Clean up legacy keys
  try {
    ['vt_products','vt_img_cache','vt_meta_cache','vt_admin_user','vt_admin_pass']
      .forEach(k => localStorage.removeItem(k))
  } catch(e) {}

  if (typeof refreshAll === 'function') refreshAll()
})

window.fbSetProduct = function (product) {
  return upsertProduct(product)
}

window.fbDeleteProduct = function (id) {
  return deleteProduct(id)
}

// Seed defaults if table is empty
fetchProducts().then(({ data }) => {
  if (!data || data.length === 0) {
    const defaults = [
      { id: 1, name: 'Azoul Hoodie – White', price: 300, category: 'hoodie', badge: 'BEST SELLER', description: 'The signature VISITE TAGHAZOUT hoodie.', img: null, featured: true },
      { id: 2, name: 'Azoul Hoodie – Forest', price: 300, category: 'hoodie', badge: 'NEW', description: 'Same iconic design in deep forest green.', img: null, featured: true },
      { id: 3, name: 'Sunset Tee', price: 180, category: 'tshirt', badge: 'COMING SOON', description: 'Minimal sunset print tee.', img: null, featured: false },
      { id: 4, name: 'Taghazout Cap', price: 120, category: 'accessory', badge: null, description: 'Structured 6-panel cap.', img: null, featured: false },
    ]
    defaults.forEach(p => upsertProduct(p))
  }
})

// ── AUTH — Firebase Authentication
// All authentication is handled server-side by Firebase Auth.
// No credentials, hashes, or session flags are stored in localStorage/sessionStorage.
// Access control is enforced by Firebase Database Rules (not frontend code).

// Show login screen immediately — onAuthStateChanged will reveal app if signed in
;(function initAuthUI() {
  const loginScreen = document.getElementById('loginScreen')
  const app = document.getElementById('app')
  if (loginScreen) loginScreen.style.display = 'flex'
  if (app) app.style.display = 'none'

  // Supabase auth state listener
  onAuthChange((user) => {
    if (user) {
      loginScreen.style.display = 'none'
      app.style.display = 'block'
      refreshAll()
    } else {
      loginScreen.style.display = 'flex'
      app.style.display = 'none'
    }
  })
})()

window.doLogin = async function () {
  const email = document.getElementById('loginEmail').value.trim()
  const pass  = document.getElementById('loginPass').value
  const errEl = document.getElementById('loginErr')
  const btn   = document.getElementById('loginBtn')

  if (!email || !pass) return
  errEl.style.display = 'none'
  btn.textContent = 'Signing in…'
  btn.disabled = true

  try {
    const { error } = await signIn(email, pass)
    if (error) throw error
    // onAuthChange fires automatically
  } catch (err) {
    errEl.textContent = 'Incorrect email or password.'
    errEl.style.display = 'block'
    document.getElementById('loginPass').value = ''
  } finally {
    btn.textContent = 'Sign In →'
    btn.disabled = false
  }
}

window.logout = async function () {
  await signOutUser()
}

// Password change is handled in Firebase Console (Authentication → Users).
// Frontend cannot change Firebase Auth passwords without re-authentication flow.
window.changeCredentials = function () {
  toast('To change your password, use the Firebase Console → Authentication → Users.', 'info')
}

// ── DATA
function getProducts() {
  return window._vtProducts || []
}

function setProductsBulk(arr) {
  arr.forEach(p => { if (window.fbSetProduct) window.fbSetProduct(p) })
}

// ── NAVIGATION
window.showPanel = function (name, btn) {
  document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'))
  document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'))
  document.getElementById('panel-' + name).classList.add('active')
  if (btn) btn.classList.add('active')
  const titles = { dashboard: 'Dashboard', products: 'All Products', addproduct: 'Add Product', settings: 'Settings & API' }
  document.getElementById('topbarTitle').textContent = titles[name] || name
  if (name === 'dashboard') renderDashboard()
  if (name === 'products') renderProductsTable()
  if (name === 'addproduct' && !document.getElementById('editId').value) resetForm()
  document.getElementById('sidebar').classList.remove('open')
}

function refreshAll() {
  renderDashboard()
  renderProductsTable()
}

// ── DASHBOARD
function renderDashboard() {
  const products = getProducts()
  const total = products.length
  const hoodies = products.filter(p => p.category === 'hoodie').length
  const tshirts = products.filter(p => p.category === 'tshirt').length
  const accessories = products.filter(p => p.category === 'accessory').length

  document.getElementById('statsRow').innerHTML = `
    <div class="stat-card orange">
      <div class="stat-label2">Total Products</div>
      <div class="stat-val">${total}</div>
      <div class="stat-sub">in catalogue</div>
      <div class="stat-icon">📦</div>
    </div>
    <div class="stat-card blue">
      <div class="stat-label2">Hoodies</div>
      <div class="stat-val">${hoodies}</div>
      <div class="stat-sub">active listings</div>
      <div class="stat-icon">🧥</div>
    </div>
    <div class="stat-card green">
      <div class="stat-label2">T-Shirts</div>
      <div class="stat-val">${tshirts}</div>
      <div class="stat-sub">active listings</div>
      <div class="stat-icon">👕</div>
    </div>
    <div class="stat-card yellow">
      <div class="stat-label2">Accessories</div>
      <div class="stat-val">${accessories}</div>
      <div class="stat-sub">active listings</div>
      <div class="stat-icon">🧢</div>
    </div>`

  const recent = [...products].slice(0, 5)
  document.getElementById('dashRecentList').innerHTML = recent.length
    ? recent.map(p => `
        <div class="recent-item">
          <div class="recent-thumb">
            ${p.img ? `<img src="${p.img}" alt="">` : (p.emoji || '👕')}
          </div>
          <div class="recent-info">
            <div class="recent-name">${p.name}</div>
            <div class="recent-meta">${p.category}${p.badge ? ' · ' + p.badge : ''}</div>
          </div>
          <div class="recent-price">MAD ${p.price}</div>
        </div>`).join('')
    : '<div style="text-align:center;padding:24px;color:var(--sand-dim);font-size:0.75rem">No products yet.</div>'

  const cats = [
    { label: 'Hoodies', count: hoodies, total, cls: 'orange' },
    { label: 'T-Shirts', count: tshirts, total, cls: 'blue' },
    { label: 'Accessories', count: accessories, total, cls: 'green' },
  ]
  document.getElementById('dashCats').innerHTML = cats.map(c => `
    <div class="cat-bar-item">
      <div class="cat-bar-label">
        <span>${c.label}</span>
        <strong>${c.count}</strong>
      </div>
      <div class="bar-track">
        <div class="bar-fill ${c.cls}" style="width:${c.total ? Math.round(c.count / c.total * 100) : 0}%"></div>
      </div>
    </div>`).join('')
}

// ── PRODUCTS TABLE
function renderProductsTable(filter = '') {
  const products = getProducts()
  const rows = products.filter(p =>
    p.name.toLowerCase().includes((filter || '').toLowerCase()) ||
    p.category.includes((filter || '').toLowerCase())
  )
  const tbody = document.getElementById('productsTableBody')
  document.getElementById('emptyTable').style.display = rows.length ? 'none' : 'block'
  tbody.innerHTML = rows.map(p => {
    const safeId = parseInt(p.id) || 0
    const safeCat = esc(p.category)
    return `
    <tr id="row-${safeId}">
      <td>
        <div class="td-img">
          ${p.img ? `<img src="${esc(p.img)}" alt="">` : '👕'}
        </div>
      </td>
      <td class="td-name">${esc(p.name)}</td>
      <td class="td-price">MAD ${esc(String(p.price))}</td>
      <td><span class="badge ${safeCat}">${safeCat}</span></td>
      <td>${p.badge ? `<span class="badge" style="background:rgba(232,196,74,0.1);color:var(--yellow)">${esc(p.badge)}</span>` : '<span style="opacity:0.3">—</span>'}</td>
      <td>
        <div class="td-actions">
          <button class="btn-icon" title="Edit" onclick="editProduct(${safeId})">✏️</button>
          <button class="btn-icon del" title="Delete" onclick="openDeleteModal(${safeId})">🗑️</button>
        </div>
      </td>
    </tr>`
  }).join('')
}

window.filterTable = function (val) { renderProductsTable(val) }

// ── ADD / EDIT PRODUCT
let selectedColors = []
let currentImg = null
let currentImgs = []

function renderGalleryGrid() {
  const grid = document.getElementById('galleryGrid')
  const addBtn = document.getElementById('addImgBtn')
  if (!grid) return
  grid.innerHTML = currentImgs.map((src, i) => `
    <div class="gallery-thumb-item">
      <img src="${src}" alt="Image ${i+1}">
      ${i === 0 ? '<span class="gallery-main-badge">Main</span>' : ''}
      <button class="gallery-remove-btn" onclick="removeGalleryImg(${i})">✕</button>
    </div>`).join('')
  if (addBtn) addBtn.style.display = currentImgs.length >= 5 ? 'none' : 'flex'
}

window.removeGalleryImg = function(index) {
  currentImgs.splice(index, 1)
  currentImg = currentImgs[0] || null
  renderGalleryGrid()
}

function resetForm() {
  document.getElementById('editId').value = ''
  document.getElementById('fName').value = ''
  document.getElementById('fPrice').value = ''
  document.getElementById('fCat').value = 'hoodie'
  document.getElementById('fBadge').value = ''
  document.getElementById('fDesc').value = ''
  document.getElementById('formTitle').textContent = 'Add New Product'
  const fFeatured = document.getElementById('fFeatured')
  if (fFeatured) { fFeatured.checked = false; updateFeaturedLabel(false) }
  selectedColors = []
  currentImg = null
  currentImgs = []
  renderGalleryGrid()
  document.querySelectorAll('.swatch').forEach(s => s.classList.remove('selected'))
  document.getElementById('selectedColors').textContent = 'No colors selected'
  ;['S','M','L','XL','XXL'].forEach(s => {
    const el = document.getElementById('sz-' + s)
    if (el) el.checked = true
  })
}

window.editProduct = function (id) {
  const p = getProducts().find(x => x.id == id)
  if (!p) return
  resetForm()
  document.getElementById('editId').value = id
  document.getElementById('fName').value = p.name
  document.getElementById('fPrice').value = p.price
  document.getElementById('fCat').value = p.category
  document.getElementById('fBadge').value = p.badge || ''
  document.getElementById('fDesc').value = p.description || ''
  document.getElementById('formTitle').textContent = 'Edit Product'
  const fFeatured = document.getElementById('fFeatured')
  if (fFeatured) { fFeatured.checked = !!p.featured; updateFeaturedLabel(!!p.featured) }
  // Support both old single img and new imgs array
  if (p.imgs && p.imgs.length) {
    currentImgs = [...p.imgs]
  } else if (p.img) {
    currentImgs = [p.img]
  } else {
    currentImgs = []
  }
  currentImg = currentImgs[0] || null
  renderGalleryGrid()
  if (p.colors) {
    selectedColors = [...p.colors]
    document.querySelectorAll('.swatch').forEach(s => {
      const m = s.getAttribute('onclick').match(/'(\w+)'/)
      if (m && p.colors.includes(m[1])) s.classList.add('selected')
    })
    updateColorLabel()
  }
  const savedSizes = p.sizes && p.sizes.length ? p.sizes : ['S','M','L','XL','XXL']
  ;['S','M','L','XL','XXL'].forEach(s => {
    const el = document.getElementById('sz-' + s)
    if (el) el.checked = savedSizes.includes(s)
  })
  window.showPanel('addproduct', document.querySelector('[onclick*=addproduct]'))
}

window.saveProduct = function () {
  const name = document.getElementById('fName').value.trim()
  const price = parseFloat(document.getElementById('fPrice').value)
  if (!name) { toast('Product name is required.', 'error'); return }
  if (!price || price <= 0) { toast('Please enter a valid price.', 'error'); return }
  const emojis = { hoodie: '🧥', tshirt: '👕', accessory: '🧢' }
  const editId = parseInt(document.getElementById('editId').value)
  const selectedSizes = ['S','M','L','XL','XXL'].filter(s => {
    const el = document.getElementById('sz-' + s)
    return el && el.checked
  })
  const fFeaturedEl = document.getElementById('fFeatured')
  const data = {
    id: editId || Date.now(),
    name,
    price,
    category: document.getElementById('fCat').value,
    badge: document.getElementById('fBadge').value.trim() || null,
    description: document.getElementById('fDesc').value.trim() || 'A Taghazout original.',
    img: currentImgs[0] || null,
    imgs: currentImgs.length ? currentImgs : [],
    emoji: emojis[document.getElementById('fCat').value],
    colors: selectedColors,
    sizes: selectedSizes.length ? selectedSizes : ['S','M','L','XL','XXL'],
    featured: fFeaturedEl ? fFeaturedEl.checked : false,
  }
  if (window.fbSetProduct) {
    window.fbSetProduct(data).then(() => {
      toast(editId ? 'Product updated!' : 'Product added!', 'success')
      resetForm()
      window.showPanel('products', document.querySelector('[onclick*=products]'))
    }).catch(() => toast('Firebase save failed. Check connection.', 'error'))
  }
}

window.cancelEdit = function () {
  resetForm()
  window.showPanel('products', document.querySelector('[onclick*=products]'))
}

window.handleMultiImageUpload = function (input) {
  const file = input.files[0]
  if (!file) return
  if (file.size > 5 * 1024 * 1024) { toast('Image must be under 5MB.', 'error'); return }
  if (currentImgs.length >= 5) { toast('Maximum 5 images per product.', 'error'); return }
  const reader = new FileReader()
  reader.onload = e => {
    currentImgs.push(e.target.result)
    currentImg = currentImgs[0]
    renderGalleryGrid()
    input.value = ''
  }
  reader.readAsDataURL(file)
}

window.handleImageUpload = function () {}
window.removeImage = function () {}

window.toggleSwatch = function (el, color) {
  el.classList.toggle('selected')
  if (el.classList.contains('selected')) { selectedColors.push(color) }
  else { selectedColors = selectedColors.filter(c => c !== color) }
  updateColorLabel()
}

function updateColorLabel() {
  document.getElementById('selectedColors').textContent =
    selectedColors.length ? selectedColors.join(', ') : 'No colors selected'
}

// ── DELETE
let pendingDeleteId = null
window.openDeleteModal = function (id) {
  pendingDeleteId = id
  // Look up name from in-memory data — never from HTML attribute (avoids injection)
  const p = getProducts().find(x => x.id == id)
  const name = p ? p.name : 'this product'
  document.getElementById('deleteProductName').textContent = '"' + name + '"'
  document.getElementById('deleteModal').classList.add('open')
}
window.closeDeleteModal = function () {
  pendingDeleteId = null
  document.getElementById('deleteModal').classList.remove('open')
}
window.confirmDelete = function () {
  if (!pendingDeleteId) return
  if (window.fbDeleteProduct) {
    window.fbDeleteProduct(pendingDeleteId).then(() => {
      window.closeDeleteModal()
      toast('Product deleted.', 'info')
    }).catch(() => toast('Delete failed. Check connection.', 'error'))
  }
}

// ── SETTINGS
window.copyKey = function () {
  navigator.clipboard.writeText('products').then(() => toast('Firebase path copied!', 'success'))
}
window.exportData = function () {
  const data = JSON.stringify(getProducts(), null, 2)
  const blob = new Blob([data], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = 'vt-products-backup.json'
  a.click()
  toast('Exported successfully.', 'success')
}
window.importData = function (input) {
  const file = input.files[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = e => {
    try {
      const data = JSON.parse(e.target.result)
      if (!Array.isArray(data)) throw new Error()
      setProductsBulk(data)
      toast(`Importing ${data.length} products to Firebase…`, 'success')
    } catch { toast('Invalid JSON file.', 'error') }
  }
  reader.readAsText(file)
}
window.clearAll = function () {
  if (!confirm('This will permanently delete ALL products from Firebase. Continue?')) return
  getProducts().forEach(p => { if (window.fbDeleteProduct) window.fbDeleteProduct(p.id) })
  toast('All products cleared.', 'info')
}

// ── FEATURED TOGGLE LABEL
window.updateFeaturedLabel = function (checked) {
  const el = document.getElementById('fFeaturedText')
  if (el) el.textContent = checked ? '⭐ Featured' : 'Not featured'
}

// ── TOAST
function toast(msg, type = 'success') {
  const t = document.getElementById('toast')
  const icons = { success: '✓', error: '✕', info: 'ℹ' }
  t.textContent = icons[type] + '  ' + msg
  t.className = 'toast ' + type + ' show'
  setTimeout(() => t.classList.remove('show'), 3000)
}

// ── INIT
renderDashboard()
renderProductsTable()
