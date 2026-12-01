/* Storefront — loads products & settings from the backend (/api/store) */
let SETTINGS = { storeName: 'Arqsyah Clothing', freeShipMin: 300, shipWest: 8, shipEast: 15, categories: [] };
let PRODUCTS = [];
let CATEGORIES = ['All'];
const EAST_MY = ['Sabah', 'Sarawak', 'W.P. Labuan'];

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const prod = (id) => PRODUCTS.find((x) => x.id === id);
const colorOf = (p, name) => p.colors.find((c) => c.name === name) || p.colors[0];
const money = (n) => 'RM ' + n.toLocaleString('en-MY', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const fmtDate = (d) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-MY', { day: 'numeric', month: 'long', year: 'numeric' }) : '');

const state = {
  cat: 'All', sort: 'featured', max: Infinity, q: '',
  cart: JSON.parse(localStorage.getItem('al_cart') || '[]'),
  wish: JSON.parse(localStorage.getItem('al_wish') || '[]'),
  wishOnly: false, sel: {},
};
const save = () => {
  localStorage.setItem('al_cart', JSON.stringify(state.cart));
  localStorage.setItem('al_wish', JSON.stringify(state.wish));
};

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ---------- store data & site settings ---------- */
const brandHtml = (name) => { const w = name.trim().split(/\s+/); return w.length > 1 ? `${esc(w[0])} <em>${esc(w.slice(1).join(' '))}</em>` : esc(name); };

function applySettings() {
  const s = SETTINGS;
  document.title = `${s.storeName} — Modern Clothing for Everyone | Sample Store`;
  document.querySelectorAll('.js-logo').forEach((el) => { el.innerHTML = brandHtml(s.storeName); });
  const bar = $('#announceBar'); bar.textContent = s.announcement || ''; bar.style.display = s.announcement ? '' : 'none';
  $('#heroEyebrow').textContent = s.heroEyebrow || '';
  $('#heroTitle').innerHTML = esc(s.heroTitle || '').replace(/\*([^*]+)\*/g, '<em>$1</em>');
  $('#heroSub').textContent = s.heroSubtitle || '';
  if (s.heroImage) $('#hero').style.backgroundImage = `url('${encodeURI(s.heroImage)}')`;
  $('#perkShip').textContent = `On orders over ${money(s.freeShipMin)}`;
  $('#newsTitle').textContent = s.newsletterTitle || '';
  $('#footNote').textContent = s.footerNote || '';
  $('#footCats').textContent = s.categories.join(' · ');
  const contact = [s.contactEmail, s.contactPhone, s.whatsapp && 'WhatsApp ' + s.whatsapp].filter(Boolean);
  $('#footContact').textContent = contact.length ? contact.join(' · ') : 'Shipping · Returns · Contact';
  $('#copyLine').textContent = `© ${new Date().getFullYear()} ${s.storeName} — Demo website. Products are not for sale.`;
}

async function loadStore() {
  const r = await fetch('/api/store', { cache: 'no-store' });
  if (!r.ok) throw new Error('store');
  const d = await r.json();
  SETTINGS = d.settings; PRODUCTS = d.products;
  CATEGORIES = ['All', ...SETTINGS.categories];
  if (!CATEGORIES.includes(state.cat)) state.cat = 'All';
  // price slider range follows the catalogue
  const prices = PRODUCTS.map((p) => p.price);
  const hi = Math.max(100, Math.ceil(Math.max(...prices, 0) / 50) * 50), lo = Math.max(0, Math.floor(Math.min(...prices, hi) / 10) * 10);
  const range = $('#priceRange'); range.min = lo; range.max = hi;
  if (!isFinite(state.max) || state.max > hi) state.max = hi;
  range.value = state.max; $('#priceVal').textContent = money(state.max);
  state.cart = state.cart.filter((it) => prod(it.id));
  applySettings();
}

function filtered() {
  let list = PRODUCTS.filter((p) =>
    (state.cat === 'All' || p.cat === state.cat) &&
    p.price <= state.max &&
    (!state.wishOnly || state.wish.includes(p.id)) &&
    (p.name + ' ' + p.cat).toLowerCase().includes(state.q.toLowerCase()));
  if (state.sort === 'low') list.sort((a, b) => a.price - b.price);
  if (state.sort === 'high') list.sort((a, b) => b.price - a.price);
  if (state.sort === 'rating') list.sort((a, b) => b.rating - a.rating);
  return list;
}

function renderCats() {
  const count = (c) => c === 'All' ? PRODUCTS.length : PRODUCTS.filter((p) => p.cat === c).length;
  const html = CATEGORIES.map((c) =>
    `<button class="cat-btn ${state.cat === c && !state.wishOnly ? 'active' : ''}" data-cat="${esc(c)}">${esc(c)} <small>${count(c)}</small></button>`).join('');
  $('#catList').innerHTML = html;
  $('#catTabs').innerHTML = html;
}

function renderStats() {
  const list = filtered();
  const avg = list.length ? list.reduce((s, p) => s + p.rating, 0) / list.length : 0;
  const cheapest = list.length ? Math.min(...list.map((p) => p.price)) : 0;
  $('#stats').innerHTML = `
    <div class="stat"><span>Products</span><strong>${list.length}</strong></div>
    <div class="stat"><span>Avg. rating</span><strong>${avg ? avg.toFixed(1) + ' ★' : '—'}</strong></div>
    <div class="stat"><span>From</span><strong>${list.length ? money(cheapest) : '—'}</strong></div>`;
}

function colorDots(p, cls, sel) {
  return p.colors.map((c, i) => `<button type="button" class="${cls} ${i === sel ? 'on' : ''} ${c.soldOut ? 'soldout' : ''}" data-swatch="${p.id}:${i}" style="--c:${esc(c.hex)}" aria-label="${esc(c.name)}${c.soldOut ? ' (sold out)' : ''}" title="${esc(c.name)}${c.soldOut ? ' — sold out' : ''}"></button>`).join('');
}

const priceHtml = (p) => `${money(p.price)}${p.was ? ` <s class="was">${money(p.was)}</s>` : ''}`;

function cardTag(p) {
  if (p.status === 'out_of_stock') return '<span class="tag tag-out">Sold out</span>';
  if (p.status === 'pre_order') return '<span class="tag tag-pre">Pre-order</span>';
  if (p.was) return '<span class="tag tag-sale">Sale</span>';
  return p.tag ? `<span class="tag">${esc(p.tag)}</span>` : '';
}

function renderGrid() {
  stopPreview(false);
  const list = filtered();
  const label = state.wishOnly ? 'Wishlist' : state.cat === 'All' ? 'all categories' : state.cat;
  $('#resultInfo').textContent = `Showing ${list.length} item${list.length === 1 ? '' : 's'} in ${label}`;
  $('#productGrid').innerHTML = list.length ? list.map((p, i) => {
    let sel = state.sel[p.id] || 0; if (sel >= p.colors.length) sel = 0;
    const multi = p.colors.length > 1;
    const note = p.status === 'pre_order' ? `<small class="stock-note pre">Ships ${p.preorderDate ? 'around ' + fmtDate(p.preorderDate) : 'when available'}</small>`
      : p.stock !== undefined ? `<small class="stock-note low">Only ${p.stock} left</small>` : '';
    return `
    <article class="card ${p.status === 'out_of_stock' ? 'is-out' : ''}" data-id="${p.id}" style="animation-delay:${i * 50}ms">
      <div class="card-img">
        ${p.colors.map((c, k) => `<img class="cimg ${k === sel ? 'on' : ''}" src="${esc(c.img)}" alt="${esc(p.name)} in ${esc(c.name)}" loading="lazy" draggable="false">`).join('')}
        ${cardTag(p)}
        <button class="heart ${state.wish.includes(p.id) ? 'on' : ''}" data-wish="${p.id}" aria-label="Add to wishlist">${state.wish.includes(p.id) ? '♥' : '♡'}</button>
        ${multi ? `<div class="swatches"><span class="sw-name">${esc(p.colors[sel].name)}</span>${colorDots(p, 'sw', sel)}</div>` : ''}
        <span class="quick">${p.status === 'pre_order' ? 'Pre-order' : p.status === 'out_of_stock' ? 'View details' : 'Quick view'}</span>
      </div>
      <div class="card-body">
        <span class="card-cat">${esc(p.cat)}${multi ? ` · ${p.colors.length} colours` : ''}</span>
        <h4>${esc(p.name)}</h4>
        ${multi ? `<div class="dots">${colorDots(p, 'dot', sel)}</div>` : ''}
        <div class="card-row"><span class="price">${priceHtml(p)}</span><span class="rating">★ ${p.rating}</span></div>
        ${note}
      </div>
    </article>`;
  }).join('') : '<p class="empty">No products match your filters. Try another category or search.</p>';
  renderStats();
}

function render() { renderCats(); renderGrid(); renderBadges(); }

function renderBadges() {
  $('#cartCount').textContent = state.cart.reduce((s, i) => s + i.qty, 0);
  $('#wishCount').textContent = state.wish.length;
}

function renderCart() {
  state.cart = state.cart.filter((it) => prod(it.id));
  const box = $('#cartItems');
  if (!state.cart.length) { box.innerHTML = '<p class="empty-cart">Your bag is empty.<br>Find something you love ✦</p>'; }
  else box.innerHTML = state.cart.map((it, idx) => {
    const p = prod(it.id), c = colorOf(p, it.color);
    const flag = p.status === 'pre_order' ? '<span class="mini-pill pre">Pre-order</span>' : p.status === 'out_of_stock' ? '<span class="mini-pill out">Sold out</span>' : '';
    return `<div class="cart-item">
      <img src="${esc(c.img)}" alt="${esc(p.name)} in ${esc(c.name)}">
      <div><h5>${esc(p.name)}</h5><small>${esc(c.name)} · Size ${esc(it.size)} · ${money(p.price)}</small> ${flag}<br>
        <span class="qty"><button data-dec="${idx}">−</button>${it.qty}<button data-inc="${idx}">+</button></span></div>
      <button class="rm" data-rm="${idx}">Remove</button></div>`;
  }).join('');
  $('#cartTotal').textContent = money(cartSubtotal());
  renderBadges(); save();
}

function addToCart(id, size, color) {
  const found = state.cart.find((i) => i.id === id && i.size === size && i.color === color);
  if (found) found.qty++; else state.cart.push({ id, size, color, qty: 1 });
  renderCart(); toast(prod(id).status === 'pre_order' ? 'Pre-order added to your bag ✦' : 'Added to your bag ✦');
}

function openDrawer() { renderCart(); $('#cartDrawer').classList.add('open'); $('#overlay').classList.add('show'); }
function closeAll() {
  $('#cartDrawer').classList.remove('open'); $('#overlay').classList.remove('show'); $('#modal').classList.remove('show');
}

function openModal(id) {
  stopPreview(false);
  const p = prod(id); if (!p) return;
  let size = p.sizes[0], ci = state.sel[id] || 0; if (ci >= p.colors.length) ci = 0;
  const pre = p.status === 'pre_order', out = p.status === 'out_of_stock';
  const statusNote = pre
    ? `<div class="avail pre"><strong>Available for pre-order</strong><span>Ships ${p.preorderDate ? 'around ' + fmtDate(p.preorderDate) : 'as soon as it arrives'}.${p.preorderLeft !== undefined ? ` Only ${p.preorderLeft} pre-order slots left.` : ''} Pay now to reserve yours.</span></div>`
    : out ? '<div class="avail out"><strong>Currently out of stock</strong><span>Check back soon — this item is not available right now.</span></div>'
    : p.stock !== undefined ? `<div class="avail low"><strong>Only ${p.stock} left</strong><span>Selling fast.</span></div>` : '';
  $('#modalBox').innerHTML = `
    <button class="close modal-close" data-close aria-label="Close">✕</button>
    <div class="modal-img">${p.colors.map((c, k) => `<img class="cimg ${k === ci ? 'on' : ''}" src="${esc(c.img)}" alt="${esc(p.name)} in ${esc(c.name)}" draggable="false">`).join('')}</div>
    <div class="modal-info">
      <span class="card-cat">${esc(p.cat)}</span><h3>${esc(p.name)}</h3>
      <span class="rating">★ ${p.rating} rating</span>
      <p>${esc(p.desc)}</p><div class="price">${priceHtml(p)}</div>
      ${statusNote}
      <div class="opt-label">Colour: <b id="colName">${esc(p.colors[ci].name)}</b></div>
      <div class="opts">${p.colors.map((c, k) => `<button type="button" class="swatch-lg ${k === ci ? 'on' : ''} ${c.soldOut ? 'soldout' : ''}" data-mcolor="${k}" style="--c:${esc(c.hex)}" aria-label="${esc(c.name)}" title="${esc(c.name)}${c.soldOut ? ' — sold out' : ''}"></button>`).join('')}</div>
      <div class="opt-label">Size</div>
      <div class="opts">${p.sizes.map((s, i) => `<button class="chip ${i === 0 ? 'sel' : ''}" data-size="${esc(s)}">${esc(s)}</button>`).join('')}</div>
      <button class="btn btn-primary full" id="addBtn">Add to bag</button>
    </div>`;
  $('#modal').classList.add('show');
  const refreshBtn = () => {
    const b = $('#addBtn');
    if (out) { b.disabled = true; b.textContent = 'Out of stock'; }
    else if (p.colors[ci].soldOut) { b.disabled = true; b.textContent = 'This colour is sold out'; }
    else { b.disabled = false; b.textContent = pre ? 'Pre-order now' : 'Add to bag'; }
  };
  refreshBtn();
  const setColor = (k) => {
    ci = k;
    document.querySelectorAll('#modalBox .cimg').forEach((x, i) => x.classList.toggle('on', i === k));
    document.querySelectorAll('#modalBox .swatch-lg').forEach((x, i) => x.classList.toggle('on', i === k));
    $('#colName').textContent = p.colors[k].name; refreshBtn();
  };
  $('#modalBox').onclick = (e) => {
    const sw = e.target.closest('[data-mcolor]');
    if (sw) setColor(+sw.dataset.mcolor);
    const c = e.target.closest('.chip');
    if (c) { size = c.dataset.size; document.querySelectorAll('.chip').forEach((x) => x.classList.toggle('sel', x === c)); }
    if (e.target.id === 'addBtn' && !e.target.disabled) {
      state.sel[p.id] = ci;
      addToCart(p.id, size, p.colors[ci].name); $('#modal').classList.remove('show'); renderGrid();
    }
  };
  // hovering a swatch previews the colour; leaving restores the selected one
  $('#modalBox').onpointerover = (e) => { const sw = e.target.closest('[data-mcolor]'); if (sw && e.pointerType !== 'touch') document.querySelectorAll('#modalBox .cimg').forEach((x, i) => x.classList.toggle('on', i === +sw.dataset.mcolor)); };
  $('#modalBox').onpointerout = (e) => { if (e.target.closest('[data-mcolor]') && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('[data-mcolor]'))) document.querySelectorAll('#modalBox .cimg').forEach((x, i) => x.classList.toggle('on', i === ci)); };
}

