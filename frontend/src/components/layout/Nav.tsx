import { NavLink } from 'react-router-dom'
import { useAuthStore } from '../../store/authStore'

const PUBLIC_LINKS = [
  { to: '/', label: 'Home', id: 'nav-home' },
] as const

const PROTECTED_LINKS = [
  { to: '/dashboard', label: 'Dashboard', id: 'nav-dashboard' },
  { to: '/repositories', label: 'Repositories', id: 'nav-repos' },
] as const

/**
 * Primary navigation — shows protected links only when authenticated.
 */
export default function Nav() {
  const { isAuthenticated } = useAuthStore()

  const links = isAuthenticated
    ? [...PUBLIC_LINKS, ...PROTECTED_LINKS]
    : PUBLIC_LINKS

  return (
    <nav aria-label="Primary navigation">
      <ul className="flex items-center gap-1">
        {links.map(({ to, label, id }) => (
          <li key={to}>
            <NavLink
              to={to}
              id={id}
              end={to === '/'}
              className={({ isActive }) =>
                [
                  'px-3 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-all duration-150',
                  isActive
                    ? 'bg-white/[0.08] text-white border border-white/10 shadow-subtle'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]',
                ].join(' ')
              }
            >
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
