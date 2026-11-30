import { useCallback, useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Storefront } from './components/Storefront';
import { AdminAuthGate } from './components/admin/AdminAuthGate';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { subscribeToPublicStore } from './services/firestoreStore';
import { BUILTIN_THEMES, DEFAULT_DATABASE } from '../server/defaultData';
import type { PublicStorePayload } from './types/store';

type RouteView = 'store' | 'admin';

function readRouteFromPath(): RouteView {
  return window.location.pathname.startsWith('/admin') ? 'admin' : 'store';
}

function AppContent() {
  const [route, setRoute] = useState<RouteView>(readRouteFromPath);
  const [storeData, setStoreData] = useState<PublicStorePayload>(() => {
    const settings = DEFAULT_DATABASE.settings;
    const themes = BUILTIN_THEMES;
    const activeTheme = themes.find((t) => t.id === settings.activeThemeId) || themes[0];
    return {
      settings,
      activeTheme,
      themes,
      categories: DEFAULT_DATABASE.categories,
      products: DEFAULT_DATABASE.products,
      deliveryZones: DEFAULT_DATABASE.deliveryZones,
    };
  });
  const [_asyncError, setAsyncError] = useState<Error | null>(null);

  // Admin passcode token held strictly in React memory (never localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [checkingAdmin, setCheckingAdmin] = useState(false);

  // Real-time global Firestore subscription across all users & refreshes
  useEffect(() => {
    const unsub = subscribeToPublicStore(
      (payload) => {
        if (payload && payload.settings) {
          setStoreData(payload);
          document.title = `${payload.settings.storeName} — سوبر ماركت دليفري`;
        }
      },
      (err) => {
        // Silently log error without throwing or breaking UI
        console.warn('Store sync notice:', err);
      }
    );
    return () => unsub();
  }, []);

  const refreshLocalFallback = useCallback(async () => {
    try {
      const res = await fetch('/api/store');
      if (res.ok) {
        const json = (await res.json()) as PublicStorePayload;
        setStoreData(json);
      }
    } catch {
      // Firestore onSnapshot handles fallback updates
    }
  }, []);

  const checkAdminStatus = useCallback(async (token: string | null) => {
    setCheckingAdmin(true);
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      const res = await fetch('/api/admin/status', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: controller.signal,
      }).catch(() => null);
      clearTimeout(timer);
      if (res && res.ok) {
        const json = await res.json().catch(() => null);
        if (json) {
          setNeedsAdminSetup(Boolean(json.needsSetup));
          if (!json.authenticated && token) {
            setAdminToken(null);
          }
        }
      }
    } finally {
      setCheckingAdmin(false);
    }
  }, []);

  const revokeToken = useCallback((token: string | null) => {
    if (token) {
      fetch('/api/admin/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => undefined);
    }
    setAdminToken(null);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const next = readRouteFromPath();
      if (next === 'store') {
        setAdminToken((prev) => {
          if (prev) {
            fetch('/api/admin/logout', {
              method: 'POST',
              headers: { Authorization: `Bearer ${prev}` },
            }).catch(() => undefined);
          }
          return null;
        });
        void refreshLocalFallback();
      }
      setRoute(next);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [refreshLocalFallback]);

  useEffect(() => {
    if (route === 'admin' && !adminToken) {
      checkAdminStatus(null);
    }
  }, [route, adminToken, checkAdminStatus]);

  const navigate = (target: RouteView) => {
    const nextPath = target === 'admin' ? '/admin' : '/';
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    if (target === 'store') {
      revokeToken(adminToken);
      void refreshLocalFallback();
    }
    setRoute(target);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleExitAdmin = async () => {
    revokeToken(adminToken);
    await refreshLocalFallback();
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
    setRoute('store');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleLogout = async () => {
    revokeToken(adminToken);
    checkAdminStatus(null);
  };

  if (route === 'admin') {
    if (!adminToken) {
      return (
        <AdminAuthGate
          needsSetup={needsAdminSetup}
          onAuthenticated={(token) => {
            setNeedsAdminSetup(false);
            setAdminToken(token);
          }}
          onBackToStore={() => navigate('store')}
        />
      );
    }

    return (
      <AdminDashboard
        authToken={adminToken}
        initialData={storeData}
        onLogout={handleLogout}
        onBackToStore={handleExitAdmin}
        onStoreUpdated={refreshLocalFallback}
        onAsyncError={setAsyncError}
      />
    );
  }

  return <Storefront data={storeData} onNavigateAdmin={() => navigate('admin')} />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