// ---------- Colour preview (hover / long-press on product image) ----------
const preview = { card: null, idx: 0, delay: null, timer: null, auto: null };
let suppressClickUntil = 0;

function showColor(card, idx) {
  const p = prod(+card.dataset.id);
  card.querySelectorAll('.cimg').forEach((im, i) => im.classList.toggle('on', i === idx));
  card.querySelectorAll('[data-swatch]').forEach((b) => b.classList.toggle('on', +b.dataset.swatch.split(':')[1] === idx));
  const nm = card.querySelector('.sw-name'); if (nm) nm.textContent = p.colors[idx].name;
}
function pauseCycle() { clearTimeout(preview.delay); clearInterval(preview.timer); }
function stopPreview(revert = true) {
  pauseCycle(); clearTimeout(preview.auto);
  const card = preview.card; preview.card = null;
  if (card) { card.classList.remove('previewing'); if (revert && document.body.contains(card)) showColor(card, state.sel[+card.dataset.id] || 0); }
}
function startPreview(card, immediate = false) {
  const p = prod(+card.dataset.id);
  if (!p || p.colors.length < 2) return;
  stopPreview(false);
  preview.card = card; preview.idx = state.sel[p.id] || 0; card.classList.add('previewing');
  const cycle = () => { preview.idx = (preview.idx + 1) % p.colors.length; showColor(card, preview.idx); };
  preview.delay = setTimeout(() => { cycle(); preview.timer = setInterval(cycle, 1400); }, immediate ? 0 : 700);
  if (immediate) preview.auto = setTimeout(() => stopPreview(), 8000); // touch: auto-close
}

