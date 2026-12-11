const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (v, c = 'PEN') => (c === 'PEN' ? 'S/ ' : 'US$ ') + Math.round(Number(v) || 0).toLocaleString('es-PE');
// Las fechas del servidor llegan en UTC; si no traen zona horaria se les agrega "Z" para que el navegador
// las convierta a la hora local (sin esto "hace un momento", los reportes y el gráfico quedaban desfasados 5 h).
const aFecha = d => {
    if (d instanceof Date || typeof d === 'number') return new Date(d);
    let s = String(d ?? '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) s += 'T00:00:00';
    if (s && !/(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(s)) s += 'Z';
    return new Date(s);
};
const msFecha = d => { const t = aFecha(d).getTime(); return Number.isFinite(t) ? t : 0; };
const fecha = d => {
    if (!d) return '—';
    const f = aFecha(d);
    if (isNaN(f)) return 'Fecha inválida';
    return f.toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' });
};

const ESTADOS = { pendiente: 'Pendiente', en_proceso: 'En proceso', entregado: 'Entregado', cancelado: 'Cancelado' };
const HOME = { admin: '/admin/', trabajador: '/trabajador/', cliente: '/cliente/' };

const session = {
  get token() { try { return localStorage.getItem('ma_token'); } catch { return null; } },
  get user() { try { return JSON.parse(localStorage.getItem('ma_user')); } catch { return null; } },
  set(t, u) { try { localStorage.setItem('ma_token', t); localStorage.setItem('ma_user', JSON.stringify(u)); } catch { /* sin acceso a storage */ } },
  clear() { try { localStorage.removeItem('ma_token'); localStorage.removeItem('ma_user'); } catch { /* sin acceso a storage */ } },
};

// Modo automático: si el servidor FastAPI responde en /api/health se usa el backend real
// (uvicorn backend.main:app); si no (Firebase Hosting, archivo abierto a mano, etc.)
// todo se guarda en el navegador (localStorage).
let backendDisponible = null;
function detectarBackend() {
  backendDisponible ??= (async () => {
    if (location.protocol === 'file:') return false;
    // Si el servidor no contesta (error de red) se reintenta una vez antes de usar el almacenamiento local,
    // para no guardar sin querer en el navegador datos que deberían ir a la base del servidor.
    for (let intento = 0; intento < 2; intento++) {
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 2500);
      try {
        const r = await fetch('/api/health', { signal: ctl.signal, cache: 'no-store' });
        return r.ok && (await r.json().catch(() => null))?.ok === true;
      } catch { if (!intento) await new Promise(ok => setTimeout(ok, 700)); }
      finally { clearTimeout(t); }
    }
    return false;
  })();
  return backendDisponible;
}

async function api(path, opts = {}) {
  return (await detectarBackend()) ? apiRemota(path, opts) : apiLocal(path, opts);
}

async function apiRemota(path, { method = 'GET', body } = {}) {
  let r;
  try {
    r = await fetch('/api' + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(session.token && { Authorization: 'Bearer ' + session.token }) },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error('No se pudo conectar con el servidor. Tus cambios NO se guardaron; revisa que esté encendido e inténtalo de nuevo.');
  }
  if (r.status === 401 && !path.startsWith('/auth/login')) {
    session.clear(); location.href = '/login.html';
    throw new Error('Tu sesión expiró. Inicia sesión de nuevo');
  }
  const data = r.status === 204 ? null : await r.json().catch(() => null);
  if (!r.ok) {
    let msg = 'Ocurrió un error inesperado';
    if (data?.detail) {
      if (typeof data.detail === 'string') msg = data.detail;
      else if (Array.isArray(data.detail)) msg = data.detail[0]?.msg || 'Revisa los datos ingresados';
    }
    throw new Error(msg);
  }
  return data;
}

// ===================================================================
// BACKEND LOCAL (para Firebase Hosting): imita la API con localStorage
// ===================================================================
const DB_KEY = 'ma_db_v1';
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
const sha256 = async s => {
  if (globalThis.crypto?.subtle) {
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))]
      .map(b => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 5381;
  for (const ch of s) h = ((h << 5) + h + ch.charCodeAt(0)) >>> 0;
  return 'x' + h.toString(16);
};

// Versión del catálogo: al subirla, los navegadores con datos antiguos reciben el catálogo nuevo.
const CATALOGO_V = 8;

