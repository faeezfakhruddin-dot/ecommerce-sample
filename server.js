'use strict';
/**
 * Arqsyah Clothing — storefront + admin backend
 * Zero dependencies (Node 18+). Data is stored in data/db.json.
 *
 *   node server.js            -> http://localhost:8080  (admin at /admin/)
 *   ADMIN_PASSWORD=secret node server.js   (sets the initial admin password)
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const PUB = path.join(ROOT, 'public');
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const PORT = +process.env.PORT || 8080;
const MAX_BODY = 12 * 1024 * 1024;

const STATES = ['Johor', 'Kedah', 'Kelantan', 'Melaka', 'Negeri Sembilan', 'Pahang', 'Perak', 'Perlis', 'Pulau Pinang', 'Sabah', 'Sarawak', 'Selangor', 'Terengganu', 'W.P. Kuala Lumpur', 'W.P. Labuan', 'W.P. Putrajaya'];
const EAST = ['Sabah', 'Sarawak', 'W.P. Labuan'];
const ORDER_STATUS = ['new', 'processing', 'shipped', 'delivered', 'cancelled'];
const PAY_STATUS = ['paid', 'pending', 'refunded'];
const AVAIL = ['in_stock', 'out_of_stock', 'pre_order'];
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};

/* ------------------------------------------------------------------ DB */
const C = (name, hex, img) => ({ name, hex, img, soldOut: false });
function seedProducts() {
  const mk = (id, name, cat, price, rating, tag, img, sizes, desc, colors, extra = {}) => ({
    id, name, cat, price, salePrice: 0, rating, tag, desc, sizes, colors: colors.map((c, i) => (i === 0 ? { ...c, img } : c)),
    status: 'in_stock', stock: 20, preorderDate: '', preorderLimit: 0, preorderCount: 0, visible: true,
    createdAt: new Date().toISOString(), ...extra,
  });
  return [
    mk(1, 'Linen Midi Dress', 'Women', 289, 4.8, 'Bestseller', 'images/women_linen_dress.jpg', ['XS', 'S', 'M', 'L'], 'A breezy cream midi dress cut from washed European linen.', [C('Cream', '#eadfca'), C('Dusty Rose', '#d9a5a0', 'images/p01_c2.jpg'), C('Sage', '#9caf88', 'images/p01_c3.jpg')]),
    mk(2, 'Sage Silk Blouse Set', 'Women', 369, 4.7, 'New', 'images/women_silk_blouse.jpg', ['XS', 'S', 'M', 'L'], 'Oversized silk blouse paired with tailored cream trousers.', [C('Sage Green', '#a9b79a'), C('Blush', '#efc4c4', 'images/p02_c2.jpg'), C('Navy', '#26324d', 'images/p02_c3.jpg')]),
    mk(3, 'Terracotta Rib Knit', 'Women', 239, 4.9, '', 'images/women_knit_sweater.jpg', ['XS', 'S', 'M', 'L', 'XL'], 'Soft ribbed merino-blend sweater in a warm earthy hue.', [C('Terracotta', '#b5623f'), C('Ivory', '#f1ead9', 'images/p03_c2.jpg'), C('Forest Green', '#2f4a35', 'images/p03_c3.jpg')]),
    mk(4, 'Classic Oxford Shirt', 'Men', 199, 4.6, '', 'images/men_oxford_shirt.jpg', ['S', 'M', 'L', 'XL'], 'Crisp white oxford in breathable organic cotton.', [C('White', '#f8f8f6'), C('Sky Blue', '#a9c8e6', 'images/p04_c2.jpg'), C('Soft Pink', '#f0c9d0', 'images/p04_c3.jpg')]),
    mk(5, 'Heavyweight Hoodie', 'Men', 259, 4.8, 'Bestseller', 'images/men_hoodie.jpg', ['S', 'M', 'L', 'XL'], '460gsm brushed-back fleece with a relaxed, structured fit.', [C('Charcoal', '#45454a'), C('Forest Green', '#2f4a35', 'images/p05_c2.jpg'), C('Oatmeal', '#d8c8ac', 'images/p05_c3.jpg')]),
    mk(6, 'Olive Camp Shirt', 'Men', 179, 4.5, 'New', 'images/men_camp_shirt.jpg', ['S', 'M', 'L', 'XL'], 'Camp-collar linen shirt made for long, warm days.', [C('Olive', '#6b7240'), C('Navy', '#26324d', 'images/p06_c2.jpg'), C('Terracotta', '#b5623f', 'images/p06_c3.jpg')]),
    mk(7, 'Sunny Rain Set', 'Kids', 159, 4.9, 'Kids Pick', 'images/kids_raincoat.jpg', ['2-3Y', '4-5Y', '6-7Y', '8-9Y'], 'Waterproof mustard raincoat with soft-wash denim overalls.', [C('Mustard', '#d6a22a'), C('Sky Blue', '#8fbfe0', 'images/p07_c2.jpg')]),
    mk(8, 'Blossom Tee & Skirt', 'Kids', 129, 4.7, '', 'images/kids_set.jpg', ['2-3Y', '4-5Y', '6-7Y', '8-9Y'], 'Pastel cotton tee and floral skirt, ultra-soft and twirl-ready.', [C('Blush Pink', '#f2c7cf')]),
    mk(9, 'Camel Wool Overcoat', 'Outerwear', 749, 4.9, 'Signature', 'images/outer_camel_coat.jpg', ['S', 'M', 'L', 'XL'], 'Timeless long overcoat in a double-faced wool blend.', [C('Camel', '#b98b5a')], { stock: 8 }),
    mk(10, 'Leather Biker Jacket', 'Outerwear', 899, 4.8, 'Limited', 'images/outer_leather_jacket.jpg', ['S', 'M', 'L', 'XL'], 'Supple full-grain leather with brushed hardware.', [C('Black', '#1d1d1d')], { status: 'pre_order', preorderDate: '2027-01-15', preorderLimit: 30, stock: 0 }),
    mk(11, 'Tan Leather Tote', 'Accessories', 419, 4.7, 'New', 'images/acc_tote_bag.jpg', ['One size'], 'Roomy vegetable-tanned tote that ages beautifully.', [C('Tan', '#b9814e')], { stock: 12 }),
    mk(12, 'Cashmere Plaid Scarf', 'Accessories', 219, 4.6, '', 'images/acc_scarf.jpg', ['One size'], 'Oatmeal and rust plaid in a featherweight cashmere blend.', [C('Oatmeal Plaid', '#cdb89a')], { stock: 3 }),
  ];
}
function defaultSettings() {
  return {
    storeName: 'Arqsyah Clothing',
    announcement: '✦ Sample store for marketing demonstration — no real orders or payments ✦',
    heroEyebrow: 'Autumn / Winter Collection',
    heroTitle: 'Dress in *earth* & light.',
    heroSubtitle: 'Considered pieces in natural fabrics — for women, men and kids. Explore every category from one place.',
    heroImage: 'images/hero_banner.jpg',
    newsletterTitle: 'Get 10% off your first order',
    footerNote: 'Sample store created for marketing purposes.',
    contactEmail: '', contactPhone: '', whatsapp: '',
    freeShipMin: 300, shipWest: 8, shipEast: 15, lowStockThreshold: 5,
    categories: ['Women', 'Men', 'Kids', 'Outerwear', 'Accessories'],
  };
}
function hashPw(pw, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(pw, salt, 64).toString('hex') };
}
function checkPw(pw, rec) {
  const a = Buffer.from(crypto.scryptSync(pw, rec.salt, 64).toString('hex'));
  const b = Buffer.from(rec.hash);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function seedDb() {
  const initial = process.env.ADMIN_PASSWORD || 'admin123';
  return {
    meta: { nextProductId: 13, orderSeq: 1001 },
    admin: { username: 'admin', ...hashPw(initial), isDefault: !process.env.ADMIN_PASSWORD },
    settings: defaultSettings(),
    products: seedProducts(),
    orders: [],
    subscribers: [],
  };
}
let db;
function loadDb() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) { db = seedDb(); saveDb(); return; }
  db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  db.settings = { ...defaultSettings(), ...db.settings };
}
function saveDb() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

