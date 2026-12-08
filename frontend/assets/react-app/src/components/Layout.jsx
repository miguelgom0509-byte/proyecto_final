import { useEffect, useRef } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { Home, ShoppingCart, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const MENU = [
  { path: '/', name: 'Inicio', icon: Home, activo: (p) => p === '/' },
  // La ficha de una moto también cuenta como parte del catálogo.
  { path: '/catalogo', name: 'Catálogo', icon: ShoppingCart, activo: (p) => p.startsWith('/catalogo') || p.startsWith('/ficha') },
];

function tituloDe(pathname) {
  if (pathname === '/') return 'Inicio';
  if (pathname.startsWith('/ficha')) return 'Ficha técnica';
  return 'Catálogo';
}

export default function Layout() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user, logout, esDemo } = useAuth();
  const contenidoRef = useRef(null);

  // El scroll vive en este contenedor (no en window): se reinicia al cambiar de página.
  useEffect(() => {
    contenidoRef.current?.scrollTo({ top: 0 });
  }, [pathname]);

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex h-dvh bg-background">
      {/* Barra lateral (escritorio) */}
      <aside className="hidden md:flex w-64 shrink-0 bg-surface border-r border-borderSubtle flex-col">
        <div className="h-20 flex items-center px-6 border-b border-borderSubtle">
          <img src="/recursos/image/logo.jpeg" alt="Henvi" className="h-8 bg-white rounded p-1" />
        </div>

        <nav aria-label="Principal" className="flex-1 py-6 px-4 space-y-2">
          {MENU.map(({ path, name, icon: Icono, activo }) => {
            const esActivo = activo(pathname);
            return (
              <Link
                key={path}
                to={path}
                aria-current={esActivo ? 'page' : undefined}
                className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-all duration-200 border-l-4 ${
                  esActivo
                    ? 'bg-primary/10 text-primary font-semibold border-primary'
                    : 'text-textSecondary hover:bg-surfaceHover hover:text-textPrimary border-transparent'
                }`}
              >
                <Icono size={20} aria-hidden="true" /> {name}
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-borderSubtle">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary to-purple-500 flex items-center justify-center font-bold text-white uppercase">
              {user?.nombre?.charAt(0) || 'U'}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">{user?.nombre || 'Usuario'}</p>
              <p className="text-xs text-textSecondary capitalize">{user?.rol || 'Cliente'}</p>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="flex items-center justify-center gap-2 w-full py-2 bg-accentRed/10 text-accentRed rounded-lg hover:bg-accentRed/20 transition-colors"
          >
            <LogOut size={16} aria-hidden="true" /> Cerrar sesión
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        {esDemo && (
          <div role="status" className="shrink-0 bg-accentOrange/10 text-accentOrange text-xs font-semibold text-center py-1.5 px-4 border-b border-accentOrange/20">
            Modo demostración: estás viendo datos de ejemplo.
          </div>
        )}

        <header className="h-16 md:h-20 bg-surface border-b border-borderSubtle flex items-center justify-between gap-4 px-4 md:px-8 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <img src="/recursos/image/logo.jpeg" alt="Henvi" className="md:hidden h-7 bg-white rounded p-1" />
            <p className="text-lg md:text-xl font-bold text-white truncate">{tituloDe(pathname)}</p>
          </div>
          <button
            onClick={handleLogout}
            aria-label="Cerrar sesión"
            className="md:hidden p-2 rounded-lg text-accentRed bg-accentRed/10 hover:bg-accentRed/20 transition-colors"
          >
            <LogOut size={18} aria-hidden="true" />
          </button>
        </header>

        <main ref={contenidoRef} className="flex-1 overflow-auto p-4 md:p-8 pb-24 md:pb-8">
          <Outlet />
        </main>
      </div>

      {/* Navegación inferior (móvil) */}
      <nav
        aria-label="Principal"
        className="md:hidden fixed bottom-0 inset-x-0 z-20 bg-surface/95 backdrop-blur border-t border-borderSubtle flex pb-[env(safe-area-inset-bottom)]"
      >
        {MENU.map(({ path, name, icon: Icono, activo }) => {
          const esActivo = activo(pathname);
          return (
            <Link
              key={path}
              to={path}
              aria-current={esActivo ? 'page' : undefined}
              className={`flex-1 flex flex-col items-center gap-1 py-3 text-xs font-semibold transition-colors ${
                esActivo ? 'text-primary' : 'text-textSecondary hover:text-textPrimary'
              }`}
            >
              <Icono size={20} aria-hidden="true" /> {name}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}