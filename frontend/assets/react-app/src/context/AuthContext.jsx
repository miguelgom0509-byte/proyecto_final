import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, registrarAlExpirarSesion } from '../services/api';

const AuthContext = createContext(null);

const SIN_SESION = { token: null, user: null };

// Se lee de inmediato: si se hiciera en un useEffect, al recargar la página
// la ruta protegida vería user=null y mandaría al login.
function leerSesion() {
  try {
    const token = localStorage.getItem('token');
    const user = JSON.parse(localStorage.getItem('user') || 'null');
    return token && user ? { token, user } : SIN_SESION;
  } catch {
    return SIN_SESION;
  }
}

export function AuthProvider({ children }) {
  const [sesion, setSesion] = useState(leerSesion);

  const logout = useCallback(() => {
    try {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
    } catch { /* almacenamiento no disponible */ }
    setSesion(SIN_SESION);
  }, []);

  const login = useCallback(async (email, password) => {
    const data = await api.post('/auth/login', { email, password });
    if (!data?.token || !data?.usuario) throw new Error('Respuesta inválida del servidor');
    try {
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.usuario));
    } catch { /* la sesión vive solo en memoria */ }
    setSesion({ token: data.token, user: data.usuario });
    return data.usuario;
  }, []);

  // Si el backend responde 401 con una sesión activa, se cierra la sesión.
  useEffect(() => {
    registrarAlExpirarSesion(logout);
    return () => registrarAlExpirarSesion(null);
  }, [logout]);

  // Mantiene sincronizadas varias pestañas (login/logout en una se refleja en las demás).
  useEffect(() => {
    const alCambiarAlmacenamiento = (e) => {
      if (e.key === null || e.key === 'token' || e.key === 'user') setSesion(leerSesion());
    };
    window.addEventListener('storage', alCambiarAlmacenamiento);
    return () => window.removeEventListener('storage', alCambiarAlmacenamiento);
  }, []);

  const value = useMemo(() => ({
    ...sesion,
    esDemo: Boolean(sesion.token?.startsWith('local-')),
    login,
    logout,
  }), [sesion, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>');
  return ctx;
}