async function semilla() {
  const usr = async (id, nombre, email, pwd, rol) => ({ id, nombre, email, password_hash: await sha256(pwd), rol, activo: true });
  // Lista sugerida de precios público (PVP zona), en soles, precio contado. Las fotos están en /recursos/image/motos/
  // bono / tarjeta: Bajaj (lista Zona 4, noviembre 2026). Marcas sin foto propia usan proximamente.svg
  const moto = (id, marca, modelo, anio, tipo, cc, precio, moneda, stock, foto = 'proximamente.svg', bono = null, tarjeta = null, nota = '') =>
    ({ id, marca, modelo, anio, tipo, cc, precio, moneda, stock, activo: true, imagen: '/recursos/image/motos/' + foto,
       bono, precio_tarjeta: tarjeta, precio_nota: nota });
  return {
    catalogo_v: CATALOGO_V,
    seq: { usuarios: 3, motos: 57, pedidos: 0 },
    usuarios: [
      await usr(1, 'Administrador', 'admin@motoaltiplano.pe', 'Admin12345', 'admin'),
      await usr(2, 'Carlos Quispe', 'trabajador@motoaltiplano.pe', 'Trabajo12345', 'trabajador'),
      await usr(3, 'Lucía Mamani', 'cliente@motoaltiplano.pe', 'Cliente12345', 'cliente'),
    ],
    motos: [
      moto(1, 'Bajaj', 'CT 125', 2026, 'Utilitaria', 125, 6299, 'PEN', 5, 'ct-125.webp', 1050, 4900),
      moto(2, 'Bajaj', 'Boxer Cargo 150X UG Disc', 2026, 'Utilitaria', 150, 6002, 'PEN', 5, 'boxer-cargo-150x.webp', null, 5600),
      moto(3, 'Bajaj', 'Discover 125 ST', 2026, 'Urbana', 125, 7308, 'PEN', 5, 'discover-125-st.webp', 1100, 5800),
      moto(4, 'Bajaj', 'Pulsar LS/NS 125', 2026, 'Urbana', 125, 7916, 'PEN', 5, 'pulsar-ls-ns-125.webp', 1250, 6300),
      moto(5, 'Bajaj', 'Pulsar N125 Carburada', 2026, 'Naked', 125, 7436, 'PEN', 5, 'pulsar-n125-carburada.jpg', 200, 6900),
      moto(6, 'Bajaj', 'Pulsar N125FI', 2026, 'Naked', 125, 8174, 'PEN', 5, 'pulsar-n125fi.jpg', 400, 7400),
      moto(7, 'Bajaj', 'Pulsar 150 Neon', 2026, 'Urbana', 150, 8032, 'PEN', 5, 'pulsar-150-neon.webp', null, 7600),
      moto(8, 'Bajaj', 'Pulsar 150R', 2026, 'Urbana', 150, 8933, 'PEN', 5, 'pulsar-150r.jpg', 300, 8300),
      moto(9, 'Bajaj', 'Pulsar N160 FI', 2026, 'Naked', 160, 10815, 'PEN', 5, 'pulsar-n160-fi.webp', 500, 9900, 'S/ 9,750 solo en color rojo'),
      moto(10, 'Bajaj', 'Pulsar NS160 ABS UG2', 2026, 'Naked', 160, 12024, 'PEN', 5, 'proximamente.svg', 850, 10800),
      moto(11, 'Bajaj', 'Pulsar 180 Neon', 2026, 'Urbana', 180, 9806, 'PEN', 5, 'pulsar-180-neon.webp', 900, 8500),
      moto(12, 'Bajaj', 'Pulsar NS200 ABS UG2', 2026, 'Naked', 200, 14266, 'PEN', 5, 'pulsar-ns200-abs-ug2.webp', 900, 13000),
      moto(13, 'Bajaj', 'Pulsar RS200', 2026, 'Deportiva', 200, 17646, 'PEN', 5, 'pulsar-rs200.webp', null, 17200),
      moto(14, 'Bajaj', 'Pulsar N250 UG', 2026, 'Naked', 250, 15357, 'PEN', 5, 'pulsar-n250-ug.webp', null, 15000),
      moto(15, 'Bajaj', 'Pulsar NS400Z', 2026, 'Naked', 373, 19866, 'PEN', 5, 'pulsar-ns400z.jpg', null, 19500),
      moto(16, 'Bajaj', 'Dominar 250', 2026, 'Touring', 250, 16234, 'PEN', 5, 'dominar-250.jpg', 1200, 14600),
      moto(17, 'Bajaj', 'Dominar 400 2.0', 2026, 'Touring', 373, 19866, 'PEN', 5, 'dominar-400-2.webp', 1900, 17600),
      moto(18, 'Polux', 'FMJ250P', 2026, 'Carguero', 250, 7800, 'PEN', 5, 'fmj250p.webp'),
      moto(19, 'Polux', 'Tanke 350P', 2026, 'Carguero', 350, 11500, 'PEN', 5, 'tanke-350p.webp'),
      moto(20, 'Polux', 'Full 400P', 2026, 'Carguero', 400, 15200, 'PEN', 5, 'full-400p.webp'),
      moto(21, 'Polux', 'FMJ330P Carguero', 2026, 'Carguero', 330, 7900, 'PEN', 5, 'fmj330p.webp'),
      moto(22, 'Polux', 'FMS260P Carguero Selvático', 2026, 'Carguero', 260, 8000, 'PEN', 5, 'fms260p.webp'),
      moto(23, 'Polux', 'Jungla 350P', 2026, 'Carguero', 350, 11350, 'PEN', 5),
      moto(24, 'Polux', 'Raptor 400 Cuatricarga', 2026, 'Carguero', 400, 16200, 'PEN', 5, 'raptor-400.webp'),
      moto(25, 'Polux', 'Venom 250 Max 250Pi', 2026, 'Pistera', 250, 7200, 'PEN', 5, 'venom-250-max.webp'),
      moto(26, 'Polux', 'Venom Max 400P', 2026, 'Pistera', 400, 9300, 'PEN', 5, 'venom-max-400p.webp'),
      moto(27, 'Polux', 'Vemon 400 P', 2026, 'Pistera', 400, 9000, 'PEN', 5, 'vemon-400p.webp'),
      moto(28, 'Polux', 'Venom 250P', 2026, 'Pistera', 250, 7500, 'PEN', 5, 'venom-250p.webp'),
      moto(29, 'Polux', 'Kripton 250P Antigua', 2026, 'Pistera', 250, 5200, 'PEN', 5, 'kripton-250p.webp'),
      moto(30, 'Polux', 'Logan 200P', 2026, 'Pistera', 200, 5100, 'PEN', 5, 'logan-200p.webp'),
      moto(31, 'Polux', 'Ken 200P', 2026, 'Pistera', 200, 5100, 'PEN', 5, 'ken-200p.webp'),
      moto(32, 'Polux', 'Iron 250P 2024', 2026, 'Pistera', 250, 6700, 'PEN', 5),
      moto(33, 'Polux', 'Spirit 200P', 2026, 'Pistera', 200, 5200, 'PEN', 5, 'spirit-200p.webp'),
      moto(34, 'Polux', 'Z400P', 2026, 'Pistera', 400, 9000, 'PEN', 5, 'z400p.webp'),
      moto(35, 'Polux', 'Vio 150P', 2026, 'Urbana', 150, 3150, 'PEN', 5),
      moto(36, 'Polux', 'Jumax 150P', 2026, 'Urbana', 150, 3200, 'PEN', 5),
      moto(37, 'Polux', 'Diva 125P', 2026, 'Urbana', 125, 2500, 'PEN', 5),
      moto(38, 'Polux', 'Jawar 200P', 2026, 'Urbana', 200, 4100, 'PEN', 5, 'jawar-200p.webp'),
      moto(39, 'Polux', 'Yango 150 P', 2026, 'Urbana', 150, 2900, 'PEN', 5),
      moto(40, 'Polux', 'Nero 150P', 2026, 'Urbana', 150, 2900, 'PEN', 5, 'nero-150p.webp'),
      moto(41, 'Polux', 'Bizon 200P', 2026, 'Todo terreno', 200, 3750, 'PEN', 5, 'bizon-200p.webp'),
      moto(42, 'Polux', 'Terran 200P', 2026, 'Todo terreno', 200, 3200, 'PEN', 5, 'terran-200p.webp'),
      moto(43, 'Polux', 'BZX 200P', 2026, 'Todo terreno', 200, 3900, 'PEN', 5),
      moto(44, 'Polux', 'GTS 250P', 2026, 'Todo terreno', 250, 6100, 'PEN', 5, 'gts-250p.webp'),
      moto(45, 'Polux', 'GTS 300Pi', 2026, 'Todo terreno', 300, 8800, 'PEN', 5, 'gts-300pi.webp'),
      moto(46, 'Polux', 'Ranger 200 P', 2026, 'Todo terreno', 200, 3900, 'PEN', 5, 'ranger-200p.webp'),
      moto(47, 'Polux', 'Ranger 250 P', 2026, 'Todo terreno', 250, 4100, 'PEN', 5),
      moto(48, 'Polux', 'Xram 200P', 2026, 'Todo terreno', 200, 3300, 'PEN', 5, 'xram-200p.webp'),
      moto(49, 'Polux', 'Max 200P', 2026, 'Todo terreno', 200, 3900, 'PEN', 5),
      moto(50, 'Polux', 'SR 250P', 2026, 'Todo terreno', 250, 6600, 'PEN', 5, 'sr-250p.webp'),
      moto(51, 'Polux', 'Gol 150P', 2026, 'Todo terreno', 150, 2900, 'PEN', 5),
      moto(52, 'Polux', 'Way 125P', 2026, 'Todo terreno', 125, 3000, 'PEN', 5),
      moto(53, 'Polux', 'Prisma 150P', 2026, 'Todo terreno', 150, 3600, 'PEN', 5),
      moto(54, 'Polux', 'Zeta 400P', 2026, 'Todo terreno', 400, 9050, 'PEN', 5, 'zeta-400p.webp'),
      moto(55, 'Polux', 'ZF 200P', 2026, 'Todo terreno', 200, 5600, 'PEN', 5, 'zf-200p.webp'),
      moto(56, 'Rezzio', 'RZ200 Velox', 2026, 'Todo terreno', 200, 4450, 'PEN', 5, 'rz200-velox.webp'),
      moto(57, 'Rezzio', 'RZ250-FMX', 2026, 'Todo terreno', 250, 4400, 'PEN', 5, 'rz250-fmx.webp'),
    ],
    pedidos: [],
  };
}