/* -------------------------------------------------------------- helpers */
const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^(\+?60|0)1\d{8,9}$/;
const IMG_PATH = /^images\/[\w\-./]+$/;

function effStatus(p) {
  if (p.status === 'pre_order') {
    if (p.preorderLimit > 0 && (p.preorderCount || 0) >= p.preorderLimit) return 'out_of_stock';
    return 'pre_order';
  }
  if (p.status === 'out_of_stock' || (p.stock || 0) <= 0) return 'out_of_stock';
  return 'in_stock';
}
const unitPrice = (p) => (p.salePrice > 0 && p.salePrice < p.price ? p.salePrice : p.price);

function publicProduct(p) {
  const status = effStatus(p);
  const out = {
    id: p.id, name: p.name, cat: p.cat, price: unitPrice(p), rating: p.rating, tag: p.tag, desc: p.desc, sizes: p.sizes,
    colors: p.colors.map((c) => ({ name: c.name, hex: c.hex, img: c.img, soldOut: !!c.soldOut })), status,
  };
  if (unitPrice(p) < p.price) out.was = p.price;
  if (status === 'in_stock' && p.stock <= db.settings.lowStockThreshold) out.stock = p.stock;
  if (status === 'pre_order') {
    out.preorderDate = p.preorderDate || '';
    if (p.preorderLimit > 0) out.preorderLeft = Math.max(0, p.preorderLimit - (p.preorderCount || 0));
  }
  return out;
}
function publicSettings() {
  const s = db.settings;
  return {
    storeName: s.storeName, announcement: s.announcement, heroEyebrow: s.heroEyebrow, heroTitle: s.heroTitle,
    heroSubtitle: s.heroSubtitle, heroImage: s.heroImage, newsletterTitle: s.newsletterTitle, footerNote: s.footerNote,
    contactEmail: s.contactEmail, contactPhone: s.contactPhone, whatsapp: s.whatsapp,
    freeShipMin: s.freeShipMin, shipWest: s.shipWest, shipEast: s.shipEast, categories: s.categories,
  };
}
function shippingFee(sub, state) {
  const s = db.settings;
  if (!sub || sub >= s.freeShipMin) return 0;
  return EAST.includes(state) ? s.shipEast : s.shipWest;
}

