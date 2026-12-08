export const LOGO = '/recursos/image/logo.jpeg';

export function formatMoney(precio, moneda) {
  const valor = Number(precio);
  if (!Number.isFinite(valor)) return '—';
  return `${moneda === 'PEN' ? 'S/ ' : 'US$ '}${valor.toLocaleString('es-PE')}`;
}

// Minúsculas y sin tildes, para que "pulsar" encuentre "Pulsár" y viceversa.
export function normalizar(texto = '') {
  return String(texto)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

// onError de <img>: si la foto falla, usa el logo (y evita bucles de error).
export function imagenRespaldo(e) {
  const img = e.currentTarget;
  img.onerror = null;
  img.src = LOGO;
}

export function estadoStock(stock) {
  const n = Number(stock) || 0;
  if (n <= 0) return { clave: 'agotada', texto: 'Agotada' };
  if (n <= 3) return { clave: 'ultimas', texto: n === 1 ? 'Última unidad' : `Últimas ${n}` };
  return { clave: 'disponible', texto: 'Disponible' };
}