const guardarDB = d => { if (d._fs) return guardarFirestore(d); try { localStorage.setItem(DB_KEY, JSON.stringify(d)); } catch { /* sin acceso a storage */ } };
let semillaPromise = null;
// ===================================================================
// FIRESTORE (sitio publicado en Firebase Hosting): los datos viven en la nube y se comparten entre máquinas.
// Colecciones: motos, usuarios, pedidos (documento = id numérico). Si Firestore no responde, se usa localStorage.
// ===================================================================
const FS_COLS = ['motos', 'usuarios', 'pedidos'];
const cargarScript = src => new Promise((ok, mal) => {
  if (document.querySelector(`script[data-fb="${src}"]`)) return ok();
  const el = document.createElement('script');
  el.src = src; el.dataset.fb = src; el.onload = ok; el.onerror = () => mal(new Error('No se pudo cargar ' + src));
  document.head.appendChild(el);
});
let fsPromise = null;
function detectarFirestore() {
  fsPromise ??= (async () => {
    if (location.protocol === 'file:' || /^(localhost|127\.|0\.0\.0\.0)/.test(location.hostname)) return null;
    try {
      const r = await fetch('/__/firebase/init.json', { cache: 'no-store' });
      if (!r.ok) return null;
      const cfg = await r.json();
      if (!cfg?.projectId) return null;
      if (!window.firebase?.initializeApp) await cargarScript('/__/firebase/10.14.1/firebase-app-compat.js');
      if (!firebase.firestore) await cargarScript('/__/firebase/10.14.1/firebase-firestore-compat.js');
      const app = firebase.apps.length ? firebase.app() : firebase.initializeApp({ ...cfg, authDomain: location.host });
      const fs = firebase.firestore(app);
      await fs.collection('meta').doc('config').get(); // prueba de permisos
      return fs;
    } catch (e) { console.warn('Firestore no disponible, se usa el almacenamiento local:', e); return null; }
  })();
  return fsPromise;
}
let cacheFs = null, escrituras = [];
async function cargarDBFirestore(fs) {
  if (cacheFs && Date.now() - cacheFs.t < 3000) return cacheFs.db;
  const snaps = await Promise.all(FS_COLS.map(c => fs.collection(c).get()));
  const db = {};
  FS_COLS.forEach((c, i) => { db[c] = snaps[i].docs.map(d => ({ ...d.data(), id: d.data().id ?? (+d.id || d.id) })); });
  if (!db.motos.length && !db.usuarios.length) { // base vacía: se siembra con el catálogo y las cuentas demo
    const sem = await semilla();
    db.motos = sem.motos; db.usuarios = sem.usuarios; db.pedidos = [];
    Object.defineProperty(db, '_snap', { value: Object.fromEntries(FS_COLS.map(c => [c, new Map()])) });
  } else {
    Object.defineProperty(db, '_snap', { value: Object.fromEntries(FS_COLS.map(c => [c, new Map(db[c].map(x => [String(x.id), JSON.stringify(x)]))])) });
  }
  db.seq = Object.fromEntries(FS_COLS.map(c => [c, db[c].reduce((m, x) => Math.max(m, +x.id || 0), 0)]));
  Object.defineProperty(db, '_fs', { value: fs });
  cacheFs = { t: Date.now(), db };
  if (!db._snap.motos.size) guardarDB(db);
  else await completarFotos(db);
  return db;
}
function guardarFirestore(d) {
  const cambios = [];
  FS_COLS.forEach(c => d[c].forEach(x => {
    const j = JSON.stringify(x), k = String(x.id);
    if (d._snap[c].get(k) !== j) { cambios.push([c, k, JSON.parse(j)]); d._snap[c].set(k, j); }
  }));
  for (let i = 0; i < cambios.length; i += 400) {
    const lote = d._fs.batch();
    cambios.slice(i, i + 400).forEach(([c, k, v]) => lote.set(d._fs.collection(c).doc(k), v));
    escrituras.push(lote.commit());
  }
  if (cacheFs) cacheFs.t = Date.now();
}

