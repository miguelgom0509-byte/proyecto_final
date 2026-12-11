const motosMock = [
  {
    id: 1,
    marca: "Honda",
    modelo: "Elite 125",
    anio: 2026,
    tipo: "Scooter",
    cc: 124,
    precio: 2369,
    moneda: "USD",
    stock: 6,
    imagen: "https://images.unsplash.com/photo-1558981403-c5f9899a28bc?q=80&w=800&auto=format&fit=crop"
  },
  {
    id: 2,
    marca: "Yamaha",
    modelo: "FZS 4.0 ABS Deluxe",
    anio: 2026,
    tipo: "Naked",
    cc: 150,
    precio: 3399,
    moneda: "USD",
    stock: 4,
    imagen: "https://images.unsplash.com/photo-1568772585407-9361f9bf3a87?q=80&w=800&auto=format&fit=crop"
  },
  {
    id: 3,
    marca: "Bajaj",
    modelo: "Boxer 150X UG Disc",
    anio: 2026,
    tipo: "Utilitaria",
    cc: 150,
    precio: 5432,
    moneda: "PEN",
    stock: 10,
    imagen: "https://images.unsplash.com/photo-1591637333184-19aa84b3e01f?q=80&w=800&auto=format&fit=crop"
  },
  {
    id: 4,
    marca: "Bajaj",
    modelo: "Dominar 250",
    anio: 2026,
    tipo: "Naked",
    cc: 250,
    precio: 15593,
    moneda: "PEN",
    stock: 2,
    imagen: "https://images.unsplash.com/photo-1558980664-10ea292d4342?q=80&w=800&auto=format&fit=crop"
  }
];

// Con el backend FastAPI corriendo se usa /api (en desarrollo: localhost:8000).
// En Firebase Hosting no existe backend: la petición devuelve HTML (por el rewrite a
// index.html) o falla, y entonces se usa el modo demo con datos locales.
const API_BASE = import.meta.env.DEV ? 'http://localhost:8000/api' : '/api';
const TIMEOUT_MS = 8000;

const USUARIOS_DEMO = [
  { id: 1, nombre: 'Administrador', email: 'admin@motoaltiplano.pe', password: 'Admin12345', rol: 'admin', activo: true },
  { id: 2, nombre: 'Carlos Quispe', email: 'trabajador@motoaltiplano.pe', password: 'Trabajo12345', rol: 'trabajador', activo: true },
  { id: 3, nombre: 'Lucía Mamani', email: 'cliente@motoaltiplano.pe', password: 'Cliente12345', rol: 'cliente', activo: true },
];

// AuthContext registra aquí su logout para cerrar la sesión cuando el token expira (401).
let alExpirarSesion = null;
export function registrarAlExpirarSesion(fn) {
  alExpirarSesion = fn;
}

function demo(endpoint, { method = 'GET', body } = {}) {
  if (method === 'GET' && endpoint === '/motos') {
    return motosMock.map(m => ({ activo: true, ...m }));
  }

  if (method === 'POST' && endpoint === '/auth/login') {
    const email = String(body?.email || '').trim().toLowerCase();
    const u = USUARIOS_DEMO.find(x => x.email === email && x.password === body?.password);
    if (!u) throw new Error('Correo o contraseña incorrectos');
    // eslint-disable-next-line no-unused-vars
    const { password, ...usuario } = u;
    return { token: 'local-' + u.id, usuario };
  }

  if (method === 'POST' && endpoint === '/pedidos') {
    const moto = motosMock.find(m => m.id === body?.moto_id);
    if (!moto) throw new Error('Moto no disponible');
    if (moto.stock < 1) throw new Error('Esta moto no tiene stock por ahora');
    return {
      id: Date.now(),
      estado: 'pendiente',
      nota: body?.nota || '',
      moto: `${moto.marca} ${moto.modelo}`,
      moto_id: moto.id,
      demo: true,
    };
  }

  throw new Error('Esta función requiere el servidor (backend)');
}

async function request(endpoint, opciones = {}) {
  const { method = 'GET', body, token } = opciones;
  // El modo demo solo es válido sin sesión o con la sesión demo. Con un token real, si el servidor falla
  // hay que avisar: antes se simulaba un pedido "enviado" que en realidad nunca llegaba al servidor.
  const permiteDemo = !token || token.startsWith('local-');
  const headers = { 'Content-Type': 'application/json' };
  if (token && !token.startsWith('local-')) headers.Authorization = `Bearer ${token}`;

  // Si el servidor no responde en TIMEOUT_MS se pasa al modo demo en vez de quedar cargando.
  const controlador = new AbortController();
  const temporizador = setTimeout(() => controlador.abort(), TIMEOUT_MS);

  let res;
  try {
    res = await fetch(`${API_BASE}${endpoint}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controlador.signal,
    });
  } catch {
    if (permiteDemo) return demo(endpoint, opciones);   // sin servidor
    throw new Error('No se pudo conectar con el servidor. Tus cambios NO se guardaron; inténtalo de nuevo.');
  } finally {
    clearTimeout(temporizador);
  }

  const tipo = res.headers.get('content-type') || '';
  if (tipo.includes('text/html')) {                  // hosting estático: respondió HTML
    if (permiteDemo) return demo(endpoint, opciones);
    throw new Error('El servidor no respondió como se esperaba. Inténtalo de nuevo.');
  }
  if (res.status === 204) return null;

  const data = tipo.includes('json') ? await res.json().catch(() => null) : null;

  if (!res.ok) {
    // Token vencido o inválido: se cierra la sesión (el login devuelve 401 por credenciales, no cuenta).
    if (res.status === 401 && token && endpoint !== '/auth/login') alExpirarSesion?.();
    const d = data?.detail;
    throw new Error(typeof d === 'string' ? d : d?.[0]?.msg || 'Error en la petición');
  }
  return data;
}

export const api = {
  get: (endpoint, token = null) => request(endpoint, { token }),
  post: (endpoint, body, token = null) => request(endpoint, { method: 'POST', body, token }),
};