function cleanColors(arr, fallbackImg) {
  const list = (Array.isArray(arr) ? arr : []).slice(0, 12).map((c) => ({
    name: str(c && c.name, 40) || 'Default',
    hex: /^#[0-9a-f]{6}$/i.test(c && c.hex) ? c.hex : '#cccccc',
    img: IMG_PATH.test(c && c.img) ? c.img : fallbackImg || 'images/placeholder.svg',
    soldOut: !!(c && c.soldOut),
  }));
  return list.length ? list : [{ name: 'Default', hex: '#cccccc', img: fallbackImg || 'images/placeholder.svg', soldOut: false }];
}
function cleanProduct(b, old) {
  const err = [];
  const name = str(b.name, 100); if (!name) err.push('Name is required');
  const cat = str(b.cat, 40); if (!cat) err.push('Category is required');
  const price = num(b.price, NaN); if (!(price > 0)) err.push('Price must be greater than 0');
  const salePrice = num(b.salePrice, 0); if (salePrice < 0 || (salePrice && salePrice >= price)) err.push('Sale price must be lower than the price');
  const status = AVAIL.includes(b.status) ? b.status : 'in_stock';
  const stock = Math.max(0, Math.floor(num(b.stock, 0)));
  const sizes = (Array.isArray(b.sizes) ? b.sizes : String(b.sizes || '').split(',')).map((s) => str(s, 12)).filter(Boolean).slice(0, 12);
  const colors = cleanColors(b.colors);
  if (err.length) return { err };
  return {
    p: {
      ...(old || {}), name, cat, price, salePrice, status, stock,
      preorderDate: /^\d{4}-\d{2}-\d{2}$/.test(b.preorderDate) ? b.preorderDate : '',
      preorderLimit: Math.max(0, Math.floor(num(b.preorderLimit, 0))),
      preorderCount: old ? old.preorderCount || 0 : 0,
      tag: str(b.tag, 24), rating: Math.min(5, Math.max(0, num(b.rating, 4.5))), desc: str(b.desc, 600),
      sizes: sizes.length ? sizes : ['One size'], colors, img: colors[0].img, visible: b.visible !== false,
    },
  };
}