// Firestore conserva las motos ya guardadas: si alguna quedó sin foto (o con el placeholder), se completa con la del catálogo actual.
async function completarFotos(db) {
  try {
    const sem = await semilla();
    const sinFoto = x => !x.imagen || /proximamente/.test(x.imagen);
    let cambio = repararFotosRotas(db.motos);
    db.motos.forEach(m => {
      if (!sinFoto(m)) return;
      const s = sem.motos.find(x => mismaMoto(x, m));
      if (s && !sinFoto(s)) { m.imagen = s.imagen; cambio = true; }
    });
    if (cambio) guardarDB(db);
  } catch (e) { console.warn('No se pudieron completar las fotos del catálogo:', e); }
}

async function cargarDB() {
  const fsDb = await detectarFirestore();
  if (fsDb) return cargarDBFirestore(fsDb);
  const leer = () => { try { return JSON.parse(localStorage.getItem(DB_KEY)); } catch { return null; } };
  let d = leer();
  if (!d) {
    semillaPromise ??= semilla().then(s => { if (!leer()) { try { guardarDB(s); } catch { /* sin storage */ } } return s; });
    const s = await semillaPromise;
    d = leer() ?? s;
  }
  // Datos guardados con un catálogo anterior: se reemplaza el catálogo (y los pedidos de prueba, que apuntaban a motos viejas).
  if (d.catalogo_v !== CATALOGO_V) {
    const nuevo = await semilla();
    d.motos = nuevo.motos; d.seq = { ...d.seq, motos: nuevo.seq.motos, pedidos: 0 };
    d.pedidos = []; d.catalogo_v = CATALOGO_V;
    guardarDB(d);
  }
  if (repararFotosRotas(d.motos)) guardarDB(d);
  return d;
}

