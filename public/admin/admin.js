'use strict';
/* Admin dashboard — talks to /api/admin/* (Bearer token kept in sessionStorage) */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => 'RM ' + Number(n || 0).toLocaleString('en-MY', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const dt = (iso) => new Date(iso).toLocaleString('en-MY', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const dshort = (iso) => new Date(iso).toLocaleDateString('en-MY', { day: 'numeric', month: 'short' });
const img = (p) => '/' + (p || 'images/placeholder.svg');

const AVAIL_LABEL = { in_stock: 'In stock', out_of_stock: 'Out of stock', pre_order: 'Pre-order' };
const STATUSES = ['new', 'processing', 'shipped', 'delivered', 'cancelled'];
const STATUS_LABEL = { new: 'New', processing: 'Processing', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled' };
const PAY_STATUSES = ['paid', 'pending', 'refunded'];
const PAY_LABEL = { fpx: 'FPX', duitnow: 'DuitNow QR', ewallet: 'E-Wallet' };
const pill = (kind, label) => `<span class="pill p-${kind}">${esc(label)}</span>`;
const TITLES = { dashboard: 'Dashboard', products: 'Products & Stock', orders: 'Orders', customers: 'Customers', settings: 'Website & Settings' };

const S = {
  token: sessionStorage.getItem('adm_token') || '', user: null,
  products: [], orders: [], customers: [], subs: [], settings: null, stats: null,
  page: 'dashboard', pf: { q: '', cat: '', status: '' }, of: { q: '', status: '' }, cTab: 'customers', cq: '',
  sel: new Set(), knownOrders: null,
};

/* ---------------------------------------------------------------- helpers */
function toast(msg, kind = '') {
  const t = $('#toast'); t.textContent = msg; t.className = 'toast show ' + kind;
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 3000);
}
async function api(path, { method = 'GET', body } = {}) {
  const r = await fetch('/api/admin' + path, {
    method, headers: { 'Content-Type': 'application/json', ...(S.token ? { Authorization: 'Bearer ' + S.token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 401 && path !== '/login') { signedOut('Your session expired. Please sign in again.'); throw new Error('auth'); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || 'Something went wrong'), { errors: data.errors });
  return data;
}
function beep() {
  try {
    const c = new (window.AudioContext || window.webkitAudioContext)(); const o = c.createOscillator(), g = c.createGain();
    o.connect(g); g.connect(c.destination); o.frequency.value = 880; g.gain.setValueAtTime(0.08, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.4); o.start(); o.stop(c.currentTime + 0.4);
  } catch (e) { /* audio not allowed yet */ }
}
function fileToJpeg(file, max = 1400) {
  return new Promise((resolve, reject) => {
    const im = new Image(), url = URL.createObjectURL(file);
    im.onload = () => {
      const k = Math.min(1, max / Math.max(im.width, im.height)), w = Math.round(im.width * k), h = Math.round(im.height * k);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(im, 0, 0, w, h);
      URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.88));
    };
    im.onerror = () => reject(new Error('Could not read that image'));
    im.src = url;
  });
}
async function uploadImage(file, max) { const data = await fileToJpeg(file, max); return (await api('/upload', { method: 'POST', body: { data } })).path; }
const waLink = (phone) => { let d = String(phone).replace(/\D/g, ''); if (d.startsWith('0')) d = '60' + d.slice(1); return 'https://wa.me/' + d; };
const addrText = (a) => [a.addr1, a.addr2, `${a.postcode} ${a.city}`, a.state].filter(Boolean).join(', ');

/* ------------------------------------------------------------------- auth */
function showLogin(msg) {
  $('#app').hidden = true; $('#login').hidden = false;
  const e = $('#loginError'); e.hidden = !msg; e.textContent = msg || '';
  setTimeout(() => $('#loginPass').focus(), 50);
}
function signedOut(msg) { S.token = ''; sessionStorage.removeItem('adm_token'); clearInterval(S.poll); showLogin(msg); }
$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault(); const b = $('#loginBtn'); b.disabled = true; b.textContent = 'Signing in…';
  try {
    const r = await api('/login', { method: 'POST', body: { username: $('#loginUser').value, password: $('#loginPass').value } });
    S.token = r.token; sessionStorage.setItem('adm_token', r.token); $('#loginPass').value = '';
    await startApp(r);
  } catch (err) { showLogin(err.message); }
  b.disabled = false; b.textContent = 'Sign in';
});
$('#logoutBtn').onclick = async () => { try { await api('/logout', { method: 'POST' }); } catch (e) { /* ignore */ } signedOut(); };

async function startApp(me) {
  $('#login').hidden = true; $('#app').hidden = false;
  S.user = me; showDefaultWarning();
  await loadAll(); route();
  clearInterval(S.poll); S.poll = setInterval(poll, 15000);
}
function showDefaultWarning() {
  const w = $('#warn');
  w.hidden = !S.user.isDefault;
  w.innerHTML = '⚠️ You are still using the <b>default admin password</b>. Please <a href="#/settings">change it in Settings</a> before sharing this site.';
}

/* ------------------------------------------------------------------- data */
async function loadAll() {
  const [products, orders, customers, subs, settings, stats] = await Promise.all([
    api('/products'), api('/orders'), api('/customers'), api('/subscribers'), api('/settings'), api('/stats')]);
  Object.assign(S, { products, orders, customers, subs, settings, stats }); S.knownOrders = stats.orders; updateBadge();
}
function updateBadge() {
  const n = S.stats ? S.stats.newOrders : 0; const b = $('#navOrders'); b.hidden = !n; b.textContent = n;
  document.title = (n ? `(${n}) ` : '') + 'Admin Dashboard — Arqsyah Clothing';
}
async function poll() {
  try {
    const stats = await api('/stats');
    if (S.knownOrders !== null && stats.orders > S.knownOrders) {
      const diff = stats.orders - S.knownOrders; beep();
      toast(`🛍 ${diff} new order${diff > 1 ? 's' : ''} received!`, 'ok');
      await loadAll(); if (!$('#panel').classList.contains('open') && !$('#modal').classList.contains('show')) route();
    } else { S.stats = stats; updateBadge(); }
  } catch (e) { /* offline or signed out */ }
}

/* ----------------------------------------------------------------- router */
function route() {
  const page = (location.hash.replace(/^#\/?/, '') || 'dashboard').split('?')[0];
  S.page = TITLES[page] ? page : 'dashboard';
  $$('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.page === S.page));
  $('#pageTitle').textContent = TITLES[S.page];
  closeMenu();
  const views = { dashboard: viewDashboard, products: viewProducts, orders: viewOrders, customers: viewCustomers, settings: viewSettings };
  $('#view').innerHTML = views[S.page](); window.scrollTo(0, 0);
  if (S.page === 'products') refreshProducts();
  if (S.page === 'orders') refreshOrders();
  if (S.page === 'customers') refreshCustomers();
  if (S.page === 'settings') bindSettings();
}
window.addEventListener('hashchange', () => { if (S.token) route(); });
const openMenu = () => { $('#side').classList.add('open'); $('#scrim').classList.add('show'); };
const closeMenu = () => { $('#side').classList.remove('open'); $('#scrim').classList.remove('show'); };
$('#menuBtn').onclick = openMenu; $('#scrim').onclick = closeMenu;
function go(page, filter) {
  if (page === 'orders' && filter !== undefined) S.of.status = filter;
  if (page === 'products' && filter !== undefined) S.pf.status = filter;
  if (location.hash === '#/' + page) route(); else location.hash = '#/' + page;
}

/* -------------------------------------------------------------- dashboard */
function viewDashboard() {
  const s = S.stats, max = Math.max(1, ...s.days.map((d) => d.revenue));
  const stat = (label, val, sub, color, go) => `<div class="stat ${go ? 'click' : ''}" style="--c:${color}" ${go ? `data-go="${go[0]}" data-filter="${go[1]}"` : ''}><span>${label}</span><strong>${val}</strong><small>${sub}</small></div>`;
  return `
    <div class="stats">
      ${stat('Revenue', money(s.revenue), 'excluding cancelled orders', '#b5623f')}
      ${stat('Orders', s.orders, 'all time', '#2f6fb5', ['orders', ''])}
      ${stat('Needs action', s.newOrders, 'new orders to process', '#b9791a', ['orders', 'new'])}
      ${stat('Customers', s.customers, `${s.subscribers} newsletter subscribers`, '#3d7a4a', ['customers'])}
    </div>
    <div class="stats">
      ${stat('Products', s.products, 'in your catalogue', '#6b4fb5', ['products', ''])}
      ${stat('Out of stock', s.outOfStock, 'hidden from buying', '#b3392f', ['products', 'out_of_stock'])}
      ${stat('Pre-order', s.preOrder, 'open for pre-order', '#964c2d', ['products', 'pre_order'])}
      ${stat('Low stock', s.lowStock.length, `at or below ${S.settings.lowStockThreshold} units`, '#b9791a')}
    </div>
    <div class="grid2">
      <div class="card"><h2>Sales — last 7 days <small>${money(s.days.reduce((a, d) => a + d.revenue, 0))}</small></h2>
        <div class="chart">${s.days.map((d) => `<div class="bar" title="${d.orders} order(s)"><b>${d.revenue ? money(d.revenue) : ''}</b><div style="height:${Math.max(2, (d.revenue / max) * 100)}%"></div><span>${new Date(d.date + 'T00:00').toLocaleDateString('en-MY', { weekday: 'short' })}</span></div>`).join('')}</div>
      </div>
      <div class="card"><h2>Top sellers</h2>
        <div class="list">${s.topProducts.length ? s.topProducts.map((t, i) => `<div class="li"><span class="rank">${i + 1}</span><div class="grow"><b>${esc(t.name)}</b></div><span class="muted">${t.qty} sold</span></div>`).join('') : '<p class="muted">No sales yet.</p>'}</div>
      </div>
    </div>
    <div class="grid2">
      <div class="card"><h2>Recent orders <a class="btn ghost small" href="#/orders">View all</a></h2>
        ${s.recent.length ? `<div class="table-wrap" style="box-shadow:none"><table><tbody>${s.recent.map((o) => `<tr class="clickable" data-order="${o.id}"><td><b>${o.id}</b><br><small class="muted">${dt(o.createdAt)}</small></td><td>${esc(o.customer.name)}</td><td class="num">${money(o.total)}</td><td>${pill(o.status, STATUS_LABEL[o.status])}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Orders will appear here as soon as customers check out.</p>'}
      </div>
      <div class="card"><h2>Low stock alerts</h2>
        <div class="list">${s.lowStock.length ? s.lowStock.map((p) => `<div class="li"><img src="${img(p.img)}" alt=""><div class="grow"><b>${esc(p.name)}</b><small class="muted">${p.stock} left</small></div><button class="btn ghost small" data-edit="${p.id}">Update</button></div>`).join('') : '<p class="muted">All products are well stocked 🎉</p>'}</div>
      </div>
    </div>`;
}

/* --------------------------------------------------------------- products */
function filteredProducts() {
  const q = S.pf.q.toLowerCase();
  return S.products.filter((p) => (!S.pf.cat || p.cat === S.pf.cat) && (!S.pf.status || p.eff === S.pf.status) && (!q || (p.name + ' ' + p.cat).toLowerCase().includes(q)));
}
function productRow(p) {
  const stockCell = p.status === 'pre_order'
    ? `<span class="muted">${p.preorderCount || 0}${p.preorderLimit ? ' / ' + p.preorderLimit : ''} pre-ordered</span>`
    : `<input type="number" min="0" class="stock-in" data-id="${p.id}" value="${p.stock}" aria-label="Stock for ${esc(p.name)}">`;
  const auto = p.status === 'in_stock' && p.eff === 'out_of_stock' ? '<br><small class="muted">auto: no stock</small>' : p.status === 'pre_order' && p.eff === 'out_of_stock' ? '<br><small class="muted">pre-order full</small>' : '';
  return `<tr data-id="${p.id}">
    <td><input type="checkbox" class="sel" data-id="${p.id}" ${S.sel.has(p.id) ? 'checked' : ''} aria-label="Select ${esc(p.name)}"></td>
    <td><div class="pcell"><img src="${img(p.img)}" alt=""><div><b>${esc(p.name)}</b><small>${p.colors.length} colour${p.colors.length > 1 ? 's' : ''} · ${p.sizes.length} size${p.sizes.length > 1 ? 's' : ''}${p.tag ? ' · ' + esc(p.tag) : ''}</small></div></div></td>
    <td>${esc(p.cat)}</td>
    <td class="num">${p.salePrice > 0 && p.salePrice < p.price ? `<b>${money(p.salePrice)}</b><br><small class="muted"><s>${money(p.price)}</s></small>` : money(p.price)}</td>
    <td>${stockCell}</td>
    <td><select class="avail-sel av-${p.status}" data-id="${p.id}" aria-label="Availability of ${esc(p.name)}">${Object.entries(AVAIL_LABEL).map(([k, l]) => `<option value="${k}" ${p.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select>${auto}</td>
    <td><label class="switch" title="Show on storefront"><input type="checkbox" class="vis" data-id="${p.id}" ${p.visible ? 'checked' : ''}><span></span></label></td>
    <td><div class="rowact"><button class="btn ghost small" data-edit="${p.id}">Edit</button><button class="btn danger small" data-del="${p.id}">Delete</button></div></td></tr>`;
}
function viewProducts() {
  S.sel.clear();
  return `
    <div class="toolbar">
      <input type="search" class="grow" id="pq" placeholder="Search products…" value="${esc(S.pf.q)}" aria-label="Search products">
      <select id="pcat" aria-label="Filter by category"><option value="">All categories</option>${S.settings.categories.map((c) => `<option ${S.pf.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      <select id="pstatus" aria-label="Filter by availability"><option value="">All availability</option>${Object.entries(AVAIL_LABEL).map(([k, l]) => `<option value="${k}" ${S.pf.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <button class="btn primary" data-edit="new">+ Add product</button>
    </div>
    <div id="bulk"></div>
    <div class="table-wrap"><table>
      <thead><tr><th><input type="checkbox" id="selAll" aria-label="Select all"></th><th>Product</th><th>Category</th><th class="num">Price</th><th>Stock</th><th>Availability</th><th>Visible</th><th></th></tr></thead>
      <tbody id="pbody"></tbody></table></div>
    <p class="muted small" style="margin-top:12px">Tip: set a product to <b>Out of stock</b> or <b>Pre-order</b> straight from the Availability dropdown — the storefront updates within a minute. “In stock” items with 0 units are marked out of stock automatically.</p>`;
}
function refreshProducts() {
  const list = filteredProducts();
  $('#pbody').innerHTML = list.length ? list.map(productRow).join('') : '<tr><td colspan="8" class="empty">No products match your filters.</td></tr>';
  const n = S.sel.size; const bar = $('#bulk');
  bar.innerHTML = n ? `<div class="bulk"><b>${n} selected</b>
    <button class="btn small" data-bulk="status:in_stock">Mark in stock</button><button class="btn small" data-bulk="status:out_of_stock">Mark out of stock</button>
    <button class="btn small" data-bulk="status:pre_order">Mark pre-order</button><button class="btn small" data-bulk="visible:false">Hide</button>
    <button class="btn small" data-bulk="visible:true">Show</button><button class="btn small" data-bulk="delete:1">Delete</button></div>` : '';
  const all = $('#selAll'); if (all) all.checked = list.length > 0 && list.every((p) => S.sel.has(p.id));
}
async function reloadProducts() { [S.products, S.stats] = await Promise.all([api('/products'), api('/stats')]); updateBadge(); }

/* product form modal */
function openProductForm(id) {
  const isNew = id === 'new';
  const p = isNew ? { name: '', cat: S.settings.categories[0] || '', price: '', salePrice: 0, stock: 10, status: 'in_stock', preorderDate: '', preorderLimit: 0, tag: '', rating: 4.5, desc: '', sizes: ['S', 'M', 'L'], colors: [{ name: 'Default', hex: '#b5a48f', img: '', soldOut: false }], visible: true } : S.products.find((x) => x.id === +id);
  const colors = p.colors.map((c) => ({ ...c }));
  $('#modalBox').innerHTML = `
    <div class="panel-head"><h2>${isNew ? 'Add product' : 'Edit product'}</h2><button class="x" data-closemodal aria-label="Close">✕</button></div>
    <form class="form" id="pform" novalidate>
      <p class="form-error" id="perr" hidden></p>
      <div class="f2"><label>Product name<input id="f-name" value="${esc(p.name)}" maxlength="100" required></label>
        <label>Category<input id="f-cat" list="catlist" value="${esc(p.cat)}" required><datalist id="catlist">${S.settings.categories.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></label></div>
      <div class="f3"><label>Price (RM)<input id="f-price" type="number" min="0" step="0.01" value="${esc(p.price)}" required></label>
        <label>Sale price (RM) <span class="hint">optional</span><input id="f-sale" type="number" min="0" step="0.01" value="${p.salePrice || ''}"></label>
        <label>Badge <span class="hint">e.g. New, Bestseller</span><input id="f-tag" value="${esc(p.tag)}" maxlength="24"></label></div>
      <div><div class="opt" style="font-size:.78rem;font-weight:600;color:var(--muted);margin-bottom:6px">Availability</div>
        <div class="radio-cards" id="avail">
          <label class="rc in"><input type="radio" name="status" value="in_stock" ${p.status === 'in_stock' ? 'checked' : ''}>In stock<small>Customers can buy now</small></label>
          <label class="rc out"><input type="radio" name="status" value="out_of_stock" ${p.status === 'out_of_stock' ? 'checked' : ''}>Out of stock<small>Shown as “Sold out”</small></label>
          <label class="rc pre"><input type="radio" name="status" value="pre_order" ${p.status === 'pre_order' ? 'checked' : ''}>Pre-order<small>Sell before it arrives</small></label>
        </div></div>
      <div class="f2" id="stockBox"><label>Units in stock<input id="f-stock" type="number" min="0" step="1" value="${p.stock}"></label><span></span></div>
      <div class="f2" id="preBox" hidden><label>Expected ship date<input id="f-pdate" type="date" value="${esc(p.preorderDate)}"></label>
        <label>Pre-order limit <span class="hint">0 = unlimited${p.preorderCount ? ` · ${p.preorderCount} taken` : ''}</span><input id="f-plimit" type="number" min="0" step="1" value="${p.preorderLimit || 0}"></label></div>
      <label>Description<textarea id="f-desc" maxlength="600">${esc(p.desc)}</textarea></label>
      <div class="f2"><label>Sizes <span class="hint">comma separated, e.g. XS, S, M, L</span><input id="f-sizes" value="${esc(p.sizes.join(', '))}"></label>
        <label>Rating (0–5)<input id="f-rating" type="number" min="0" max="5" step="0.1" value="${p.rating}"></label></div>
      <div><div style="font-size:.78rem;font-weight:600;color:var(--muted);margin-bottom:6px">Colours &amp; photos <span class="hint">— the first colour’s photo is the main product photo. Tick “Sold out” to disable just one colour.</span></div>
        <div id="colorList"></div><button type="button" class="btn ghost small" id="addColor">+ Add colour</button></div>
      <label class="chk"><span class="switch"><input type="checkbox" id="f-vis" ${p.visible ? 'checked' : ''}><span></span></span> Visible on the storefront</label>
      <div class="sticky-foot" style="margin:0 -24px -22px;border-radius:0 0 18px 18px"><button type="button" class="btn ghost" data-closemodal>Cancel</button><button class="btn primary" type="submit" id="psave">${isNew ? 'Add product' : 'Save changes'}</button></div>
    </form>`;
  const m = $('#modal'); m.classList.add('show');
  const syncStatus = () => { const st = $('input[name=status]:checked', m).value; $('#stockBox').hidden = st !== 'in_stock'; $('#preBox').hidden = st !== 'pre_order'; };
  const drawColors = () => {
    $('#colorList').innerHTML = colors.map((c, i) => `<div class="color-row" data-i="${i}">
      <input type="color" class="c-hex" value="${esc(c.hex)}" aria-label="Colour swatch">
      <input class="c-name" value="${esc(c.name)}" placeholder="Colour name" maxlength="40" aria-label="Colour name">
      <div class="c-img"><img src="${img(c.img)}" alt=""><button type="button" class="btn ghost small c-up">Upload photo</button><input type="file" class="c-file" accept="image/*" hidden></div>
      <label class="chk"><input type="checkbox" class="c-sold" ${c.soldOut ? 'checked' : ''}> Sold out</label>
      <button type="button" class="x rm-color" ${colors.length < 2 ? 'disabled style="opacity:.3"' : ''} aria-label="Remove colour">✕</button></div>`).join('');
  };
  drawColors(); syncStatus();
  m.onchange = async (e) => {
    if (e.target.name === 'status') syncStatus();
    const row = e.target.closest('.color-row'); if (!row) return; const c = colors[+row.dataset.i];
    if (e.target.classList.contains('c-sold')) c.soldOut = e.target.checked;
    if (e.target.classList.contains('c-hex')) c.hex = e.target.value;
    if (e.target.classList.contains('c-file') && e.target.files[0]) {
      const btn = $('.c-up', row); btn.textContent = 'Uploading…'; btn.disabled = true;
      try { c.img = await uploadImage(e.target.files[0]); drawColors(); toast('Photo uploaded', 'ok'); } catch (err) { toast(err.message, 'err'); drawColors(); }
    }
  };
  m.oninput = (e) => { const row = e.target.closest('.color-row'); if (row && e.target.classList.contains('c-name')) colors[+row.dataset.i].name = e.target.value; };
  m.onclick = (e) => {
    if (e.target.closest('[data-closemodal]') || e.target === m) return closeModal();
    if (e.target.id === 'addColor') { colors.push({ name: '', hex: '#b5a48f', img: '', soldOut: false }); drawColors(); }
    const rm = e.target.closest('.rm-color'); if (rm && colors.length > 1) { colors.splice(+rm.closest('.color-row').dataset.i, 1); drawColors(); }
    if (e.target.classList.contains('c-up')) $('.c-file', e.target.closest('.color-row')).click();
  };
  $('#pform').onsubmit = async (e) => {
    e.preventDefault(); const btn = $('#psave'), err = $('#perr'); err.hidden = true;
    const body = {
      name: $('#f-name').value, cat: $('#f-cat').value, price: $('#f-price').value, salePrice: $('#f-sale').value || 0, tag: $('#f-tag').value,
      status: $('input[name=status]:checked', m).value, stock: $('#f-stock').value, preorderDate: $('#f-pdate').value, preorderLimit: $('#f-plimit').value,
      desc: $('#f-desc').value, sizes: $('#f-sizes').value, rating: $('#f-rating').value, visible: $('#f-vis').checked,
      colors: colors.map((c, i) => ({ ...c, name: c.name.trim() || 'Colour ' + (i + 1) })),
    };
    btn.disabled = true;
    try {
      await api(isNew ? '/products' : '/products/' + p.id, { method: isNew ? 'POST' : 'PUT', body });
      await reloadProducts(); closeModal(); toast(isNew ? 'Product added' : 'Product saved', 'ok');
      if (S.page === 'products' || S.page === 'dashboard') route();
    } catch (ex) { err.hidden = false; err.innerHTML = (ex.errors || [ex.message]).map(esc).join('<br>'); $('#modal').scrollTo(0, 0); }
    btn.disabled = false;
  };
}
function closeModal() { $('#modal').classList.remove('show'); $('#modal').onclick = null; }

/* ----------------------------------------------------------------- orders */
function filteredOrders() {
  const q = S.of.q.toLowerCase();
  return S.orders.filter((o) => (!S.of.status || o.status === S.of.status) && (!q || (o.id + o.customer.name + o.customer.email + o.customer.phone).toLowerCase().includes(q)));
}
function viewOrders() {
  return `
    <div class="toolbar"><input type="search" class="grow" id="oq" placeholder="Search by order #, name, email or phone…" value="${esc(S.of.q)}" aria-label="Search orders">
      <button class="btn ghost" id="csvBtn">⬇ Export CSV</button></div>
    <div class="tabs" id="otabs"></div>
    <div class="table-wrap"><table><thead><tr><th>Order</th><th>Customer</th><th>Items</th><th class="num">Total</th><th>Payment</th><th>Status</th></tr></thead><tbody id="obody"></tbody></table></div>`;
}
function refreshOrders() {
  const count = (s) => (s ? S.orders.filter((o) => o.status === s).length : S.orders.length);
  $('#otabs').innerHTML = ['', ...STATUSES].map((s) => `<button class="tab ${S.of.status === s ? 'on' : ''}" data-ostatus="${s}">${s ? STATUS_LABEL[s] : 'All'}<b>${count(s)}</b></button>`).join('');
  const list = filteredOrders();
  $('#obody').innerHTML = list.length ? list.map((o) => `<tr class="clickable" data-order="${o.id}">
    <td><b>${o.id}</b>${o.hasPreorder ? ' ' + pill('pre', 'Pre-order') : ''}<br><small class="muted">${dt(o.createdAt)}</small></td>
    <td>${esc(o.customer.name)}<br><small class="muted">${esc(o.shipping.city)}, ${esc(o.shipping.state)}</small></td>
    <td>${o.items.reduce((s, l) => s + l.qty, 0)} item(s)</td><td class="num"><b>${money(o.total)}</b></td>
    <td>${pill(o.payment.status, o.payment.status)}<br><small class="muted">${PAY_LABEL[o.payment.method] || o.payment.method}</small></td>
    <td>${pill(o.status, STATUS_LABEL[o.status])}</td></tr>`).join('') : `<tr><td colspan="6" class="empty">${S.orders.length ? 'No orders match your filters.' : 'No orders yet — they will appear here the moment a customer checks out.'}</td></tr>`;
}
function openOrder(id) {
  const o = S.orders.find((x) => x.id === id); if (!o) return;
  const locked = o.status === 'cancelled';
  $('#panel').innerHTML = `
    <div class="panel-head"><div style="flex:1"><h2>${o.id}</h2><small class="muted">${dt(o.createdAt)}</small></div>${pill(o.status, STATUS_LABEL[o.status])}<button class="x" data-closepanel aria-label="Close">✕</button></div>
    <div class="panel-body">
      <div class="sec"><h3>Customer <span><a href="${waLink(o.customer.phone)}" target="_blank" rel="noopener" class="btn ghost small">WhatsApp</a></span></h3>
        <dl class="kv"><dt>Name</dt><dd>${esc(o.customer.name)}</dd><dt>Email</dt><dd><a href="mailto:${esc(o.customer.email)}">${esc(o.customer.email)}</a></dd><dt>Phone</dt><dd><a href="tel:${esc(o.customer.phone)}">${esc(o.customer.phone)}</a></dd></dl></div>
      <div class="sec"><h3>Shipping address <button class="btn ghost small" data-copy="${esc(o.customer.name + ', ' + addrText(o.shipping) + ' — ' + o.customer.phone)}">Copy</button></h3>
        <p>${esc(o.shipping.addr1)}${o.shipping.addr2 ? '<br>' + esc(o.shipping.addr2) : ''}<br>${esc(o.shipping.postcode)} ${esc(o.shipping.city)}<br>${esc(o.shipping.state)}, Malaysia</p>
        ${o.shipping.note ? `<p class="note" style="margin-top:10px"><small>Delivery note</small>${esc(o.shipping.note)}</p>` : ''}</div>
      <div class="sec"><h3>Items</h3>
        ${o.items.map((l) => `<div class="oi"><img src="${img(l.image)}" alt=""><div><b>${esc(l.name)}</b>${l.preorder ? ' ' + pill('pre', 'Pre-order') : ''}<small>${esc(l.color)} · Size ${esc(l.size)} · ${money(l.price)} × ${l.qty}${l.preorder && l.preorderDate ? ' · ships ~' + esc(l.preorderDate) : ''}</small></div><b>${money(l.price * l.qty)}</b></div>`).join('')}
        <div class="totals"><div><span>Subtotal</span><span>${money(o.subtotal)}</span></div><div><span>Shipping</span><span>${o.shippingFee ? money(o.shippingFee) : 'FREE'}</span></div><div class="g"><span>Total</span><span>${money(o.total)}</span></div></div></div>
      <div class="sec"><h3>Manage order</h3>
        <div class="f2"><label>Order status<select id="o-status" ${locked ? 'disabled' : ''}>${STATUSES.map((s) => `<option value="${s}" ${o.status === s ? 'selected' : ''}>${STATUS_LABEL[s]}</option>`).join('')}</select></label>
          <label>Payment status<select id="o-pay">${PAY_STATUSES.map((s) => `<option ${o.payment.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label></div>
        <p class="hint" style="margin:6px 0 10px">Paid with ${PAY_LABEL[o.payment.method] || o.payment.method}${o.payment.detail ? ' — ' + esc(o.payment.detail) : ''}. ${locked ? 'Cancelled orders cannot be re-opened.' : 'Cancelling an order returns its items to stock.'}</p>
        <div class="f2"><label>Courier<input id="o-courier" list="couriers" value="${esc(o.courier)}" placeholder="e.g. J&T, Pos Laju"><datalist id="couriers"><option>J&T Express<option>Pos Laju<option>DHL eCommerce<option>Ninja Van<option>Flash Express<option>GDEX</datalist></label>
          <label>Tracking number<input id="o-track" value="${esc(o.tracking)}" placeholder="Tracking no."></label></div>
        <label style="margin-top:12px">Add internal note<textarea id="o-note" placeholder="Only visible to you…" style="min-height:60px"></textarea></label></div>
      ${o.notes.length ? `<div class="sec"><h3>Notes</h3>${o.notes.slice().reverse().map((n) => `<div class="note"><small>${dt(n.at)}</small>${esc(n.text)}</div>`).join('')}</div>` : ''}
      <div class="sec"><h3>Activity</h3><div class="timeline">${o.history.slice().reverse().map((h) => `<div><span>${esc(h.text)}<small>${dt(h.at)}</small></span></div>`).join('')}</div></div>
    </div>
    <div class="sticky-foot"><button class="btn ghost" data-print="${o.id}">🖨 Packing slip</button><button class="btn primary" id="o-save" data-saveorder="${o.id}">Save changes</button></div>`;
  $('#panel').classList.add('open'); $('#overlay').classList.add('show'); $('#panel').scrollTop = 0;
}
function closePanel() { $('#panel').classList.remove('open'); $('#overlay').classList.remove('show'); }
async function saveOrder(id) {
  const btn = $('#o-save'); btn.disabled = true;
  const o = S.orders.find((x) => x.id === id);
  const body = { status: $('#o-status').value, paymentStatus: $('#o-pay').value, courier: $('#o-courier').value, tracking: $('#o-track').value, note: $('#o-note').value };
  try {
    const upd = await api('/orders/' + id, { method: 'PUT', body });
    Object.assign(o, upd);
    [S.stats, S.products] = await Promise.all([api('/stats'), api('/products')]); updateBadge();
    toast('Order updated', 'ok'); openOrder(id);
    if (S.page === 'orders') refreshOrders(); else if (S.page === 'dashboard') route();
  } catch (e) { toast(e.message, 'err'); btn.disabled = false; }
}
function printSlip(id) {
  const o = S.orders.find((x) => x.id === id); const w = window.open('', '_blank'); if (!w) return toast('Allow pop-ups to print', 'err');
  w.document.write(`<!doctype html><title>Packing slip ${o.id}</title><style>body{font:14px Arial;margin:30px;color:#222}h1{font-size:20px}table{width:100%;border-collapse:collapse;margin:16px 0}td,th{border-bottom:1px solid #ccc;padding:8px;text-align:left}.r{text-align:right}</style>
    <h1>Packing slip — ${o.id}</h1><p>${dt(o.createdAt)}</p><h3>Ship to</h3><p><b>${esc(o.customer.name)}</b><br>${esc(addrText(o.shipping))}<br>Tel: ${esc(o.customer.phone)}</p>
    ${o.shipping.note ? `<p><i>Note: ${esc(o.shipping.note)}</i></p>` : ''}
    <table><tr><th>Item</th><th>Colour</th><th>Size</th><th class="r">Qty</th></tr>${o.items.map((l) => `<tr><td>${esc(l.name)}${l.preorder ? ' (PRE-ORDER)' : ''}</td><td>${esc(l.color)}</td><td>${esc(l.size)}</td><td class="r">${l.qty}</td></tr>`).join('')}</table>
    <p class="r"><b>Total: ${money(o.total)}</b> (${esc(o.payment.status)})</p><script>onload=()=>print()<\/script>`);
  w.document.close();
}
async function exportCsv() {
  try {
    const r = await fetch('/api/admin/orders.csv', { headers: { Authorization: 'Bearer ' + S.token } });
    if (!r.ok) throw new Error('Export failed');
    const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = `orders-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  } catch (e) { toast(e.message, 'err'); }
}

/* -------------------------------------------------------------- customers */
function viewCustomers() {
  return `<div class="tabs"><button class="tab ${S.cTab === 'customers' ? 'on' : ''}" data-ctab="customers">Customers<b>${S.customers.length}</b></button>
    <button class="tab ${S.cTab === 'subs' ? 'on' : ''}" data-ctab="subs">Newsletter subscribers<b>${S.subs.length}</b></button></div>
    <div class="toolbar"><input type="search" class="grow" id="cq" placeholder="Search…" value="${esc(S.cq)}" aria-label="Search"><button class="btn ghost" id="copyEmails">Copy all emails</button></div>
    <div class="table-wrap"><table id="ctable"></table></div>`;
}
function refreshCustomers() {
  const q = S.cq.toLowerCase();
  if (S.cTab === 'customers') {
    const list = S.customers.filter((c) => !q || (c.name + c.email + c.phone).toLowerCase().includes(q));
    $('#ctable').innerHTML = `<thead><tr><th>Customer</th><th>Contact</th><th>Location</th><th class="num">Orders</th><th class="num">Total spent</th><th>Last order</th></tr></thead><tbody>${list.length ? list.map((c) => `<tr class="clickable" data-cust="${esc(c.email)}"><td><b>${esc(c.name)}</b></td><td>${esc(c.email)}<br><small class="muted">${esc(c.phone)}</small></td><td>${c.address ? esc(c.address.city + ', ' + c.address.state) : '—'}</td><td class="num">${c.orders}</td><td class="num"><b>${money(c.spent)}</b></td><td>${dshort(c.lastOrder)}</td></tr>`).join('') : '<tr><td colspan="6" class="empty">No customers yet — they are added automatically from orders.</td></tr>'}</tbody>`;
  } else {
    const list = S.subs.filter((s) => !q || s.email.includes(q));
    $('#ctable').innerHTML = `<thead><tr><th>Email</th><th>Subscribed</th><th></th></tr></thead><tbody>${list.length ? list.map((s) => `<tr><td>${esc(s.email)}</td><td>${dt(s.at)}</td><td class="num"><button class="btn danger small" data-unsub="${esc(s.email)}">Remove</button></td></tr>`).join('') : '<tr><td colspan="3" class="empty">No subscribers yet.</td></tr>'}</tbody>`;
  }
}
function openCustomer(email) {
  const c = S.customers.find((x) => x.email === email); if (!c) return;
  const orders = S.orders.filter((o) => o.customer.email === email);
  $('#modalBox').innerHTML = `<div class="panel-head"><h2>${esc(c.name)}</h2><button class="x" data-closemodal aria-label="Close">✕</button></div>
    <div class="form"><div class="grid3"><div class="sec"><h3>Contact</h3><dl class="kv"><dt>Email</dt><dd><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></dd><dt>Phone</dt><dd><a href="tel:${esc(c.phone)}">${esc(c.phone)}</a> · <a href="${waLink(c.phone)}" target="_blank" rel="noopener">WhatsApp</a></dd><dt>Customer since</dt><dd>${dt(c.firstOrder)}</dd></dl></div>
      <div class="sec"><h3>Latest address</h3><p>${c.address ? esc(addrText(c.address)) : '—'}</p><dl class="kv" style="margin-top:10px"><dt>Orders</dt><dd>${c.orders}</dd><dt>Total spent</dt><dd>${money(c.spent)}</dd></dl></div></div>
      <div class="sec"><h3>Order history</h3><div class="list">${orders.map((o) => `<div class="li"><div class="grow"><b>${o.id}</b><small class="muted">${dt(o.createdAt)} · ${o.items.reduce((s, l) => s + l.qty, 0)} item(s)</small></div>${pill(o.status, STATUS_LABEL[o.status])}<b>${money(o.total)}</b><button class="btn ghost small" data-order="${o.id}" data-closemodal>View</button></div>`).join('')}</div></div></div>`;
  const m = $('#modal'); m.classList.add('show');
  m.onclick = (e) => { const ord = e.target.closest('[data-order]'); if (e.target.closest('[data-closemodal]') || e.target === m) { closeModal(); if (ord) openOrder(ord.dataset.order); } };
}

/* --------------------------------------------------------------- settings */
function viewSettings() {
  const s = S.settings; const f = (id, label, val, extra = '') => `<label>${label}<input id="s-${id}" value="${esc(val)}" ${extra}></label>`;
  return `<form id="sform" class="grid3" style="align-items:start" novalidate>
    <div class="card"><h2>Store &amp; announcement</h2><div class="list">
      ${f('storeName', 'Store name', s.storeName, 'maxlength="60"')}
      ${f('announcement', 'Top announcement bar <span class="hint">leave empty to hide</span>', s.announcement, 'maxlength="200"')}
      ${f('footerNote', 'Footer note', s.footerNote)}
      ${f('newsletterTitle', 'Newsletter headline', s.newsletterTitle)}</div></div>
    <div class="card"><h2>Homepage hero</h2><div class="list">
      <div class="hero-prev" id="heroPrev" style="background-image:url('${img(s.heroImage)}')"></div>
      <div><button type="button" class="btn ghost small" id="heroUp">Change hero image</button><input type="file" id="heroFile" accept="image/*" hidden></div>
      ${f('heroEyebrow', 'Small heading', s.heroEyebrow)}
      ${f('heroTitle', 'Main title <span class="hint">wrap a word in *stars* to highlight it</span>', s.heroTitle)}
      <label>Subtitle<textarea id="s-heroSubtitle" style="min-height:70px">${esc(s.heroSubtitle)}</textarea></label></div></div>
    <div class="card"><h2>Shipping &amp; stock</h2><div class="list"><div class="f2">
      ${f('freeShipMin', 'Free shipping over (RM)', s.freeShipMin, 'type="number" min="0"')}${f('lowStockThreshold', 'Low-stock alert at (units)', s.lowStockThreshold, 'type="number" min="0"')}
      ${f('shipWest', 'Shipping — West Malaysia (RM)', s.shipWest, 'type="number" min="0"')}${f('shipEast', 'Shipping — Sabah/Sarawak/Labuan (RM)', s.shipEast, 'type="number" min="0"')}</div></div></div>
    <div class="card"><h2>Contact details <small>shown in footer</small></h2><div class="list">
      ${f('contactEmail', 'Email', s.contactEmail, 'type="email"')}${f('contactPhone', 'Phone', s.contactPhone)}${f('whatsapp', 'WhatsApp number', s.whatsapp)}</div></div>
    <div class="card"><h2>Categories <small>storefront tabs</small></h2><div class="chips" id="catChips"></div>
      <div class="f2"><input id="newCat" placeholder="New category name" maxlength="40"><button type="button" class="btn ghost" id="addCat">Add category</button></div>
      <p class="hint" style="margin-top:8px">Renaming? Add the new name, move products to it, then remove the old one.</p></div>
    <div class="card"><h2>Admin login</h2><div class="list">
      ${f('adminUser', 'Username', S.user.username)}
      <label>Current password<input id="s-curPw" type="password" autocomplete="current-password"></label>
      <label>New password <span class="hint">at least 8 characters</span><input id="s-newPw" type="password" autocomplete="new-password"></label>
      <button type="button" class="btn ghost" id="pwBtn">Update login</button></div></div>
    <div style="grid-column:1/-1;display:flex;justify-content:flex-end"><button class="btn primary" type="submit" id="ssave">Save website settings</button></div>
  </form>`;
}
function bindSettings() {
  let cats = [...S.settings.categories]; let heroImage = S.settings.heroImage;
  const draw = () => { $('#catChips').innerHTML = cats.map((c, i) => `<span class="chip">${esc(c)}<button type="button" data-rmcat="${i}" aria-label="Remove ${esc(c)}">✕</button></span>`).join(''); };
  draw();
  $('#catChips').onclick = (e) => { const b = e.target.closest('[data-rmcat]'); if (b && cats.length > 1) { cats.splice(+b.dataset.rmcat, 1); draw(); } };
  const addCat = () => { const v = $('#newCat').value.trim(); if (v && !cats.includes(v)) { cats.push(v); draw(); } $('#newCat').value = ''; };
  $('#addCat').onclick = addCat; $('#newCat').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); addCat(); } };
  $('#heroUp').onclick = () => $('#heroFile').click();
  $('#heroFile').onchange = async (e) => {
    if (!e.target.files[0]) return; toast('Uploading…');
    try { heroImage = await uploadImage(e.target.files[0], 2200); $('#heroPrev').style.backgroundImage = `url('${img(heroImage)}')`; toast('Image ready — remember to save', 'ok'); } catch (err) { toast(err.message, 'err'); }
  };
  $('#sform').onsubmit = async (e) => {
    e.preventDefault(); const b = $('#ssave'); b.disabled = true;
    const g = (id) => $('#s-' + id).value;
    try {
      S.settings = await api('/settings', { method: 'PUT', body: {
        storeName: g('storeName'), announcement: g('announcement'), footerNote: g('footerNote'), newsletterTitle: g('newsletterTitle'),
        heroEyebrow: g('heroEyebrow'), heroTitle: g('heroTitle'), heroSubtitle: g('heroSubtitle'), heroImage,
        freeShipMin: g('freeShipMin'), shipWest: g('shipWest'), shipEast: g('shipEast'), lowStockThreshold: g('lowStockThreshold'),
        contactEmail: g('contactEmail'), contactPhone: g('contactPhone'), whatsapp: g('whatsapp'), categories: cats } });
      toast('Website settings saved — live on the storefront', 'ok');
    } catch (err) { toast(err.message, 'err'); }
    b.disabled = false;
  };
  $('#pwBtn').onclick = async () => {
    try {
      await api('/password', { method: 'POST', body: { current: $('#s-curPw').value, password: $('#s-newPw').value, username: $('#s-adminUser').value } });
      S.user.isDefault = false; S.user.username = $('#s-adminUser').value || S.user.username; showDefaultWarning();
      $('#s-curPw').value = ''; $('#s-newPw').value = ''; toast('Login updated', 'ok');
    } catch (err) { toast(err.message, 'err'); }
  };
}

/* ------------------------------------------------------- global listeners */
document.addEventListener('click', async (e) => {
  const t = e.target;
  const goEl = t.closest('[data-go]'); if (goEl) return go(goEl.dataset.go, goEl.dataset.filter);
  const ord = t.closest('[data-order]'); if (ord && !t.closest('[data-closemodal]')) return openOrder(ord.dataset.order);
  const edit = t.closest('[data-edit]'); if (edit) return openProductForm(edit.dataset.edit);
  const del = t.closest('[data-del]');
  if (del) {
    const p = S.products.find((x) => x.id === +del.dataset.del);
    if (confirm(`Delete “${p.name}”? This cannot be undone.\n(Tip: use the Visible switch to just hide it.)`)) {
      try { await api('/products/' + p.id, { method: 'DELETE' }); await reloadProducts(); refreshProducts(); toast('Product deleted', 'ok'); } catch (err) { toast(err.message, 'err'); }
    } return;
  }
  const bulk = t.closest('[data-bulk]');
  if (bulk) {
    const [action, value] = bulk.dataset.bulk.split(':'); const ids = [...S.sel];
    if (action === 'delete' && !confirm(`Delete ${ids.length} product(s)? This cannot be undone.`)) return;
    try { await api('/products/bulk', { method: 'POST', body: { ids, action, value: value === 'true' ? true : value === 'false' ? false : value } }); S.sel.clear(); await reloadProducts(); refreshProducts(); toast('Updated ' + ids.length + ' product(s)', 'ok'); } catch (err) { toast(err.message, 'err'); }
    return;
  }
  const ost = t.closest('[data-ostatus]'); if (ost) { S.of.status = ost.dataset.ostatus; return refreshOrders(); }
  const ct = t.closest('[data-ctab]'); if (ct) { S.cTab = ct.dataset.ctab; S.cq = ''; $('#view').innerHTML = viewCustomers(); return refreshCustomers(); }
  const cust = t.closest('[data-cust]'); if (cust) return openCustomer(cust.dataset.cust);
  const un = t.closest('[data-unsub]'); if (un) { try { await api('/subscribers/' + encodeURIComponent(un.dataset.unsub), { method: 'DELETE' }); S.subs = await api('/subscribers'); refreshCustomers(); } catch (err) { toast(err.message, 'err'); } return; }
  if (t.closest('[data-closepanel]') || t.id === 'overlay') return closePanel();
  const so = t.closest('[data-saveorder]'); if (so) return saveOrder(so.dataset.saveorder);
  const pr = t.closest('[data-print]'); if (pr) return printSlip(pr.dataset.print);
  const cp = t.closest('[data-copy]'); if (cp) { try { await navigator.clipboard.writeText(cp.dataset.copy); toast('Copied to clipboard', 'ok'); } catch { toast('Copy failed', 'err'); } return; }
  if (t.id === 'csvBtn') return exportCsv();
  if (t.id === 'copyEmails') {
    const list = S.cTab === 'customers' ? S.customers.map((c) => c.email) : S.subs.map((s) => s.email);
    try { await navigator.clipboard.writeText(list.join(', ')); toast(`Copied ${list.length} email(s)`, 'ok'); } catch { toast('Copy failed', 'err'); }
  }
});

document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'pq') { S.pf.q = t.value; refreshProducts(); }
  if (t.id === 'oq') { S.of.q = t.value; refreshOrders(); }
  if (t.id === 'cq') { S.cq = t.value; refreshCustomers(); }
});
document.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.id === 'pcat') { S.pf.cat = t.value; refreshProducts(); }
  if (t.id === 'pstatus') { S.pf.status = t.value; refreshProducts(); }
  if (t.id === 'selAll') { filteredProducts().forEach((p) => (t.checked ? S.sel.add(p.id) : S.sel.delete(p.id))); refreshProducts(); }
  if (t.classList.contains('sel')) { t.checked ? S.sel.add(+t.dataset.id) : S.sel.delete(+t.dataset.id); refreshProducts(); }
  const patch = async (id, body, msg) => {
    try { await api('/products/' + id, { method: 'PATCH', body }); await reloadProducts(); refreshProducts(); toast(msg, 'ok'); } catch (err) { toast(err.message, 'err'); refreshProducts(); }
  };
  if (t.classList.contains('avail-sel')) patch(+t.dataset.id, { status: t.value }, 'Availability set to ' + AVAIL_LABEL[t.value]);
  if (t.classList.contains('vis')) patch(+t.dataset.id, { visible: t.checked }, t.checked ? 'Now visible on the storefront' : 'Hidden from the storefront');
  if (t.classList.contains('stock-in')) patch(+t.dataset.id, { stock: t.value }, 'Stock updated');
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closePanel(); closeModal(); } });

/* -------------------------------------------------------------------- boot */
(async () => {
  if (!S.token) return showLogin();
  try { const me = await api('/me'); await startApp(me); } catch (e) { if (e.message !== 'auth') showLogin('Could not reach the server.'); }
})();
