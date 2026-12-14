import { Link, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function PublicLayout() {
  const { user } = useAuth();

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="bg-navy-900 text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <Link to="/status" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-pulse-500 text-sm font-bold">SP</span>
            <span className="font-semibold">ServicePulse</span>
          </Link>
          <nav className="flex items-center gap-4 text-sm">
            <Link to="/status" className="text-slate-300 hover:text-white">Status</Link>
            {user ? (
              <Link to="/dashboard" className="rounded-lg bg-white/10 px-3 py-1.5 hover:bg-white/20">Dashboard</Link>
            ) : (
              <Link to="/login" className="rounded-lg bg-white/10 px-3 py-1.5 hover:bg-white/20">Log in</Link>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200 bg-white py-4">
        <p className="text-center text-xs text-slate-400">ServicePulse — System Status</p>
      </footer>
    </div>
  );
}