// Bases creadas antes de la corrección: ese archivo de foto nunca existió.
function repararFotosRotas(motos) {
  let cambio = false;
  motos.forEach(m => { if (/pulsar-ns160-abs-ug2\.webp$/.test(m.imagen || '')) { m.imagen = '/recursos/image/motos/proximamente.svg'; cambio = true; } });
  return cambio;
}
const mismaMoto = (a, b) => a.marca.trim().toLowerCase() === b.marca.trim().toLowerCase() && a.modelo.trim().toLowerCase() === b.modelo.trim().toLowerCase();

function validarMoto(d) {
  const marca = String(d?.marca ?? '').trim(), modelo = String(d?.modelo ?? '').trim(), tipo = String(d?.tipo ?? '').trim();
  const anio = Number(d?.anio), cc = Number(d?.cc), precio = Number(d?.precio), stock = Number(d?.stock ?? 0);
  const moneda = d?.moneda || 'PEN';
  const ok = marca.length >= 2 && modelo.length >= 1 && tipo.length >= 2 &&
    Number.isInteger(anio) && anio >= 2000 && anio <= 2100 &&
    Number.isFinite(cc) && cc > 0 && cc <= 3000 &&
    Number.isFinite(precio) && precio > 0 &&
    ['PEN', 'USD'].includes(moneda) && Number.isInteger(stock) && stock >= 0;
  if (!ok) throw new Error('Revisa los datos ingresados');
  const r = { marca, modelo, anio, tipo, cc, precio, moneda, stock };
  const bono = d.bono === '' || d.bono == null ? null : Number(d.bono);
  const tarjeta = d.precio_tarjeta === '' || d.precio_tarjeta == null ? null : Number(d.precio_tarjeta);
  if ((bono !== null && !(bono >= 0)) || (tarjeta !== null && !(tarjeta > 0))) throw new Error('Revisa los datos ingresados');
  if ('bono' in d) r.bono = bono;
  if ('precio_tarjeta' in d) r.precio_tarjeta = tarjeta;
  if (d.precio_nota !== undefined) r.precio_nota = String(d.precio_nota || '').slice(0, 120);
  if (d.imagen !== undefined) r.imagen = String(d.imagen || '').slice(0, 500);
  if ('activo' in d) r.activo = !!d.activo;
  return r;
}

async function apiLocal(path, opts) {
  try {
    const r = await apiLocalCore(path, opts);
    await Promise.all(escrituras);
    return r;
  } catch (e) { cacheFs = null; throw e; } finally { escrituras = []; }
}

