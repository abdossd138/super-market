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

const LEGACY_STORE_NAMES = ['تيصما عبده', 'TeSma Abdo', 'by 3bdo', 'زست ماركت', 'Zest Market'];

function sanitizePayload(payload: PublicStorePayload): PublicStorePayload {
  if (!payload || !payload.settings) return payload;
  const s = payload.settings;
  const isLegacy =
    !s.storeName ||
    LEGACY_STORE_NAMES.includes(s.storeName) ||
    (s.storeNameEn && LEGACY_STORE_NAMES.includes(s.storeNameEn));
  if (isLegacy) {
    return {
      ...payload,
      settings: {
        ...s,
        storeName: 'عبده',
        storeNameEn: 'Abdo',
        footerNote: 'عبده — من صنع عبده',
        footerNoteEn: 'Abdo — Created by Abdo',
      },
    };
  }
  return payload;
}

function AppContent() {
  const [route, setRoute] = useState<RouteView>(readRouteFromPath);
  const [storeData, setStoreData] = useState<PublicStorePayload>(() => sanitizePayload(readHydratedInitialStore()));
  const [asyncError, setAsyncError] = useState<Error | null>(null);

  const [adminToken, setAdminToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem('zest_admin_token_v1');
    } catch {
      return null;
    }
  });
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);

  useEffect(() => {
    try {
      const keys = ['zest_store_delta_v1', 'store_delta', 'zest_store_settings'];
      for (const k of keys) {
        const item = localStorage.getItem(k);
        if (item && (item.includes('تيصما عبده') || item.includes('TeSma Abdo') || item.includes('by 3bdo'))) {
          localStorage.removeItem(k);
        }
      }
    } catch {
      // Ignore storage error
    }
  }, []);

  useEffect(() => {
    if (!asyncError) return;
    const t = window.setTimeout(() => setAsyncError(null), 6000);
    return () => window.clearTimeout(t);
  }, [asyncError]);

  useEffect(() => {
    try {
      if (adminToken) {
        localStorage.setItem('zest_admin_token_v1', adminToken);
      } else {
        localStorage.removeItem('zest_admin_token_v1');
      }
    } catch {
      // Ignore storage error
    }
  }, [adminToken]);

  // Real-time public store hydration
  useEffect(() => {
    const unsub = subscribeToPublicStore(
      (payload) => {
        if (payload && payload.settings) {
          const sanitized = sanitizePayload(payload);
          setStoreData(sanitized);
          document.title = sanitized.settings.storeName;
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
        bulkUpsert?: Product[];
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
        const nextPickups = patch.pickupLocations ?? prev.pickupLocations;
        const rawPromoCodes = patch.promoCodes ?? prev.promoCodes ?? [];
        const nextPromoCodes = rawPromoCodes.filter((p) => p.active && p.publicVisible !== false);
        const nextActiveTheme =
          patch.activeTheme ??
          nextThemes.find((t) => t.id === nextSettings.activeThemeId) ??
          prev.activeTheme;
        const merged: PublicStorePayload = sanitizePayload({
          settings: nextSettings,
          activeTheme: nextActiveTheme,
          themes: nextThemes,
          categories: nextCategories,
          products: nextProducts,
          deliveryZones: nextZones,
          pickupLocations: nextPickups,
          promoCodes: nextPromoCodes,
        });
        document.title = merged.settings.storeName;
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

  const errorBanner = asyncError ? (
    <div
      role="alert"
      dir="rtl"
      className="fixed bottom-4 left-4 z-[90] max-w-sm rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-900 shadow-lg flex items-center justify-between gap-3"
    >
      <span>حدث خطأ في الاتصال: {asyncError.message}</span>
      <button
        type="button"
        onClick={() => setAsyncError(null)}
        className="shrink-0 rounded-lg px-2 py-1 text-[11px] font-bold bg-rose-100 hover:bg-rose-200 text-rose-900"
      >
        إغلاق
      </button>
    </div>
  ) : null;

  if (route === 'admin') {
    if (!adminToken) {
      return (
        <>
          <AdminAuthGate
            needsSetup={needsAdminSetup}
            onAuthenticated={(token) => {
              setNeedsAdminSetup(false);
              setAdminToken(token);
            }}
            onBackToStore={() => navigate('store')}
          />
          {errorBanner}
        </>
      );
    }

    return (
      <>
        <AdminDashboard
          authToken={adminToken}
          initialData={storeData}
          onLogout={handleLogout}
          onBackToStore={handleExitAdmin}
          onSyncStoreData={handleSyncStoreData}
          onAsyncError={setAsyncError}
        />
        {errorBanner}
      </>
    );
  }

  return (
    <>
      <Storefront data={storeData} onNavigateAdmin={() => navigate('admin')} />
      {errorBanner}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