(() => {
  const grid = $('#productGrid');
  const cardOf = (el) => el.closest('.card');
  // Mouse: hovering the image reveals swatches, then auto-cycles colours
  grid.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const sw = e.target.closest('.sw');
    if (sw) { const [, i] = sw.dataset.swatch.split(':').map(Number); pauseCycle(); preview.idx = i; showColor(cardOf(sw), i); return; }
    const im = e.target.closest('.card-img');
    if (im && !im.contains(e.relatedTarget)) startPreview(cardOf(im));
  });
  grid.addEventListener('pointerout', (e) => {
    if (e.pointerType === 'touch') return;
    const sw = e.target.closest('.sw');
    if (sw && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('.sw')) && e.relatedTarget && e.relatedTarget.closest('.card-img')) { startPreview(cardOf(sw)); return; }
    const im = e.target.closest('.card-img');
    if (im && !im.contains(e.relatedTarget)) stopPreview();
  });
  // Touch: press and hold the image to preview colours
  const lp = { timer: null, x: 0, y: 0, fired: false };
  grid.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || e.target.closest('.heart, .sw')) return;
    const im = e.target.closest('.card-img'); if (!im) return;
    lp.x = e.clientX; lp.y = e.clientY; lp.fired = false;
    lp.timer = setTimeout(() => { lp.fired = true; startPreview(cardOf(im), true); if (navigator.vibrate) navigator.vibrate(15); }, 450);
  });
  grid.addEventListener('pointermove', (e) => { if (lp.timer && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 10) { clearTimeout(lp.timer); lp.timer = null; } });
  const endPress = () => { clearTimeout(lp.timer); lp.timer = null; if (lp.fired) { suppressClickUntil = Date.now() + 500; lp.fired = false; } };
  grid.addEventListener('pointerup', endPress);
  grid.addEventListener('pointercancel', endPress);
  grid.addEventListener('contextmenu', (e) => { if (e.target.closest('.card-img')) e.preventDefault(); });
  document.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && preview.card && !e.target.closest('.swatches')) stopPreview(); });
})();