/* --------------------------------------------------------------- orders */
function createOrder(b) {
  const err = [];
  const cu = b.customer || {}, sh = b.shipping || {}, pay = b.payment || {};
  const customer = { name: str(cu.name, 80), email: str(cu.email, 120).toLowerCase(), phone: str(cu.phone, 20) };
  if (customer.name.length < 2) err.push('Please enter your full name');
  if (!EMAIL.test(customer.email)) err.push('Please enter a valid email address');
  if (!PHONE.test(customer.phone.replace(/[\s-]/g, ''))) err.push('Please enter a valid Malaysian mobile number');
  const shipping = { addr1: str(sh.addr1, 120), addr2: str(sh.addr2, 120), postcode: str(sh.postcode, 5), city: str(sh.city, 60), state: str(sh.state, 40), note: str(sh.note, 200) };
  if (shipping.addr1.length < 5) err.push('Please enter your street address');
  if (!/^\d{5}$/.test(shipping.postcode)) err.push('Postcode must be 5 digits');
  if (!shipping.city) err.push('Please enter your city');
  if (!STATES.includes(shipping.state)) err.push('Please select a valid state');
  if (!['fpx', 'duitnow', 'ewallet'].includes(pay.method)) err.push('Please choose a payment method');
  const raw = Array.isArray(b.items) ? b.items.slice(0, 50) : [];
  if (!raw.length) err.push('Your bag is empty');

  // merge duplicate lines & validate stock
  const lines = []; const need = new Map(); // product id -> qty requested
  for (const it of raw) {
    const p = db.products.find((x) => x.id === +it.id && x.visible);
    if (!p) { err.push('An item in your bag is no longer available'); continue; }
    const qty = Math.floor(num(it.qty, 0));
    if (qty < 1 || qty > 20) { err.push(`Invalid quantity for ${p.name}`); continue; }
    const size = p.sizes.includes(it.size) ? it.size : null;
    const col = p.colors.find((c) => c.name === it.color) || (it.color ? null : p.colors[0]);
    if (!size) { err.push(`Please choose a valid size for ${p.name}`); continue; }
    if (!col) { err.push(`Invalid colour for ${p.name}`); continue; }
    if (col.soldOut) { err.push(`${p.name} (${col.name}) is sold out`); continue; }
    const st = effStatus(p);
    if (st === 'out_of_stock') { err.push(`${p.name} is out of stock`); continue; }
    need.set(p.id, (need.get(p.id) || 0) + qty);
    const ex = lines.find((l) => l.productId === p.id && l.size === size && l.color === col.name);
    if (ex) ex.qty += qty;
    else lines.push({ productId: p.id, name: p.name, color: col.name, size, qty, price: unitPrice(p), image: col.img, preorder: st === 'pre_order', preorderDate: st === 'pre_order' ? p.preorderDate : '' });
  }
  for (const [id, qty] of need) {
    const p = db.products.find((x) => x.id === id); const st = effStatus(p);
    if (st === 'in_stock' && qty > p.stock) err.push(`Only ${p.stock} left of ${p.name}`);
    if (st === 'pre_order' && p.preorderLimit > 0 && qty > p.preorderLimit - (p.preorderCount || 0)) err.push(`Only ${p.preorderLimit - (p.preorderCount || 0)} pre-order slots left for ${p.name}`);
  }
  if (err.length) return { err: [...new Set(err)] };

  for (const [id, qty] of need) {
    const p = db.products.find((x) => x.id === id);
    if (effStatus(p) === 'pre_order') p.preorderCount = (p.preorderCount || 0) + qty; else p.stock -= qty;
  }
  const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
  const fee = shippingFee(subtotal, shipping.state);
  const now = new Date().toISOString();
  const order = {
    id: 'AQ-' + String(db.meta.orderSeq++).padStart(5, '0'), createdAt: now, customer, shipping, items: lines,
    subtotal, shippingFee: fee, total: subtotal + fee, hasPreorder: lines.some((l) => l.preorder),
    payment: { method: pay.method, detail: str(pay.detail, 80), status: 'paid' },
    status: 'new', tracking: '', courier: '', notes: [], history: [{ at: now, text: 'Order placed' }], restocked: false,
  };
  db.orders.unshift(order);
  saveDb();
  return { order };
}
function restockOrder(o) {
  if (o.restocked) return;
  for (const l of o.items) {
    const p = db.products.find((x) => x.id === l.productId);
    if (!p) continue;
    if (l.preorder) p.preorderCount = Math.max(0, (p.preorderCount || 0) - l.qty); else p.stock += l.qty;
  }
  o.restocked = true;
}

