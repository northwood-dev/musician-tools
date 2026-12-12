import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useEffect, useRef, useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { prefersDarkMode } from '../utils/theme';
import { Panel } from './Panel';
import { ICON_BUTTON_RAISED_ROUND } from './iconButton';
import { cn } from '../utils/cn';

// Single source of truth for the main nav links, mapped for both the desktop bar
// and the mobile menu. Account items (Profile, Sign out) live in the account
// dropdown on desktop / the account section of the mobile menu, not here.
const navLinks: { to: string; label: string }[] = [
  { to: '/songs', label: 'Songlist' },
  { to: '/catalog', label: 'Catalog' },
  { to: '/my-heatmap', label: 'Heatmap' },
  { to: '/my-sessions', label: 'Sessions' },
  { to: '/my-playlists', label: 'Playlists' },
  { to: '/my-topics', label: 'Topics' },
  { to: '/my-instruments', label: 'Instruments' },
];

// The rows of the bar's menus. Its menu, theme and account buttons are the raised round icon
// button (iconButton.ts).
const MENU_ITEM = 'block px-inside-lg py-inside-sm text-sm text-text-muted hover:bg-surface-hover hover:text-accent-text motion-safe:transition-colors';
const MOBILE_ITEM = 'rounded-sm px-inside-md py-inside-md text-text-muted hover:bg-surface-hover hover:text-accent-text font-medium motion-safe:transition-colors';