async function apiLocalCore(path, { method = 'GET', body } = {}) {
  const db = await cargarDB();
  const [ruta, qs] = path.split('?');
  const q = new URLSearchParams(qs || '');
  const [a, b, c, d] = ruta.split('/').filter(Boolean);
  const guardar = () => guardarDB(db);

  const token = session.token || '';
  const yo = token.startsWith('local-') ? db.usuarios.find(u => u.id === +token.slice(6) && u.activo) : null;
  const exigir = (...roles) => {
    if (!yo) { session.clear(); location.href = '/login.html'; throw new Error('Inicia sesión para continuar'); }
    if (!roles.includes(yo.rol)) throw new Error('No tienes permisos para esta acción');
  };

  const pub = u => ({ id: u.id, nombre: u.nombre, email: u.email, rol: u.rol, activo: u.activo });
  const pedidoPub = x => {
    const cli = db.usuarios.find(u => u.id === x.cliente_id), mo = db.motos.find(m => m.id === x.moto_id);
    return { id: x.id, estado: x.estado, nota: x.nota, creado: x.creado, cliente: cli?.nombre ?? '—',
             moto: mo ? `${mo.marca} ${mo.modelo}` : '—', moto_id: x.moto_id };
  };
  const contar = (arr, k) => arr.reduce((o, x) => (o[x[k]] = (o[x[k]] || 0) + 1, o), {});
  const crearUsuario = async (datos, rol) => {
    const nombre = String(datos?.nombre || '').trim(), email = String(datos?.email || '').trim().toLowerCase(),
          pwd = String(datos?.password || '');
    if (nombre.length < 3 || !EMAIL_RE.test(email) || pwd.length < 8) throw new Error('Revisa los datos ingresados');
    if (db.usuarios.some(u => u.email === email)) throw new Error('Ese correo ya está registrado');
    return { id: ++db.seq.usuarios, nombre, email, password_hash: await sha256(pwd), rol, activo: true };
  };

  if (a === 'auth' && b === 'login' && method === 'POST') {
    const email = String(body?.email || '').trim().toLowerCase();
    const u = db.usuarios.find(x => x.email === email);
    if (!u || !u.activo || u.password_hash !== await sha256(String(body?.password || '')))
      throw new Error('Correo o contraseña incorrectos');
    return { token: 'local-' + u.id, usuario: pub(u) };
  }
  if (a === 'auth' && b === 'registro' && method === 'POST') {
    const u = await crearUsuario(body, 'cliente');
    db.usuarios.push(u); guardar();
    return { token: 'local-' + u.id, usuario: pub(u) };
  }
  if (a === 'auth' && b === 'social' && method === 'POST') {
    const email = String(body?.email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) throw new Error('Tu cuenta no compartió un correo válido');
    let u = db.usuarios.find(x => x.email === email);
    if (u && u.rol !== 'cliente') throw new Error('Esta cuenta del equipo debe ingresar con su contraseña');
    if (u && !u.activo) throw new Error('Cuenta desactivada');
    if (!u) {
      const nombre = String(body?.nombre || email.split('@')[0]).trim().slice(0, 80);
      u = { id: ++db.seq.usuarios, nombre: nombre.length >= 3 ? nombre : nombre.padEnd(3, '_'), email,
            password_hash: await sha256(crypto.getRandomValues(new Uint32Array(4)).join('-')), rol: 'cliente', activo: true };
      db.usuarios.push(u); guardar();
    }
    return { token: 'local-' + u.id, usuario: pub(u) };
  }
  if (a === 'auth' && b === 'me') { exigir('admin', 'trabajador', 'cliente'); return pub(yo); }

  if (a === 'motos') {
    if (!b && method === 'GET') {
      const todas = q.get('todas') === 'true' && !!yo && ['admin', 'trabajador'].includes(yo.rol);
      return db.motos.filter(m => todas || m.activo)
        .sort((x, y) => x.marca.localeCompare(y.marca) || x.modelo.localeCompare(y.modelo)).map(m => ({ ...m }));
    }
    if (!b && method === 'POST') {
      exigir('admin');
      const datos = validarMoto(body);
      if (db.motos.some(x => mismaMoto(x, datos))) throw new Error('Ya existe una moto con esa marca y modelo');
      const m = { id: ++db.seq.motos, imagen: '', ...datos, activo: true };
      db.motos.push(m); guardar(); return { ...m };
    }
    if (b) {
      if (c === 'stock') {
        exigir('admin', 'trabajador');
        const m = db.motos.find(x => x.id === +b);
        if (!m) throw new Error('Moto no encontrada');
        if (method === 'PATCH') {
          const s = Number(body?.stock);
          if (!Number.isInteger(s) || s < 0) throw new Error('Revisa los datos ingresados');
          m.stock = s; guardar(); return { ...m };
        }
      } else if (!c) {
        exigir('admin');
        const m = db.motos.find(x => x.id === +b);
        if (!m) throw new Error('Moto no encontrada');
        if (method === 'PUT') {
          const datos = validarMoto(body);
          if (db.motos.some(x => x.id !== m.id && mismaMoto(x, datos))) throw new Error('Ya existe una moto con esa marca y modelo');
          Object.assign(m, datos); guardar(); return { ...m };
        }
        if (method === 'DELETE') { m.activo = false; guardar(); return null; }
      }
    }
  }

  if (a === 'pedidos') {
    if (!b && method === 'POST') {
      exigir('cliente');
      const m = db.motos.find(x => x.id === +body?.moto_id);
      if (!m || !m.activo) throw new Error('Moto no disponible');
      if (m.stock < 1) throw new Error('Esta moto no tiene stock por ahora');
      if (db.pedidos.some(r => r.cliente_id === yo.id && r.moto_id === m.id && (r.estado === 'pendiente' || r.estado === 'en_proceso')))
        throw new Error('Ya tienes una solicitud en curso para esta moto');
      const x = { id: ++db.seq.pedidos, cliente_id: yo.id, moto_id: m.id, estado: 'pendiente',
                  nota: String(body.nota || '').trim().slice(0, 300), creado: new Date().toISOString() };
      db.pedidos.push(x); guardar(); return pedidoPub(x);
    }
    if (b === 'mios' && method === 'GET') {
      exigir('cliente');
      return db.pedidos.filter(x => x.cliente_id === yo.id).sort((x, y) => y.id - x.id).map(pedidoPub);
    }
    if (!b && method === 'GET') {
      exigir('admin', 'trabajador');
      const est = q.get('estado');
      return db.pedidos.filter(x => !est || x.estado === est).sort((x, y) => y.id - x.id).map(pedidoPub);
    }
    if (c === 'estado' && method === 'PATCH') {
      exigir('admin', 'trabajador');
      const x = db.pedidos.find(r => r.id === +b);
      if (!x) throw new Error('Pedido no encontrado');
      const est = body?.estado;
      if (!Object.hasOwn(ESTADOS, est)) throw new Error('Revisa los datos ingresados');
      const m = db.motos.find(r => r.id === x.moto_id);
      if (est === 'entregado' && x.estado !== 'entregado') {
        if (!m) throw new Error('La moto de este pedido ya no existe');
        if (m.stock < 1) throw new Error('No hay stock para entregar esta moto');
        m.stock -= 1;
      } else if (x.estado === 'entregado' && est !== 'entregado' && m) {
        m.stock += 1;
      }
      x.estado = est; guardar(); return pedidoPub(x);
    }
  }

  if (a === 'admin') {
    exigir('admin');
    if (b === 'stats') return {
      motos: db.motos.filter(m => m.activo).length,
      unidades: db.motos.filter(m => m.activo).reduce((s, m) => s + m.stock, 0),
      pedidos: contar(db.pedidos, 'estado'),
      usuarios: contar(db.usuarios, 'rol'),
    };
    if (b === 'usuarios' && !c && method === 'GET') return db.usuarios.map(pub);
    if (b === 'usuarios' && !c && method === 'POST') {
      if (!['admin', 'trabajador', 'cliente'].includes(body?.rol)) throw new Error('Revisa los datos ingresados');
      const u = await crearUsuario(body, body.rol);
      db.usuarios.push(u); guardar(); return pub(u);
    }
    if (b === 'usuarios' && c && !d && method === 'PUT') {
      const u = db.usuarios.find(x => x.id === +c);
      if (!u) throw new Error('Usuario no encontrado');
      const nombre = String(body?.nombre || '').trim(), email = String(body?.email || '').trim().toLowerCase();
      if (nombre.length < 3 || !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email) || !['admin', 'trabajador', 'cliente'].includes(body?.rol)
          || (body.password && String(body.password).length < 8)) throw new Error('Revisa los datos ingresados');
      if (db.usuarios.some(x => x.id !== u.id && x.email === email)) throw new Error('Ese correo ya está registrado');
      const activo = body.activo !== false;
      if (u.id === yo.id && (body.rol !== 'admin' || !activo)) throw new Error('No puedes quitarte el rol de admin ni desactivar tu propia cuenta');
      u.nombre = nombre; u.email = email; u.rol = body.rol; u.activo = activo;
      if (body.password) u.password_hash = await sha256(String(body.password));
      guardar(); return pub(u);
    }
    if (b === 'usuarios' && d === 'activo' && method === 'PATCH') {
      const u = db.usuarios.find(x => x.id === +c);
      if (!u) throw new Error('Usuario no encontrado');
      if (u.id === yo.id) throw new Error('No puedes desactivar tu propia cuenta');
      u.activo = !u.activo; guardar(); return pub(u);
    }
  }

  throw new Error('Ruta no encontrada');
}