/* ---------------------------------------------------------------- stats */
function stats() {
  const live = db.orders.filter((o) => o.status !== 'cancelled');
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i);
    const key = d.toLocaleDateString('en-CA');
    const day = live.filter((o) => new Date(o.createdAt).toLocaleDateString('en-CA') === key);
    days.push({ date: key, orders: day.length, revenue: day.reduce((s, o) => s + o.total, 0) });
  }
  const top = {};
  live.forEach((o) => o.items.forEach((l) => { top[l.name] = (top[l.name] || 0) + l.qty; }));
  const th = db.settings.lowStockThreshold;
  const prods = db.products.map((p) => ({ ...p, eff: effStatus(p) }));
  return {
    revenue: live.reduce((s, o) => s + o.total, 0), orders: db.orders.length,
    newOrders: db.orders.filter((o) => o.status === 'new').length,
    customers: new Set(db.orders.map((o) => o.customer.email)).size,
    subscribers: db.subscribers.length, products: db.products.length,
    outOfStock: prods.filter((p) => p.eff === 'out_of_stock').length, preOrder: prods.filter((p) => p.eff === 'pre_order').length,
    lowStock: prods.filter((p) => p.eff === 'in_stock' && p.stock <= th).map((p) => ({ id: p.id, name: p.name, stock: p.stock, img: p.img })),
    days, topProducts: Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, qty]) => ({ name, qty })),
    recent: db.orders.slice(0, 6), latestOrder: db.orders[0] ? db.orders[0].createdAt : null,
  };
}
function customers() {
  const map = new Map();
  [...db.orders].reverse().forEach((o) => {
    const k = o.customer.email;
    const c = map.get(k) || { email: k, name: o.customer.name, phone: o.customer.phone, orders: 0, spent: 0, firstOrder: o.createdAt, lastOrder: o.createdAt, address: null };
    c.name = o.customer.name; c.phone = o.customer.phone; c.address = o.shipping; c.lastOrder = o.createdAt;
    c.orders++; if (o.status !== 'cancelled') c.spent += o.total;
    map.set(k, c);
  });
  return [...map.values()].sort((a, b) => (a.lastOrder < b.lastOrder ? 1 : -1));
}
function ordersCsv() {
  const q = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
  const head = ['Order', 'Date', 'Status', 'Payment status', 'Payment', 'Customer', 'Email', 'Phone', 'Address', 'City', 'Postcode', 'State', 'Items', 'Subtotal (RM)', 'Shipping (RM)', 'Total (RM)', 'Courier', 'Tracking'];
  const rows = db.orders.map((o) => [o.id, o.createdAt, o.status, o.payment.status, `${o.payment.method} ${o.payment.detail}`, o.customer.name, o.customer.email, o.customer.phone,
    [o.shipping.addr1, o.shipping.addr2].filter(Boolean).join(', '), o.shipping.city, o.shipping.postcode, o.shipping.state,
    o.items.map((l) => `${l.qty}x ${l.name} (${l.color}/${l.size})${l.preorder ? ' [PRE-ORDER]' : ''}`).join('; '), o.subtotal, o.shippingFee, o.total, o.courier, o.tracking]);
  return '\uFEFF' + [head, ...rows].map((r) => r.map(q).join(',')).join('\r\n');
}

