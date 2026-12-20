import { Suspense, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

const navClass = ({ isActive }) =>
  `rounded-lg px-3 py-2 text-sm font-medium no-underline transition ${
    isActive
      ? 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-400/30'
      : 'text-slate-300 hover:bg-white/5 hover:text-white'
  }`;

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const displayName = user?.fullName?.trim() || user?.name?.trim() || 'User';

  return (
    <div className="flex min-h-screen flex-col">
      <header className="ss-nav sticky top-0 z-30 border-b border-white/10 bg-[#16263f]/95 text-white shadow-[0_8px_28px_rgba(25,35,59,0.12)] backdrop-blur">
        <div className="relative mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 xl:flex-nowrap xl:px-8">
          <Link to="/" className="order-1 inline-flex items-center gap-2.5 text-lg font-extrabold text-white no-underline xl:mr-3">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-[#e8a500] text-sm font-bold text-[#19233b]" aria-hidden="true">S</span>
            <span className="font-display tracking-tight">SkillSwap</span>
          </Link>

          <div className="order-2 flex items-center gap-2 xl:order-3">
            {user && (
              <div className="hidden items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-white sm:inline-flex">
                <span>{user.wallet?.available ?? 0} Tokens</span>
                {(user.wallet?.locked ?? 0) > 0 && <span className="text-[#a9e3d8]">({user.wallet.locked} locked)</span>}
              </div>
            )}
            {user ? (
              <button
                type="button"
                onClick={() => { logout(); navigate('/'); setMobileMenuOpen(false); }}
                className="ss-btn-ghost px-3 py-1.5 text-xs"
              >
                Log out
              </button>
            ) : (
              <>
                <Link to="/login" className="hidden rounded-lg border border-white/20 px-3 py-2 text-sm font-semibold text-white no-underline transition hover:bg-white/10 xl:inline-flex">Log in</Link>
                <Link to="/register" className="rounded-lg bg-[#e8a500] px-3 py-2 text-sm font-bold text-[#19233b] no-underline transition hover:bg-[#f4b51b]">Sign up</Link>
              </>
            )}
            <button
              type="button"
              className="rounded-lg border border-white/25 px-3 py-2 text-sm font-semibold text-white transition hover:bg-white/10 xl:hidden"
              aria-expanded={mobileMenuOpen}
              aria-controls="main-navigation"
              onClick={() => setMobileMenuOpen((open) => !open)}
            >
              {mobileMenuOpen ? 'Close' : 'Menu'}
            </button>
            {user && (
              <Link
                to="/profile"
                aria-label={`Your profile (${displayName})`}
                title={displayName}
                className="grid h-9 w-9 flex-none place-items-center rounded-full border border-white/30 bg-[#e6f5f1] text-sm font-bold text-[#0a6b61] no-underline shadow-sm transition hover:bg-white hover:ring-2 hover:ring-[#a9e3d8]"
              >
                {displayName.charAt(0).toUpperCase()}
              </Link>
            )}
          </div>

          <nav
            id="main-navigation"
            className={`${mobileMenuOpen ? 'block' : 'hidden'} absolute left-0 right-0 top-full z-40 order-3 border-t border-white/10 bg-[#16263f] p-3 shadow-xl xl:static xl:order-2 xl:block xl:border-0 xl:bg-transparent xl:p-0 xl:shadow-none`}
            aria-label="Main"
            onClick={(event) => {
              if (event.target.closest('a')) setMobileMenuOpen(false);
            }}
          >
            <div className="flex flex-col gap-1 xl:flex-row xl:flex-wrap xl:items-center">
            {user && (
              <>
                <NavLink to="/projects" className={navClass}>Learning Tracks</NavLink>
                <NavLink to="/skill-exchange" className={navClass}>Skill Exchange</NavLink>
                <NavLink to="/dashboard" className={navClass}>Dashboard</NavLink>
                <NavLink to="/shop" className={navClass}>Token Shop</NavLink>
                <NavLink to="/profile" className={navClass}>Profile</NavLink>
                {user.role === 'ADMIN' && (
                  <NavLink to="/admin" className={navClass}>Admin Queue</NavLink>
                )}
              </>
            )}
            {!user && <Link to="/login" className={`${navClass({ isActive: false })} xl:hidden`}>Log in</Link>}
            <NavLink to="/contact" className={navClass}>Contact</NavLink>
            </div>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-7 sm:px-6 sm:py-10 lg:px-8">
        <Suspense fallback={<div className="ss-card text-sm text-[#667085]" role="status">Loading page...</div>}>
          <Outlet />
        </Suspense>
      </main>

      <footer className="border-t border-[#dde2ea] bg-[#f5f7fa] py-5 text-xs text-[#5b667a]">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
          <span>&copy; {new Date().getFullYear()} SkillSwap — Bahria University SEL-311 Software Construction</span>
          <span>PostgreSQL double-entry ledger · Virtual non-cash Skill Tokens</span>
        </div>
      </footer>
    </div>
  );
}
