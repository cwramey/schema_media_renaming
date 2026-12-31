import { useEffect } from 'react';
import { Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { FlaskConical, ShieldAlert } from 'lucide-react';
import { useAuthStatus } from '@/api/hooks';
import { useLiveUpdates } from '@/api/ws';
import { ImportDrawer } from '@/features/import/ImportDrawer';
import { ErrorBoundary } from './ErrorBoundary';
import { preloadRoutes } from './preload';
import { SideMenu } from './SideMenu';

function Banners() {
  const { data } = useAuthStatus();
  if (!data) return null;
  return (
    <>
      {!data.auth_enabled && (
        <div className="flex items-center gap-2.5 bg-tint-warning px-4 py-2 text-sm text-warning nav:px-[52px]" role="note">
          <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden />
          <span>Sign-in is turned off (SCHEMA_AUTH=disabled). Anyone on this network can rename and move files.</span>
        </div>
      )}
      {data.demo && (
        <div className="flex items-center gap-2.5 bg-tint-accent px-4 py-2 text-sm text-accent nav:px-[52px]" role="note">
          <FlaskConical className="h-4 w-4 shrink-0" aria-hidden />
          <span>This is a demo with made-up films and shows. Nothing outside the demo folders is touched.</span>
        </div>
      )}
    </>
  );
}

/** The menu (Home, History, Compare, Settings, Add files, service status) beside a scrolling page. */
export function AppShell() {
  const { data } = useAuthStatus();
  const { pathname } = useLocation();
  const [params, setParams] = useSearchParams();
  useLiveUpdates(!!data && (!data.auth_enabled || data.authenticated));

  // Warm the lazily loaded pages once the shell is idle, so route changes render at once.
  useEffect(() => preloadRoutes(), []);

  // The import drawer lives in the URL (`?import=1`), so `/import` and links can open it.
  const importOpen = params.get('import') === '1';
  const openImport = () => {
    const next = new URLSearchParams(params);
    next.set('import', '1');
    setParams(next);
  };
  const closeImport = () => {
    const next = new URLSearchParams(params);
    next.delete('import');
    setParams(next, { replace: true });
  };

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-ink-950 nav:flex-row">
      <a
        href="#main"
        className="sr-only z-[300] rounded-md bg-ink-850 px-3 py-2 focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
        onClick={(e) => {
          // The hash belongs to Settings (its topic), so move focus instead of changing the address.
          e.preventDefault();
          document.getElementById('main')?.focus();
        }}
      >
        Skip to content
      </a>
      <SideMenu onAddFiles={openImport} />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Banners />
        {/* Keyed by path: every page starts at the top, and job 2 doesn't open with job 1's mode,
            filters and selection (Import from an open job goes straight to the new one). */}
        <main
          key={pathname}
          id="main"
          tabIndex={-1}
          className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden outline-none"
        >
          <ErrorBoundary>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>
      <ImportDrawer open={importOpen} onClose={closeImport} />
    </div>
  );
}