/* ----------------------------------------------------------------- auth */
const sessions = new Map();
const attempts = new Map();
function tokenOf(req) { const h = req.headers.authorization || ''; return h.startsWith('Bearer ') ? h.slice(7) : ''; }
function authed(req) {
  const t = tokenOf(req); const s = sessions.get(t);
  if (!s) return false;
  if (s.exp < Date.now()) { sessions.delete(t); return false; }
  s.exp = Date.now() + 8 * 3600e3; return true;
}

/* --------------------------------------------------------------- server */
function send(res, code, body, headers = {}) {
  const isObj = typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(code, { 'Content-Type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(isObj ? JSON.stringify(body) : body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > MAX_BODY) { reject(Object.assign(new Error('Payload too large'), { code: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(Object.assign(new Error('Invalid JSON'), { code: 400 })); } });
    req.on('error', reject);
  });
}

const routes = [];
const route = (method, pattern, admin, fn) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), admin, fn });

// ---- public
route('GET', '/api/store', false, () => ({ settings: publicSettings(), products: db.products.filter((p) => p.visible).map(publicProduct) }));
route('POST', '/api/orders', false, ({ body }) => {
  const r = createOrder(body);
  if (r.err) return [422, { error: r.err[0], errors: r.err }];
  const o = r.order;
  return { ok: true, order: { id: o.id, total: o.total, subtotal: o.subtotal, shippingFee: o.shippingFee, hasPreorder: o.hasPreorder, items: o.items, payment: o.payment } };
});
route('POST', '/api/subscribe', false, ({ body }) => {
  const email = str(body.email, 120).toLowerCase();
  if (!EMAIL.test(email)) return [422, { error: 'Please enter a valid email' }];
  if (!db.subscribers.find((s) => s.email === email)) { db.subscribers.unshift({ email, at: new Date().toISOString() }); saveDb(); }
  return { ok: true };
});

// ---- admin auth
route('POST', '/api/admin/login', false, ({ body, req }) => {
  const ip = req.socket.remoteAddress; const a = attempts.get(ip) || { n: 0, t: Date.now() };
  if (Date.now() - a.t > 10 * 60e3) { a.n = 0; a.t = Date.now(); }
  if (a.n >= 8) return [429, { error: 'Too many attempts. Try again in a few minutes.' }];
  if (str(body.username, 60) !== db.admin.username || !checkPw(String(body.password || ''), db.admin)) { a.n++; attempts.set(ip, a); return [401, { error: 'Wrong username or password' }]; }
  attempts.delete(ip);
  const token = crypto.randomBytes(32).toString('hex'); sessions.set(token, { exp: Date.now() + 8 * 3600e3 });
  return { token, username: db.admin.username, isDefault: !!db.admin.isDefault };
});
route('POST', '/api/admin/logout', true, ({ req }) => { sessions.delete(tokenOf(req)); return { ok: true }; });
route('GET', '/api/admin/me', true, () => ({ username: db.admin.username, isDefault: !!db.admin.isDefault }));
route('POST', '/api/admin/password', true, ({ body }) => {
  if (!checkPw(String(body.current || ''), db.admin)) return [401, { error: 'Current password is incorrect' }];
  const np = String(body.password || ''); if (np.length < 8) return [422, { error: 'New password must be at least 8 characters' }];
  db.admin = { username: str(body.username, 60) || db.admin.username, ...hashPw(np), isDefault: false }; saveDb(); return { ok: true };
});