// events
document.addEventListener('click', (e) => {
  if (Date.now() < suppressClickUntil && e.target.closest('.card')) return; // ignore the click that ends a long-press
  const swatch = e.target.closest('[data-swatch]');
  if (swatch) {
    const [id, i] = swatch.dataset.swatch.split(':').map(Number);
    state.sel[id] = i; stopPreview(false);
    showColor(document.querySelector(`.card[data-id="${id}"]`), i);
    return;
  }
  const cat = e.target.closest('[data-cat]');
  if (cat) { state.cat = cat.dataset.cat; state.wishOnly = false; render(); return; }
  const heart = e.target.closest('[data-wish]');
  if (heart) {
    e.stopPropagation(); const id = +heart.dataset.wish;
    const i = state.wish.indexOf(id);
    if (i > -1) { state.wish.splice(i, 1); toast('Removed from wishlist'); } else { state.wish.push(id); toast('Saved to wishlist ♥'); }
    save(); renderGrid(); renderBadges(); return;
  }
  const card = e.target.closest('.card');
  if (card) {
    if (preview.card === card) state.sel[+card.dataset.id] = preview.idx; // open on the colour being shown
    return openModal(+card.dataset.id);
  }
  const d = e.target.closest('[data-dec]'), n = e.target.closest('[data-inc]'), r = e.target.closest('[data-rm]');
  if (d) { const it = state.cart[+d.dataset.dec]; if (--it.qty <= 0) state.cart.splice(+d.dataset.dec, 1); renderCart(); }
  if (n) { state.cart[+n.dataset.inc].qty++; renderCart(); }
  if (r) { state.cart.splice(+r.dataset.rm, 1); renderCart(); }
  if (e.target.closest('[data-close]') || e.target.id === 'overlay' || e.target.id === 'modal') closeAll();
});