function Header() {
  const { isAuthenticated, logout, user } = useAuth();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(prefersDarkMode);

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    localStorage.setItem('darkMode', darkMode.toString());
  }, [darkMode]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (event: MediaQueryListEvent) => {
      const saved = localStorage.getItem('darkMode');
      if (saved === null) {
        setDarkMode(event.matches);
      }
    };
    media.addEventListener('change', handler);
    return () => media.removeEventListener('change', handler);
  }, []);

  const mobileMenuRef = useRef<HTMLDivElement>(null);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    // The ☰ menu is a Radix Popover like the panels (#316, #308): an outside press and Escape
    // close it (Radix spends that Escape, so the page shortcuts on window don't act on it, #187)
    // and focus goes back to ☰. It is anchored to the whole header, not to ☰, so it opens right
    // under it, as wide as it. A disclosure, not an ARIA menu (#145).
    <Popover.Root open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
      <Popover.Anchor asChild>
        <header className="sticky top-0 z-40 glass-effect border-b border-border">
          <div className="max-w-7xl mx-auto px-gutter">
            <div className="flex items-center justify-between h-header">
              {/* Left: hamburger (mobile, authenticated) + logo */}
              <div className="flex items-center gap-between-sm">
                {isAuthenticated && (
                  // A disclosure button (#149): no aria-haspopup (Radix's trigger would say "dialog").
                  <Popover.Trigger asChild aria-haspopup={undefined}>
                    <button
                      type="button"
                      className={cn(ICON_BUTTON_RAISED_ROUND, 'lg:hidden')}
                      aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                      aria-expanded={mobileMenuOpen}
                      aria-controls="mobile-nav"
                    >
                      <span className="text-lg">{mobileMenuOpen ? '✕' : '☰'}</span>
                    </button>
                  </Popover.Trigger>
                )}
                <Link to="/" className="flex items-center gap-between-sm group">
                  <div className="w-8 h-8 rounded-sm bg-linear-to-br from-brand-mark-from to-brand-mark-to flex items-center justify-center">
                    <span className="text-text-on-accent font-semibold text-lg">♪</span>
                  </div>
                  {/* Keep the title visible down to ~360px (all common phones); only the
                      very narrowest screens fall back to the ♪ icon alone */}
                  <span className="text-xl font-semibold text-gradient hidden min-[360px]:block whitespace-nowrap">
                    Musician Tools
                  </span>
                </Link>

                {/* Navigation (desktop ≥ lg) — flush left, with breathing room after the title */}
                <nav className="hidden lg:flex items-center gap-between-xl ml-between-xl">
                  {isAuthenticated && navLinks.map(link => (
                    <Link
                      key={link.to}
                      to={link.to}
                      className="text-text-muted hover:text-accent-text font-medium motion-safe:transition-colors"
                    >
                      {link.label}
                    </Link>
                  ))}
                </nav>
              </div>

              {/* Right side actions */}
              <div className="flex items-center gap-between-lg">
                <button
                  type="button"
                  onClick={() => setDarkMode(!darkMode)}
                  className={ICON_BUTTON_RAISED_ROUND}
                  title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                >
                  {darkMode ? (
                    <span className="text-lg">☀️</span>
                  ) : (
                    <span className="text-lg">🌙</span>
                  )}
                </button>
                {/* Account dropdown (desktop ≥ lg): Profile + Sign out. On mobile these
                   live in the hamburger menu instead, so this is lg-only. Signed-out
                   visitors get no header CTAs — Sign in / Create account live on the
                   HomePage instead, to keep the mobile header from overflowing. */}
                {isAuthenticated && (
                  <div className="hidden lg:block">
                    <Panel
                      open={accountMenuOpen}
                      onOpenChange={setAccountMenuOpen}
                      size="sm"
                      trigger={
                        <button type="button" className={ICON_BUTTON_RAISED_ROUND} aria-label="Account menu">
                          <span className="text-lg" aria-hidden="true">👤</span>
                      </button>
                      }
                    >
                      {user?.isCurator && (
                        <Link
                          to="/catalog/manage"
                          onClick={() => setAccountMenuOpen(false)}
                          className={MENU_ITEM}
                        >
                          Curate
                        </Link>
                      )}
                      <Link
                        to="/profile"
                        onClick={() => setAccountMenuOpen(false)}
                        className={MENU_ITEM}
                      >
                        Profile
                      </Link>
                      <button
                        type="button"
                        onClick={() => { setAccountMenuOpen(false); handleLogout(); }}
                        className={cn(MENU_ITEM, 'w-full text-left')}
                      >
                        Sign out
                      </button>
                    </Panel>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>
      </Popover.Anchor>

      {/* Navigation (mobile dropdown): portalled, so out of the header's glass containing block;
          it takes the header's glass and borders back, its top edge being the header's bottom
          border, as when it opened inside the header. */}
      {isAuthenticated && (
        <Popover.Portal>
          <Popover.Content
            id="mobile-nav"
            ref={mobileMenuRef}
            side="bottom"
            align="start"
            sideOffset={0}
            // Focus lands on the menu itself, as in the Panel brick: drawn at the end of the page,
            // Tab from ☰ would never reach it.
            onOpenAutoFocus={event => { event.preventDefault(); mobileMenuRef.current?.focus(); }}
            className="lg:hidden z-40 w-popover-anchor glass-effect border-t-0 border-border outline-hidden"
          >
            <nav>
              <div className="max-w-7xl mx-auto px-inside-sm sm:px-inside-lg py-inside-sm flex flex-col">
                {navLinks.map(link => (
                  <Link
                    key={link.to}
                    to={link.to}
                    onClick={() => setMobileMenuOpen(false)}
                    className={MOBILE_ITEM}
                  >
                    {link.label}
                  </Link>
                ))}
                {/* Account section (Profile + Sign out) — on mobile these live in the
                    menu since the desktop account dropdown is hidden below lg. */}
                <div className="mt-between-xs pt-inside-xs border-t border-border">
                  {user?.isCurator && (
                    <Link
                      to="/catalog/manage"
                      onClick={() => setMobileMenuOpen(false)}
                      className={cn(MOBILE_ITEM, 'block')}
                    >
                      Curate
                    </Link>
                  )}
                  <Link
                    to="/profile"
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(MOBILE_ITEM, 'block')}
                  >
                    Profile
                  </Link>
                  <button
                    type="button"
                    onClick={() => { setMobileMenuOpen(false); handleLogout(); }}
                    className={cn(MOBILE_ITEM, 'w-full text-left')}
                  >
                    Sign out
                  </button>
                </div>
              </div>
            </nav>
          </Popover.Content>
        </Popover.Portal>
      )}
    </Popover.Root>
  );
}

export default Header;