// ---- admin data
route('GET', '/api/admin/stats', true, () => stats());
route('GET', '/api/admin/products', true, () => db.products.map((p) => ({ ...p, eff: effStatus(p) })));
route('POST', '/api/admin/products', true, ({ body }) => {
  const r = cleanProduct(body); if (r.err) return [422, { error: r.err[0], errors: r.err }];
  const p = { ...r.p, id: db.meta.nextProductId++, createdAt: new Date().toISOString() }; db.products.push(p); saveDb(); return { ...p, eff: effStatus(p) };
});
route('POST', '/api/admin/products/bulk', true, ({ body }) => {
  const ids = (Array.isArray(body.ids) ? body.ids : []).map(Number);
  const list = db.products.filter((p) => ids.includes(p.id));
  if (body.action === 'status' && AVAIL.includes(body.value)) list.forEach((p) => { p.status = body.value; });
  else if (body.action === 'visible') list.forEach((p) => { p.visible = !!body.value; });
  else if (body.action === 'delete') db.products = db.products.filter((p) => !ids.includes(p.id));
  else return [422, { error: 'Unknown action' }];
  saveDb(); return { ok: true, count: list.length };
});
route('PUT', '/api/admin/products/:id', true, ({ params, body }) => {
  const i = db.products.findIndex((p) => p.id === +params.id); if (i < 0) return [404, { error: 'Product not found' }];
  const r = cleanProduct(body, db.products[i]); if (r.err) return [422, { error: r.err[0], errors: r.err }];
  db.products[i] = { ...r.p, id: db.products[i].id }; saveDb(); return { ...db.products[i], eff: effStatus(db.products[i]) };
});
route('PATCH', '/api/admin/products/:id', true, ({ params, body }) => { // quick toggles from the table
  const p = db.products.find((x) => x.id === +params.id); if (!p) return [404, { error: 'Product not found' }];
  if (AVAIL.includes(body.status)) p.status = body.status;
  if (typeof body.visible === 'boolean') p.visible = body.visible;
  if (body.stock !== undefined) p.stock = Math.max(0, Math.floor(num(body.stock, p.stock)));
  saveDb(); return { ...p, eff: effStatus(p) };
});
route('DELETE', '/api/admin/products/:id', true, ({ params }) => {
  const n = db.products.length; db.products = db.products.filter((p) => p.id !== +params.id);
  if (db.products.length === n) return [404, { error: 'Product not found' }]; saveDb(); return { ok: true };
});