$('#cartBtn').onclick = openDrawer;
$('#wishlistBtn').onclick = () => { state.wishOnly = !state.wishOnly; render(); document.getElementById('shop').scrollIntoView(); toast(state.wishOnly ? 'Showing wishlist' : 'Showing all'); };
$('#searchInput').oninput = (e) => { state.q = e.target.value; renderGrid(); };
$('#sortSelect').onchange = (e) => { state.sort = e.target.value; renderGrid(); };
$('#priceRange').oninput = (e) => { state.max = +e.target.value; $('#priceVal').textContent = money(state.max); renderGrid(); };

// ---------- Checkout ----------
const BANKS = ['Maybank2u', 'CIMB Clicks', 'Public Bank', 'RHB Now', 'Hong Leong Connect', 'AmOnline (AmBank)', 'Bank Islam', 'Bank Rakyat', 'BSN', 'Affin Bank', 'Alliance Bank', 'OCBC Bank', 'UOB Bank', 'Standard Chartered', 'HSBC Bank'];
const WALLETS = [
  { id: 'tng', name: "Touch 'n Go eWallet", color: '#005eb8' },
  { id: 'grab', name: 'GrabPay', color: '#00b14f' },
  { id: 'shopee', name: 'ShopeePay', color: '#ee4d2d' },
  { id: 'boost', name: 'Boost', color: '#e4002b' },
];
const PAY_LABEL = { fpx: 'FPX Online Banking', duitnow: 'DuitNow QR', ewallet: 'E-Wallet' };
const cartSubtotal = () => state.cart.reduce((s, it) => { const p = prod(it.id); return s + (p ? p.price * it.qty : 0); }, 0);
const shippingFee = (sub, st) => (sub >= SETTINGS.freeShipMin || !sub ? 0 : EAST_MY.includes(st) ? SETTINGS.shipEast : SETTINGS.shipWest);
const CO_FORM_HTML = $('#checkoutBody').innerHTML;
const payMethod = () => document.querySelector('input[name=pay]:checked').value;

