import { useCallback, useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Storefront } from './components/Storefront';
import { AdminAuthGate } from './components/admin/AdminAuthGate';
import { AdminDashboard } from './components/admin/AdminDashboard';
import {
  persistLocalStoreDelta,
  readHydratedInitialStore,
  subscribeToPublicStore,
} from './services/firestoreStore';
import type { Product, PublicStorePayload } from './types/store';

type RouteView = 'store' | 'admin';

function readRouteFromPath(): RouteView {
  return window.location.pathname.startsWith('/admin') ? 'admin' : 'store';
}

function AppContent() {
  const [route, setRoute] = useState<RouteView>(readRouteFromPath);
  const [storeData, setStoreData] = useState<PublicStorePayload>(() => readHydratedInitialStore());
  const [_asyncError, setAsyncError] = useState<Error | null>(null);

  // Admin passcode token held strictly in React memory (never localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);

  // Real-time public store hydration
  useEffect(() => {
    const unsub = subscribeToPublicStore(
      (payload) => {
        if (payload && payload.settings) {
          setStoreData(payload);
          document.title = `${payload.settings.storeName} — سوبر ماركت دليفري`;
        }
      },
      (err) => {
        console.warn('Store sync notice:', err);
      }
    );
    return () => unsub();
  }, []);

  const handleSyncStoreData = useCallback(
    (
      patch: Partial<PublicStorePayload>,
      productAction?: {
        upsert?: Product;
        deleteId?: string;
        clearAll?: boolean;
        restoreAll?: boolean;
      }
    ) => {
      setStoreData((prev) => {
        const nextSettings = patch.settings ?? prev.settings;
        const nextThemes = patch.themes ?? prev.themes;
        const nextCategories = patch.categories ?? prev.categories;
        const nextProducts = patch.products ?? prev.products;
        const nextZones = patch.deliveryZones ?? prev.deliveryZones;
        const nextActiveTheme =
          patch.activeTheme ??
          nextThemes.find((t) => t.id === nextSettings.activeThemeId) ??
          prev.activeTheme;
        const merged: PublicStorePayload = {
          settings: nextSettings,
          activeTheme: nextActiveTheme,
          themes: nextThemes,
          categories: nextCategories,
          products: nextProducts,
          deliveryZones: nextZones,
        };
        document.title = `${merged.settings.storeName} — سوبر ماركت دليفري`;
        persistLocalStoreDelta(merged, productAction);
        return merged;
      });
    },
    []
  );

  const checkAdminStatus = useCallback(async (token: string | null) => {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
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
    } catch {
      // Non-blocking status check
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
      }
      setRoute(next);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (route === 'admin' && !adminToken) {
      void checkAdminStatus(null);
    }
  }, [route, adminToken, checkAdminStatus]);

  const navigate = (target: RouteView) => {
    const nextPath = target === 'admin' ? '/admin' : '/';
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    if (target === 'store') {
      revokeToken(adminToken);
    }
    setRoute(target);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleExitAdmin = () => {
    revokeToken(adminToken);
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
    setRoute('store');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleLogout = async () => {
    revokeToken(adminToken);
    void checkAdminStatus(null);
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
        onSyncStoreData={handleSyncStoreData}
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