function toast(msg) {
  const t = $('#toast'); if (!t) return;
  t.innerHTML = `
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
    <span>${esc(msg)}</span>
  `;
  t.classList.add('show');
  clearTimeout(toast.id); toast.id = setTimeout(() => t.classList.remove('show'), 3000);
}

function table(cols, rows, vacio = 'Aún no hay registros.') {
  if (!rows || !rows.length) return `<div class="empty-state"><p class="muted">${vacio}</p></div>`;
  return `<div class="table-responsive"><table><thead><tr>${cols.map(c => `<th>${c[0]}</th>`).join('')}</tr></thead><tbody>${
    rows.map(r => `<tr>${cols.map(c => `<td>${c[1](r)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

const field = (name, label, type = 'text', extra = '') => `<label class="form-group"><span>${label}</span><input name="${name}" type="${type}" required ${extra}></label>`;
const formData = f => Object.fromEntries(new FormData(f));

async function run(fn, ok, again) {
  try { await fn(); toast(ok); await again(); } catch (e) { toast(e.message); }
}

function mountPanel({ rol, title, sections }) {
  const u = session.user;

  if (rol === 'cliente') {
      if (session.token && u && u.rol !== 'cliente') { location.href = HOME[u.rol] || '/login.html'; return; }
  } else {
      if (!session.token || !u || u.rol !== rol) { location.href = '/login.html'; return; }
  }

  // Iconos SVG para el menú lateral
  const icons = {
    inicio: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>`,
    resumen: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>`,
    motos: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="5.5" cy="17.5" r="3.5"></circle><circle cx="18.5" cy="17.5" r="3.5"></circle><path d="M15 6h-3l-3 9h6"></path><path d="M15 6l3 4"></path></svg>`,
    pedidos: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>`,
    usuarios: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>`,
    catalogo: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="21" r="1"></circle><circle cx="20" cy="21" r="1"></circle><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path></svg>`,
    inventario: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>`,
    favoritos: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>`,
    reportes: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>`,
    cotizador: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2"></rect><line x1="8" y1="6" x2="16" y2="6"></line><line x1="8" y1="11" x2="8" y2="11"></line><line x1="12" y1="11" x2="12" y2="11"></line><line x1="16" y1="11" x2="16" y2="11"></line><line x1="8" y1="16" x2="8" y2="16"></line><line x1="12" y1="16" x2="16" y2="16"></line></svg>`,
    precios: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path><line x1="7" y1="7" x2="7.01" y2="7"></line></svg>`,
    default: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>`
  };

  const esInvitado = !u;
  const nombreUsuario = esInvitado ? 'Invitado' : (u.nombre || 'Usuario');
  const inicial = nombreUsuario.charAt(0).toUpperCase();
  const botonSesion = esInvitado
      ? `<button class="btn btn-primary w-full" onclick="location.href='/login.html?comprar=true&next='+encodeURIComponent(location.pathname+location.hash)">Iniciar Sesión</button>`
      : `<button id="out" class="btn btn-logout w-full" type="button"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg> Cerrar Sesión</button>`;

  // Aplicamos el tema oscuro al body
  document.body.className = 'theme-dark';

  document.body.innerHTML = `
    <aside class="sidebar" id="sidebar">
      <div class="sidebar-header">
        <a href="/" class="brand">
          <img src="/recursos/image/logo.jpeg" alt="Henvi" class="brand-logo" onerror="this.style.display='none'; this.nextElementSibling.style.display='block';">
          <span class="brand-fallback" style="display:none;">HENVI</span>
        </a>
        <button class="collapse-btn" id="collapse-btn" aria-label="Colapsar menú">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="11 17 6 12 11 7"></polyline><polyline points="18 17 13 12 18 7"></polyline></svg>
        </button>
      </div>
      
      <nav class="sidebar-nav" aria-label="Secciones">
        ${sections.map(s => `
          <a href="#${esc(s.id)}" data-id="${esc(s.id)}" class="nav-item" title="${esc(s.label)}">
            <span class="nav-icon">${icons[s.id] || icons.default}</span>
            <span class="nav-label">${esc(s.label)}</span>
          </a>
        `).join('')}
      </nav>
      
      <div class="sidebar-footer">
        <div class="user-profile">
          <div class="avatar">${esc(inicial)}</div>
          <div class="user-info">
            <span class="user-name">${esc(nombreUsuario)}</span>
            <span class="user-role">${esInvitado ? 'Visitante' : esc(u.rol)}</span>
          </div>
        </div>
        ${botonSesion}
      </div>
    </aside>

    <div class="main-wrapper">
        <header class="topbar">
            <div class="topbar-left">
              <h1 id="ttl" class="page-title"></h1>
            </div>
            <div class="topbar-right">
                <span class="date-badge">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                  ${new Date().toLocaleDateString('es-PE', {weekday: 'short', day: 'numeric', month: 'short'})}
                </span>
                <button class="icon-btn" aria-label="Notificaciones">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>
                  <span class="notification-dot"></span>
                </button>
            </div>
        </header>
        <main class="content-area">
            <section id="view" aria-live="polite"></section>
        </main>
    </div>
    <div id="toast" role="status"></div>`;

  if (!esInvitado) {
      $('#out').onclick = () => { session.clear(); location.href = '/login.html'; };
  }

  // Lógica para colapsar el sidebar
  const collapseBtn = $('#collapse-btn');
  const sidebar = $('#sidebar');
  if (collapseBtn) {
    collapseBtn.onclick = () => {
      sidebar.classList.toggle('collapsed');
      // Guardar preferencia
      try { localStorage.setItem('sidebar-collapsed', sidebar.classList.contains('collapsed')); } catch { /* sin storage */ }
    };
    // Restaurar preferencia al cargar
    try { if (localStorage.getItem('sidebar-collapsed') === 'true') sidebar.classList.add('collapsed'); } catch { /* sin storage */ }
  }

  let ultimo = 0;
  const go = async () => {
    const hash = location.hash.slice(1);

    if (hash.startsWith('ficha/')) {
        ultimo++;
        document.querySelectorAll('.sidebar-nav a').forEach(a => a.classList.remove('active'));
        return;
    }

    const s = sections.find(x => x.id === hash) || sections[0];
    const mio = ++ultimo;
    document.querySelectorAll('.sidebar-nav a').forEach(a => a.classList.toggle('active', a.dataset.id === s.id));
    $('#ttl').textContent = s.label;
    const v = $('#view');
    v.innerHTML = '<div class="loading-state"><div class="spinner"></div><p>Cargando datos...</p></div>';
    
    try { 
      await s.render(v, () => go()); 
    }
    catch (e) { 
      if (mio === ultimo) {
        v.innerHTML = `<div class="error-state"><p>${esc(e.message)}</p></div>`; 
      }
    }
  };

  window.onhashchange = go;
  go();
}