route('GET', '/api/admin/orders', true, () => db.orders);
route('GET', '/api/admin/orders.csv', true, () => ({ __csv: ordersCsv() }));
route('PUT', '/api/admin/orders/:id', true, ({ params, body }) => {
  const o = db.orders.find((x) => x.id === params.id); if (!o) return [404, { error: 'Order not found' }];
  const now = new Date().toISOString(); const log = (t) => o.history.push({ at: now, text: t });
  if (body.status && ORDER_STATUS.includes(body.status) && body.status !== o.status) {
    if (o.status === 'cancelled') return [422, { error: 'A cancelled order cannot be re-opened' }];
    if (body.status === 'cancelled') { restockOrder(o); log('Order cancelled — items returned to stock'); } else log(`Status changed to ${body.status}`);
    o.status = body.status;
  }
  if (body.paymentStatus && PAY_STATUS.includes(body.paymentStatus) && body.paymentStatus !== o.payment.status) { o.payment.status = body.paymentStatus; log(`Payment marked ${body.paymentStatus}`); }
  if (body.tracking !== undefined || body.courier !== undefined) {
    const t = str(body.tracking, 60), c = str(body.courier, 40);
    if (t !== o.tracking || c !== o.courier) { o.tracking = t; o.courier = c; log(`Tracking updated${c ? ' (' + c + ')' : ''}${t ? ': ' + t : ''}`); }
  }
  if (str(body.note, 500)) o.notes.push({ at: now, text: str(body.note, 500) });
  saveDb(); return o;
});
route('GET', '/api/admin/customers', true, () => customers());
route('GET', '/api/admin/subscribers', true, () => db.subscribers);
route('DELETE', '/api/admin/subscribers/:email', true, ({ params }) => { db.subscribers = db.subscribers.filter((s) => s.email !== decodeURIComponent(params.email)); saveDb(); return { ok: true }; });
route('GET', '/api/admin/settings', true, () => db.settings);
route('PUT', '/api/admin/settings', true, ({ body }) => {
  const d = defaultSettings(); const s = {};
  for (const k of ['storeName', 'announcement', 'heroEyebrow', 'heroTitle', 'heroSubtitle', 'newsletterTitle', 'footerNote', 'contactEmail', 'contactPhone', 'whatsapp']) s[k] = str(body[k], 300) || (k === 'storeName' ? d.storeName : '');
  s.heroSubtitle = str(body.heroSubtitle, 500);
  s.heroImage = IMG_PATH.test(body.heroImage) ? body.heroImage : db.settings.heroImage;
  for (const k of ['freeShipMin', 'shipWest', 'shipEast', 'lowStockThreshold']) s[k] = Math.max(0, num(body[k], d[k]));
  const cats = (Array.isArray(body.categories) ? body.categories : []).map((c) => str(c, 40)).filter(Boolean);
  s.categories = [...new Set(cats)].slice(0, 12); if (!s.categories.length) s.categories = d.categories;
  db.settings = s; saveDb(); return db.settings;
});
route('POST', '/api/admin/upload', true, ({ body }) => {
  const m = /^data:(image\/(jpeg|png|webp));base64,(.+)$/.exec(String(body.data || ''));
  if (!m) return [422, { error: 'Please upload a JPG, PNG or WebP image' }];
  const buf = Buffer.from(m[3], 'base64'); if (buf.length > 8 * 1024 * 1024) return [413, { error: 'Image must be under 8 MB' }];
  const ext = m[2] === 'jpeg' ? 'jpg' : m[2];
  const dir = path.join(PUB, 'images', 'uploads'); fs.mkdirSync(dir, { recursive: true });
  const name = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(dir, name), buf);
  return { path: `images/uploads/${name}` };
});

function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  if (p === '/admin') { res.writeHead(302, { Location: '/admin/' }); return res.end(); }
  if (p.endsWith('/')) p += 'index.html';
  const file = path.normalize(path.join(PUB, p));
  if (!file.startsWith(PUB + path.sep)) return send(res, 403, 'Forbidden');
  fs.stat(file, (e, st) => {
    if (e || !st.isFile()) return send(res, 404, 'Not found');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': /\/images\//.test(p) ? 'public, max-age=300' : 'no-cache' });
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) {
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const m = r.re.exec(url.pathname); if (!m) continue;
        if (r.admin && !authed(req)) return send(res, 401, { error: 'Please sign in again' });
        const body = ['POST', 'PUT', 'PATCH'].includes(req.method) ? await readBody(req) : {};
        const out = r.fn({ req, params: m.groups || {}, body, query: url.searchParams });
        if (Array.isArray(out) && out.length === 2 && typeof out[0] === 'number') return send(res, out[0], out[1]);
        if (out && out.__csv) return send(res, 200, out.__csv, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="orders.csv"' });
        return send(res, 200, out);
      }
      return send(res, 404, { error: 'Not found' });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
    serveStatic(req, res, url);
  } catch (e) {
    if (e.code === 413 || e.code === 400) return send(res, e.code, { error: e.message });
    console.error(e); send(res, 500, { error: 'Server error' });
  }
});

loadDb();
server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n  Arqsyah Clothing is running`);
  console.log(`  Storefront : http://localhost:${PORT}/`);
  console.log(`  Admin      : http://localhost:${PORT}/admin/`);
  if (db.admin.isDefault) console.log(`  Admin login: ${db.admin.username} / ${process.env.ADMIN_PASSWORD || 'admin123'}  (change it in Settings!)`);
  console.log('');
});