function fakeQR(seed) {
  const n = 25; let s = seed, cells = '';
  const rnd = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const finder = (x, y) => (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let on;
    if (finder(x, y)) {
      const lx = x < 7 ? x : x - (n - 7), ly = y < 7 ? y : y - (n - 7);
      const d = Math.max(Math.abs(lx - 3), Math.abs(ly - 3));
      on = d !== 2;
    } else on = rnd() > 0.5;
    if (on) cells += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
  }
  return `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" width="180" height="180" aria-label="Demo DuitNow QR code"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><g fill="#2a211b">${cells}</g></svg>`;
}

function renderPayPanel() {
  const m = payMethod(), panel = $('#payPanel');
  if (m === 'fpx') {
    panel.innerHTML = `<label>Select your bank<select id="fBank"><option value="">Choose bank</option>${BANKS.map((b) => `<option>${b}</option>`).join('')}</select></label>
      <p class="pay-note">You will be redirected to your bank's secure login page to authorise the payment.</p>`;
  } else if (m === 'duitnow') {
    const total = cartSubtotal() + shippingFee(cartSubtotal(), $('#fState').value);
    panel.innerHTML = `<div class="qr-box">${fakeQR(7 + state.cart.length * 31)}<div><strong>Scan to pay ${money(total)}</strong>
      <p class="pay-note">Open any banking or e-wallet app, choose <em>Scan / DuitNow QR</em>, and scan this code. The QR is valid for 15 minutes.</p><span class="dn-badge">DuitNow QR</span></div></div>`;
  } else {
    panel.innerHTML = `<div class="wallets">${WALLETS.map((w, i) => `<label class="wallet"><input type="radio" name="wallet" value="${w.id}" ${i === 0 ? 'checked' : ''}><span><i style="background:${w.color}">${w.name[0]}</i>${w.name}</span></label>`).join('')}</div>
      <p class="pay-note">You will be redirected to the e-wallet app to confirm payment.</p>`;
  }
}

