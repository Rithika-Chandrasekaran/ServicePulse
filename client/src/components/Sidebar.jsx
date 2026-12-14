import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const NAV = [
  { to: '/dashboard', label: 'Dashboard', roles: ['admin', 'technical'] },
  { to: '/services', label: 'Services', roles: ['admin', 'technical'] },
  { to: '/incidents', label: 'Incidents', roles: ['admin', 'technical'] },
  { to: '/team', label: 'Team', roles: ['admin'] },
  { to: '/analytics', label: 'Analytics', roles: ['admin', 'technical'] },
  { to: '/status', label: 'Public Status', roles: ['admin', 'technical'] },
];

export default function Sidebar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const visibleNav = NAV.filter((item) => !user || item.roles.includes(user.role));

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <aside className="flex h-full w-64 flex-col bg-navy-900 text-white">
      <div className="flex items-center gap-2 px-6 py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-pulse-500 font-bold">
          SP
        </div>
        <div>
          <p className="text-base font-semibold leading-tight">ServicePulse</p>
          <p className="text-xs text-slate-400">Monitoring &amp; Incidents</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 px-3">
        {visibleNav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                isActive ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white'
              }`
            }
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
            {item.label}
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-white/10 px-4 py-4">
        {user && (
          <div className="mb-3 px-2">
            <p className="truncate text-sm font-medium">{user.name}</p>
            <p className="truncate text-xs capitalize text-slate-400">{user.role}</p>
          </div>
        )}
        <button
          type="button"
          onClick={handleLogout}
          className="w-full rounded-lg bg-white/10 px-3 py-2 text-sm font-medium hover:bg-white/20"
        >
          Log out
        </button>
        <Link to="/status" className="mt-2 block px-2 text-center text-xs text-slate-400 hover:text-slate-200">
          View public status page →
        </Link>
      </div>
    </aside>
  );
}
