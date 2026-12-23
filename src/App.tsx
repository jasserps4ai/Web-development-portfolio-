import { useEffect, useState } from 'react';
import { LogOut, Menu, X } from 'lucide-react';
import { APP_REGISTRY, type AppId } from './shared/catalog';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthModal } from './components/AuthModal';
import { InteractivePortfolioHub } from './components/InteractivePortfolioHub';
import { ElectrovaApp } from './apps/ElectrovaApp';
import { BookifyApp } from './apps/BookifyApp';
import { NexoraApp } from './apps/NexoraApp';
import { CareerlyApp } from './apps/CareerlyApp';
import { BiteApp } from './apps/BiteApp';
import { SecurityDashboard } from './apps/SecurityDashboard';

type RouteView = 'hub' | AppId;
type WorkspaceTab = 'explore' | 'dashboard' | 'admin' | 'security';

function SuiteShell() {
  const { user, role, isAdmin, openAuthModal, logout } = useAuth();
  const [view, setView] = useState<RouteView>('hub');
  const [tab, setTab] = useState<WorkspaceTab>('explore');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeAppMeta = view === 'hub' ? null : APP_REGISTRY.find((a) => a.id === view) ?? null;

  useEffect(() => {
    document.documentElement.setAttribute('data-app', view);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [view]);

  const navigateApp = (next: RouteView, nextTab: WorkspaceTab = 'explore') => {
    setView(next);
    setTab(nextTab);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--surface-canvas)] text-slate-100 ambient-mesh">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 h-16 px-4 sm:px-8 flex items-center justify-between gap-8 border-b border-white/10 bg-[var(--surface-canvas)]/85 backdrop-blur-xl">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => navigateApp('hub')}
          className="text-lg font-bold tracking-tight font-display text-white hover:text-[var(--app-accent)] transition-colors whitespace-nowrap shrink-0 accent-ring rounded"
        >
          Aetherium
        </button>

        {/* Zone 2: 5 concise single-line nav links */}
        <nav aria-label="Applications" className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-400">
          {APP_REGISTRY.map((app) => {
            const active = view === app.id;
            return (
              <button
                key={app.id}
                type="button"
                onClick={() => navigateApp(app.id, 'explore')}
                className={`relative py-1 transition-colors whitespace-nowrap shrink-0 accent-ring rounded ${
                  active ? 'text-white' : 'hover:text-white'
                }`}
              >
                {app.name}
                {active && (
                  <span className="absolute left-0 right-0 -bottom-[19px] h-0.5 bg-[var(--app-accent)]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          {user ? (
            <button
              type="button"
              onClick={() => logout()}
              className="hidden sm:inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-white/15 text-xs font-medium text-slate-200 hover:bg-white/5 transition-colors whitespace-nowrap shrink-0 accent-ring"
              title={`Signed in as ${user.displayName || user.email} (${role})`}
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={openAuthModal}
              className="hidden sm:inline-flex px-4 py-2 rounded-lg bg-[var(--app-accent)] text-slate-950 text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 accent-ring"
            >
              Sign In
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            className="md:hidden p-2 rounded-lg border border-white/15 text-slate-200 hover:bg-white/5"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Mobile navigation drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-b border-white/10 bg-[var(--surface-canvas)] px-4 py-4 space-y-2">
          {APP_REGISTRY.map((app) => (
            <button
              key={app.id}
              type="button"
              onClick={() => navigateApp(app.id, 'explore')}
              className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium ${
                view === app.id ? 'bg-white/10 text-white' : 'text-slate-300'
              }`}
            >
              {app.name} — <span className="text-slate-500 font-normal">{app.domainLabel}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => navigateApp('electrova', 'security')}
            className="w-full text-left px-3 py-2.5 rounded-lg text-sm text-cyan-300"
          >
            Security Console
          </button>
          <div className="pt-2 border-t border-white/10">
            {user ? (
              <button type="button" onClick={() => logout()} className="w-full py-2.5 rounded-lg border border-white/15 text-sm text-white">
                Sign Out ({role})
              </button>
            ) : (
              <button type="button" onClick={() => { setMobileMenuOpen(false); openAuthModal(); }} className="w-full py-2.5 rounded-lg bg-[var(--app-accent)] text-slate-950 text-sm font-medium">
                Sign In
              </button>
            )}
          </div>
        </div>
      )}

      <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-8 py-8 sm:py-10">
        {view === 'hub' ? (
          <InteractivePortfolioHub
            onLaunchApp={(id) => navigateApp(id, 'explore')}
            onOpenSecurity={() => navigateApp('electrova', 'security')}
          />
        ) : (
          <div className="space-y-8">
            {/* Workspace Toolbar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-white/10">
              <div className="flex items-center gap-3 text-sm">
                <button type="button" onClick={() => navigateApp('hub')} className="text-slate-400 hover:text-white transition-colors">
                  Suite
                </button>
                <span className="text-slate-600">/</span>
                <span className="font-semibold text-white">{activeAppMeta?.name}</span>
                <span className="text-slate-600">·</span>
                <span className="text-xs text-slate-400">{activeAppMeta?.domainLabel}</span>
              </div>

              <div className="flex items-center gap-1 p-1 bg-white/[0.04] rounded-lg overflow-x-auto">
                {(
                  [
                    { id: 'explore', label: 'Storefront' },
                    { id: 'dashboard', label: 'My Account' },
                    { id: 'admin', label: isAdmin ? 'Admin' : 'Admin (Locked)' },
                    { id: 'security', label: 'Security' },
                  ] as { id: WorkspaceTab; label: string }[]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      tab === item.id
                        ? 'bg-[var(--app-accent)] text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {tab === 'security' ? (
              <SecurityDashboard />
            ) : (
              <>
                {view === 'electrova' && <ElectrovaApp activeTab={tab} />}
                {view === 'bookify' && <BookifyApp activeTab={tab} />}
                {view === 'nexora' && <NexoraApp activeTab={tab} />}
                {view === 'careerly' && <CareerlyApp activeTab={tab} />}
                {view === 'bite' && <BiteApp activeTab={tab} />}
              </>
            )}
          </div>
        )}
      </main>

      <footer className="border-t border-white/10 py-6 px-4 sm:px-8 text-xs text-slate-500">
        <div className="max-w-[1360px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <span>Aetherium Suite · Simulated Payments Only</span>
          <div className="flex items-center gap-5">
            <button type="button" onClick={() => navigateApp('electrova', 'security')} className="hover:text-slate-300 transition-colors">
              Security Console
            </button>
            <span>Role: <strong className="text-slate-300 capitalize">{user ? role : 'guest'}</strong></span>
          </div>
        </div>
      </footer>

      <AuthModal />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <SuiteShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