function renderCheckoutSummary() {
  const sub = cartSubtotal(), st = $('#fState') ? $('#fState').value : '', fee = shippingFee(sub, st);
  $('#coItems').innerHTML = state.cart.map((it) => {
    const p = prod(it.id), c = colorOf(p, it.color);
    const pre = p.status === 'pre_order' ? ' · <b class="pre-txt">Pre-order</b>' : '';
    return `<div class="co-item"><div class="co-thumb"><img src="${esc(c.img)}" alt="${esc(p.name)} in ${esc(c.name)}"><span>${it.qty}</span></div><div><strong>${esc(p.name)}</strong><small>${esc(c.name)} · Size ${esc(it.size)}${pre}</small></div><span>${money(p.price * it.qty)}</span></div>`;
  }).join('');
  $('#coSub').textContent = money(sub);
  $('#coShip').textContent = fee ? money(fee) : 'FREE';
  $('#coTotal').textContent = money(sub + fee);
  const pres = state.cart.map((it) => prod(it.id)).filter((p) => p.status === 'pre_order');
  const preNote = pres.length ? ' Your bag has pre-order items — they ship once available.' : '';
  $('#shipHint').textContent = (sub >= SETTINGS.freeShipMin ? '🎉 You qualify for free shipping.' :
    `Add ${money(SETTINGS.freeShipMin - sub)} more for free shipping. ${st ? '' : `Shipping: ${money(SETTINGS.shipWest)} (West) / ${money(SETTINGS.shipEast)} (East Malaysia).`}`) + preNote;
  if (payMethod() === 'duitnow') renderPayPanel();
}

function openCheckout() {
  if (!state.cart.length) return toast('Your bag is empty');
  closeAll();
  if (!$('#checkoutForm')) $('#checkoutBody').innerHTML = CO_FORM_HTML;
  renderPayPanel(); renderCheckoutSummary();
  $('#checkout').classList.add('show'); document.body.style.overflow = 'hidden';
  $('#checkout').scrollTop = 0;
}
function closeCheckout() { $('#checkout').classList.remove('show'); document.body.style.overflow = ''; }

function setErr(id, msg) {
  const el = document.getElementById(id), lab = el.closest('label');
  lab.classList.toggle('has-err', !!msg);
  let e = lab.querySelector('.err-msg');
  if (msg) { if (!e) { e = document.createElement('em'); e.className = 'err-msg'; lab.appendChild(e); } e.textContent = msg; } else if (e) e.remove();
  return !msg;
}

function validateCheckout() {
  const v = (id) => document.getElementById(id).value.trim();
  const phone = v('fPhone').replace(/[\s-]/g, '');
  const res = [
    setErr('fName', v('fName').length < 2 ? 'Please enter your full name' : ''),
    setErr('fPhone', /^(\+?60|0)1\d{8,9}$/.test(phone) ? '' : 'Enter a valid Malaysian mobile number'),
    setErr('fEmail', /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v('fEmail')) ? '' : 'Enter a valid email address'),
    setErr('fAddr1', v('fAddr1').length < 5 ? 'Please enter your street address' : ''),
    setErr('fPost', /^\d{5}$/.test(v('fPost')) ? '' : 'Postcode must be 5 digits'),
    setErr('fCity', v('fCity') ? '' : 'Please enter your city'),
    setErr('fState', v('fState') ? '' : 'Please select a state'),
  ];
  let ok = res.every(Boolean);
  if (payMethod() === 'fpx' && !$('#fBank').value) { toast('Please choose your bank for FPX'); ok = false; }
  if (!ok) { const first = document.querySelector('.has-err'); if (first) first.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  return ok;
}

