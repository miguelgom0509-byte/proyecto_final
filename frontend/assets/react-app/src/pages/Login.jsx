import { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Login() {
  const { user, login } = useAuth();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mostrarClave, setMostrarClave] = useState(false);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  // Si ya hay sesión (o acaba de iniciarse), vuelve a la página que se pidió.
  if (user) return <Navigate to={location.state?.from?.pathname || '/'} replace />;

  const handleLogin = async (e) => {
    e.preventDefault();
    if (enviando) return;
    setError('');
    setEnviando(true);
    try {
      await login(email.trim(), password);
      // Al guardarse la sesión, este componente redirige solo (ver arriba).
    } catch (err) {
      setError(err.message || 'No se pudo iniciar sesión');
      setEnviando(false);
    }
  };

  const campo =
    'w-full bg-black/50 border border-borderSubtle rounded-xl py-3 pl-12 pr-4 text-white placeholder:text-textMuted focus:outline-none focus:border-primary transition-colors';

  return (
    <div className="min-h-dvh flex items-center justify-center relative overflow-hidden bg-background p-4">
      {/* Luces de fondo */}
      <div className="absolute top-[-100px] left-[-100px] w-[500px] h-[500px] bg-primary/20 rounded-full blur-[120px] pointer-events-none" aria-hidden="true"></div>
      <div className="absolute bottom-[-100px] right-[-100px] w-[400px] h-[400px] bg-purple-500/20 rounded-full blur-[120px] pointer-events-none" aria-hidden="true"></div>

      <div className="relative z-10 w-full max-w-md p-6 sm:p-8 bg-surface/70 backdrop-blur-xl border border-borderStrong rounded-3xl shadow-2xl animate-fade-in">
        <div className="text-center mb-8">
          <img src="/recursos/image/logo.jpeg" alt="Henvi" className="h-12 mx-auto mb-4 bg-white p-1 rounded" />
          <h1 className="text-2xl font-bold text-white">Bienvenido de nuevo</h1>
          <p className="text-textSecondary text-sm">Ingresa tus credenciales para continuar</p>
        </div>

        {error && (
          <div role="alert" className="bg-accentRed/10 text-accentRed p-3 rounded-lg mb-4 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4" noValidate={false}>
          <div className="relative">
            <label htmlFor="email" className="sr-only">Correo electrónico</label>
            <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-textMuted pointer-events-none" size={20} aria-hidden="true" />
            <input
              id="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="tu@correo.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={campo}
              required
              autoFocus
            />
          </div>

          <div className="relative">
            <label htmlFor="password" className="sr-only">Contraseña</label>
            <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-textMuted pointer-events-none" size={20} aria-hidden="true" />
            <input
              id="password"
              type={mostrarClave ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={`${campo} pr-12`}
              required
            />
            <button
              type="button"
              onClick={() => setMostrarClave((v) => !v)}
              aria-label={mostrarClave ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-textMuted hover:text-white transition-colors"
            >
              {mostrarClave ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
            </button>
          </div>

          <button
            type="submit"
            disabled={enviando}
            className="w-full flex items-center justify-center gap-2 bg-primary hover:bg-primaryHover disabled:opacity-60 disabled:cursor-not-allowed text-white py-3 rounded-xl font-bold transition-all hover:-translate-y-0.5 disabled:hover:translate-y-0"
          >
            {enviando && <Loader2 size={18} className="animate-spin" aria-hidden="true" />}
            {enviando ? 'Ingresando...' : 'Ingresar al sistema'}
          </button>
        </form>
      </div>
    </div>
  );
}