async function placeOrder() {
  const v = (id) => document.getElementById(id).value.trim();
  const method = payMethod();
  const detail = method === 'fpx' ? $('#fBank').value : method === 'ewallet' ? WALLETS.find((w) => w.id === document.querySelector('input[name=wallet]:checked').value).name : 'Any banking / e-wallet app';
  const payload = {
    customer: { name: v('fName'), email: v('fEmail'), phone: v('fPhone') },
    shipping: { addr1: v('fAddr1'), addr2: v('fAddr2'), postcode: v('fPost'), city: v('fCity'), state: v('fState'), note: v('fNote') },
    payment: { method, detail },
    items: state.cart.map(({ id, size, color, qty }) => ({ id, size, color, qty })),
  };
  const addr = [payload.shipping.addr1, payload.shipping.addr2, `${payload.shipping.postcode} ${payload.shipping.city}`, payload.shipping.state].filter(Boolean).join(', ');
  const btn = $('#placeBtn'); btn.disabled = true;
  btn.textContent = method === 'fpx' ? 'Redirecting to your bank…' : method === 'ewallet' ? 'Opening e-wallet…' : 'Confirming payment…';
  const reset = () => { btn.disabled = false; btn.textContent = 'Place order'; };
  try {
    const [res] = await Promise.all([
      fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }),
      new Promise((r) => setTimeout(r, 1500)),
    ]);
    const data = await res.json();
    if (!res.ok) {
      reset(); toast(data.error || 'Could not place your order');
      await loadStore(); render(); renderCart(); renderCheckoutSummary(); return;
    }
    const o = data.order;
    state.cart = []; renderCart();
    $('#checkoutBody').innerHTML = `<div class="success">
      <div class="tick">✓</div><h2>Thank you, ${esc(payload.customer.name.split(' ')[0])}!</h2>
      <p>Your order <strong>#${esc(o.id)}</strong> has been placed. A confirmation will be sent to <strong>${esc(payload.customer.email)}</strong>.</p>
      <div class="success-box">
        <div><span>Total paid</span><strong>${money(o.total)}</strong></div>
        <div><span>Payment</span><strong>${esc(PAY_LABEL[method])} — ${esc(detail)}</strong></div>
        <div><span>Contact</span><strong>${esc(payload.customer.phone)}</strong></div>
        <div><span>Ship to</span><strong>${esc(addr)}</strong></div>
        ${o.hasPreorder ? '<div><span>Note</span><strong>Pre-order items will ship once they are available.</strong></div>' : ''}
      </div>
      <p class="pay-note">This is a demo store — no payment was taken and no items will be shipped.</p>
      <button class="btn btn-primary" data-close-checkout>Continue shopping</button></div>`;
    $('#checkout').scrollTop = 0;
    loadStore().then(render).catch(() => {});
  } catch (err) {
    reset(); toast('Network problem — please try again.');
  }
}

$('#checkoutBtn').onclick = openCheckout;
$('#checkout').addEventListener('click', (e) => { if (e.target.closest('[data-close-checkout]')) { e.preventDefault(); closeCheckout(); } });
$('#checkout').addEventListener('change', (e) => {
  if (e.target.name === 'pay') renderPayPanel();
  if (e.target.id === 'fState') renderCheckoutSummary();
});
$('#checkout').addEventListener('input', (e) => { if (e.target.closest('.has-err')) { const l = e.target.closest('label'); l.classList.remove('has-err'); l.querySelector('.err-msg')?.remove(); } });
$('#checkout').addEventListener('submit', (e) => { e.preventDefault(); if (validateCheckout()) placeOrder(); });
$('#newsForm').onsubmit = async (e) => {
  e.preventDefault();
  const email = $('#newsEmail').value;
  try {
    const r = await fetch('/api/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
    if (!r.ok) throw 0;
    e.target.reset(); toast('Thanks for subscribing ✦');
  } catch { toast('Could not subscribe — please check your email address.'); }
};
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeAll(); closeCheckout(); } });
window.addEventListener('scroll', () => $('#siteHeader').classList.toggle('scrolled', scrollY > 10));

// ---------- start ----------
(async function init() {
  try { await loadStore(); render(); renderCart(); }
  catch {
    $('#productGrid').innerHTML = '<p class="empty">The store could not be loaded. Please start the server (<code>node server.js</code>) and refresh.</p>';
  }
  // pick up admin changes (stock, prices, sold-out) while the page stays open
  setInterval(async () => {
    if ($('#checkout').classList.contains('show') || $('#modal').classList.contains('show') || preview.card) return;
    try { await loadStore(); render(); renderCart(); } catch {}
  }, 60000);
})();
