import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AnimatedCounter, AnimatedProgressBar, ScrollRevealCard, useBidirectionalScroll } from './KineticPrimitives';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Copy,
  Globe,
  Heart,
  Home,
  Lock,
  MapPin,
  Menu,
  MessageCircle,
  Minus,
  Moon,
  Package,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Sun,
  Tag,
  Truck,
  X,
} from 'lucide-react';
import type { AppLang, Order, OrderItem, Product, PublicStorePayload, RadiusStyle } from '../types/store';
import { getStoreCopy, pickText } from '../utils/i18n';
import { buildWhatsAppUrl } from '../utils/whatsapp';
import { CartDrawer, type CartEntry } from './CartDrawer';
import { CategoryIcon } from './CategoryIcon';
import { MobileStorefront } from './MobileStorefront';
import { ProductModal } from './ProductModal';
import { ProductVisual } from './ProductVisual';
import { StoreLogo } from './StoreLogo';
import { AiAssistantWidget } from './AiAssistantWidget';

interface StorefrontProps {
  data: PublicStorePayload;
  onNavigateAdmin: () => void;
}

type DesktopView = 'home' | 'products' | 'delivery';

const RADIUS_MAP: Record<RadiusStyle, { sm: string; lg: string }> = {
  sharp: { sm: '4px', lg: '6px' },
  modern: { sm: '12px', lg: '18px' },
  soft: { sm: '20px', lg: '28px' },
};

const CART_STORAGE_KEY = 'zest_cart_v1';
const FAVORITES_STORAGE_KEY = 'zest_favorites_v1';
const RECENT_ORDERS_KEY = 'zest_recent_orders_v1';

export function Storefront({ data, onNavigateAdmin }: StorefrontProps) {
  const { settings, activeTheme, themes, categories, products, deliveryZones, pickupLocations = [], promoCodes = [] } = data;

  const [lang, setLang] = useState<AppLang>(settings.defaultLang || 'ar');
  const [modeOverride, setModeOverride] = useState<'auto' | 'dark' | 'light'>('auto');
  const [activeView, setActiveView] = useState<DesktopView>('home');
  const [sideNavOpen, setSideNavOpen] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [mobileTabView, setMobileTabView] = useState('home');

  useEffect(() => {
    setLang(settings.defaultLang || 'ar');
  }, [settings.defaultLang]);

  useEffect(() => {
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
  }, [lang]);

  const effectiveTheme = useMemo(() => {
    if (modeOverride === 'auto') return activeTheme;
    const wantDark = modeOverride === 'dark';
    if (activeTheme.tokens.isDark === wantDark) return activeTheme;
    const matching = themes.find((th) => th.tokens.isDark === wantDark);
    return matching || activeTheme;
  }, [activeTheme, themes, modeOverride]);

  const tokens = effectiveTheme.tokens;
  const radii = RADIUS_MAP[effectiveTheme.radiusStyle] || RADIUS_MAP.modern;
  const glow = effectiveTheme.glowIntensity;
  const t = useMemo(() => getStoreCopy(lang, settings), [lang, settings]);
  const currency = pickText(lang, settings.currency, settings.currencyEn);
  const storeName = pickText(lang, settings.storeName, settings.storeNameEn);

  const [copiedPromo, setCopiedPromo] = useState<string | null>(null);
  const [pendingPromoCode, setPendingPromoCode] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'default' | 'price_asc' | 'price_desc'>('default');
  const [dealsOnly, setDealsOnly] = useState(false);
  const [selectedBrand, setSelectedBrand] = useState<string>('all');
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  const [favorites, setFavorites] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return new Set(parsed.filter((id) => typeof id === 'string'));
      }
    } catch {
      // Ignore storage error
    }
    return new Set();
  });
  const [visibleLimit, setVisibleLimit] = useState(24);

  const [cart, setCart] = useState<CartEntry[]>(() => {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Array<{ productId?: string; quantity?: number }>;
        if (Array.isArray(parsed)) {
          const prodMap = new Map(products.map((p) => [p.id, p]));
          const hydrated: CartEntry[] = [];
          for (const entry of parsed) {
            if (!entry?.productId) continue;
            const liveProd = prodMap.get(entry.productId);
            const qty = Math.max(1, Math.min(99, Math.floor(Number(entry.quantity) || 1)));
            if (liveProd) hydrated.push({ product: liveProd, quantity: qty });
          }
          return hydrated;
        }
      }
    } catch {
      // Ignore storage error
    }
    return [];
  });

  const [recentOrders, setRecentOrders] = useState<Order[]>(() => {
    try {
      const raw = localStorage.getItem(RECENT_ORDERS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed
            .filter((o): o is Order => Boolean(o && typeof o === 'object' && typeof o.id === 'string'))
            .slice(0, 5);
        }
      }
    } catch {
      // Ignore storage error
    }
    return [];
  });

  const [cartOpen, setCartOpen] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);

  useEffect(() => {
    const prodMap = new Map(products.map((p) => [p.id, p]));
    setCart((prev) => {
      let changed = false;
      const next: CartEntry[] = [];
      for (const entry of prev) {
        const live = prodMap.get(entry.product.id);
        if (!live) {
          changed = true;
          continue;
        }
        if (live !== entry.product) {
          changed = true;
          next.push({ product: live, quantity: entry.quantity });
        } else {
          next.push(entry);
        }
      }
      return changed ? next : prev;
    });
  }, [products]);

  useEffect(() => {
    try {
      const slim = cart.map((c) => ({ productId: c.product.id, quantity: c.quantity }));
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(slim));
    } catch {
      // Ignore storage error
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(Array.from(favorites)));
    } catch {
      // Ignore storage error
    }
  }, [favorites]);

  useEffect(() => {
    try {
      localStorage.setItem(RECENT_ORDERS_KEY, JSON.stringify(recentOrders.slice(0, 5)));
    } catch {
      // Ignore storage error
    }
  }, [recentOrders]);

  const {
    smoothProgress,
    scrollDir,
    parallaxSlowY,
    parallaxReverseY,
    heroScale,
  } = useBidirectionalScroll();

  useEffect(() => {
    const onScroll = () => {
      setShowScrollTop(window.scrollY > 420);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const categoryMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) map.set(c.id, pickText(lang, c.name, c.nameEn));
    return map;
  }, [categories, lang]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of products) {
      counts.set(p.categoryId, (counts.get(p.categoryId) || 0) + 1);
    }
    return counts;
  }, [products]);

  const searchIndex = useMemo(() => {
    const idx = new Map<string, string>();
    for (const p of products) {
      idx.set(
        p.id,
        `${p.name} ${p.nameEn} ${p.brand || ''} ${p.brandEn || ''} ${p.description} ${p.descriptionEn}`.toLowerCase()
      );
    }
    return idx;
  }, [products]);

  const availableBrands = useMemo(() => {
    const brandSet = new Set<string>();
    for (const p of products) {
      if (selectedCategory !== 'all' && p.categoryId !== selectedCategory) continue;
      const b = pickText(lang, p.brand, p.brandEn).trim();
      if (b) brandSet.add(b);
    }
    return Array.from(brandSet).sort((a, b) => a.localeCompare(b));
  }, [products, selectedCategory, lang]);

  useEffect(() => {
    if (selectedBrand !== 'all' && !availableBrands.includes(selectedBrand)) {
      setSelectedBrand('all');
    }
  }, [availableBrands, selectedBrand]);

  useEffect(() => {
    setVisibleLimit(24);
  }, [selectedCategory, searchQuery, showFavoritesOnly, dealsOnly, selectedBrand]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = products.filter((p) => {
      if (showFavoritesOnly && !favorites.has(p.id)) return false;
      if (dealsOnly && !(p.oldPrice && p.oldPrice > p.price)) return false;
      if (selectedCategory !== 'all' && p.categoryId !== selectedCategory) return false;
      if (selectedBrand !== 'all') {
        const b = pickText(lang, p.brand, p.brandEn).trim();
        if (b !== selectedBrand) return false;
      }
      if (!q) return true;
      const indexed = searchIndex.get(p.id) || '';
      return indexed.includes(q) || (categoryMap.get(p.categoryId) || '').toLowerCase().includes(q);
    });

    if (sortBy === 'price_asc') {
      list = [...list].sort((a, b) => a.price - b.price);
    } else if (sortBy === 'price_desc') {
      list = [...list].sort((a, b) => b.price - a.price);
    } else {
      list = [...list].sort((a, b) => Number(b.featured) - Number(a.featured));
    }
    return list;
  }, [products, selectedCategory, searchQuery, sortBy, categoryMap, searchIndex, showFavoritesOnly, favorites, dealsOnly, selectedBrand, lang]);

  const displayedProducts = useMemo(
    () => filteredProducts.slice(0, visibleLimit),
    [filteredProducts, visibleLimit]
  );

  const dealCount = useMemo(
    () => products.filter((p) => typeof p.oldPrice === 'number' && p.oldPrice > p.price).length,
    [products]
  );

  const handleCopyPromoCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedPromo(code);
      setTimeout(() => setCopiedPromo((prev) => (prev === code ? null : prev)), 1800);
    } catch {
      // Ignore clipboard error
    }
  };

  const totalItemsInCart = useMemo(
    () => cart.reduce((sum, entry) => sum + entry.quantity, 0),
    [cart]
  );

  const cartSubtotal = useMemo(
    () => cart.reduce((sum, entry) => sum + entry.product.price * entry.quantity, 0),
    [cart]
  );

  const getCartQuantity = (productId: string) =>
    cart.find((c) => c.product.id === productId)?.quantity || 0;

  const addToCart = (product: Product, quantity = 1) => {
    if (!product.inStock) return;
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === product.id);
      if (existing) {
        return prev.map((c) =>
          c.product.id === product.id
            ? { ...c, quantity: Math.min(99, c.quantity + quantity) }
            : c
        );
      }
      return [...prev, { product, quantity }];
    });
  };

  const updateCartQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.product.id === productId ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0)
    );
  };

  const removeCartItem = (productId: string) => {
    setCart((prev) => prev.filter((c) => c.product.id !== productId));
  };

  const toggleFavorite = (productId: string) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const handleReorderItems = (orderItems: OrderItem[]) => {
    const prodMap = new Map(products.map((p) => [p.id, p]));
    setCart((prev) => {
      const next = [...prev];
      for (const oi of orderItems) {
        const live = prodMap.get(oi.productId);
        if (!live || !live.inStock) continue;
        const idx = next.findIndex((c) => c.product.id === live.id);
        if (idx >= 0) {
          next[idx] = { ...next[idx], quantity: Math.min(99, next[idx].quantity + oi.quantity) };
        } else {
          next.push({ product: live, quantity: Math.min(99, Math.max(1, oi.quantity)) });
        }
      }
      return next;
    });
  };

  const openDesktopProducts = (opts?: { catId?: string; deals?: boolean; favs?: boolean }) => {
    if (opts?.catId !== undefined) setSelectedCategory(opts.catId);
    if (opts?.deals !== undefined) setDealsOnly(opts.deals);
    if (opts?.favs !== undefined) setShowFavoritesOnly(opts.favs);
    setActiveView('products');
    setSideNavOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const switchView = (view: DesktopView) => {
    setActiveView(view);
    setSideNavOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const glowBtn =
    glow === 'neon'
      ? `0 0 22px ${tokens.accent}55`
      : glow === 'subtle'
        ? `0 6px 18px ${tokens.accent}30`
        : 'none';

  const glowCard =
    glow === 'neon'
      ? `0 0 36px -10px ${tokens.accent}26, 0 0 24px -12px ${tokens.accentSecondary}22`
      : glow === 'subtle'
        ? `0 12px 28px -12px rgba(0,0,0,0.12)`
        : 'none';

  const themeVars = {
    '--store-bg': tokens.bg,
    '--store-surface': tokens.surface,
    '--store-surface-alt': tokens.surfaceAlt,
    '--store-ink': tokens.ink,
    '--store-muted': tokens.muted,
    '--store-accent': tokens.accent,
    '--store-accent-secondary': tokens.accentSecondary,
    '--store-accent-ink': tokens.accentInk,
    '--store-border': tokens.border,
    '--store-radius': radii.sm,
    '--store-radius-lg': radii.lg,
    '--store-glow-btn': glowBtn,
    '--store-glow-card': glowCard,
  } as React.CSSProperties;

  const directWhatsAppUrl = buildWhatsAppUrl(
    settings.whatsappNumber,
    lang === 'en'
      ? `Hi ${storeName}, I'd like to ask about delivery and orders.`
      : `أهلاً ${storeName}، عايز أستفسر عن الطلبات والتوصيل.`
  );

  const ArrowIcon = lang === 'ar' ? ArrowLeft : ArrowRight;
  const hasHeroMedia = Boolean(settings.heroImage && settings.heroImage.trim().length > 0);
  const featuredCategories = categories.slice(0, 6);

  return (
    <div
      className="min-h-screen transition-colors duration-200 overflow-x-clip flex flex-col justify-between"
      style={{
        ...themeVars,
        backgroundColor: 'var(--store-bg)',
        color: 'var(--store-ink)',
      }}
    >
      {/* Top Scroll Progress Bar */}
      <motion.div
        aria-hidden="true"
        className="fixed top-0 inset-x-0 h-[3px] z-50 pointer-events-none"
        style={{
          scaleX: smoothProgress,
          transformOrigin: lang === 'ar' ? 'right center' : 'left center',
          background: `linear-gradient(90deg, ${tokens.accent}, ${tokens.accentSecondary}, ${tokens.accent})`,
        }}
      />

      {/* DEDICATED MOBILE DESIGN (< 768px) */}
      <MobileStorefront
        settings={settings}
        activeTheme={effectiveTheme}
        categories={categories}
        filteredProducts={filteredProducts}
        allProducts={products}
        categoryMap={categoryMap}
        deliveryZones={deliveryZones}
        pickupLocations={pickupLocations}
        promoCodes={promoCodes}
        lang={lang}
        isDark={tokens.isDark}
        selectedCategory={selectedCategory}
        searchQuery={searchQuery}
        sortBy={sortBy}
        dealsOnly={dealsOnly}
        selectedBrand={selectedBrand}
        availableBrands={availableBrands}
        showFavoritesOnly={showFavoritesOnly}
        favorites={favorites}
        cart={cart}
        onToggleLang={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
        onToggleDark={() => setModeOverride(tokens.isDark ? 'light' : 'dark')}
        onSelectCategory={setSelectedCategory}
        onSearchChange={setSearchQuery}
        onSortChange={setSortBy}
        onToggleDealsOnly={() => setDealsOnly((v) => !v)}
        onSelectBrand={setSelectedBrand}
        onToggleFavoritesOnly={() => setShowFavoritesOnly((v) => !v)}
        onToggleFavorite={toggleFavorite}
        onQuickView={setQuickViewProduct}
        onAddToCart={(p) => addToCart(p, 1)}
        onUpdateQty={updateCartQty}
        onOpenCart={() => setCartOpen(true)}
        onApplyPromoToCart={(code) => {
          setPendingPromoCode(code);
          setCartOpen(true);
        }}
        onNavigateAdmin={onNavigateAdmin}
        onDrawerOpenChange={setMobileDrawerOpen}
        onTabChange={setMobileTabView}
      />

      {/* DEDICATED DESKTOP DESIGN (>= 768px) */}
      <div className="hidden md:flex md:flex-col md:min-h-screen md:justify-between">
        <div>
          {/* Top Bar: 1 Row, 3 Clean Zones */}
          <header
            className="sticky top-0 z-30 border-b backdrop-blur-md transition-colors duration-200"
            style={{
              backgroundColor: tokens.isDark ? 'rgba(7,8,11,0.88)' : 'rgba(255,255,255,0.9)',
              borderColor: 'var(--store-border)',
            }}
          >
            <div className="max-w-[1280px] mx-auto px-8 h-16 flex items-center justify-between gap-8">
              {/* Zone 1: Side Drawer Trigger + Logo + Brand Wordmark */}
              <div className="flex items-center gap-3 shrink-0">
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.04 }}
                  whileTap={{ scale: 0.94 }}
                  onClick={() => setSideNavOpen(true)}
                  aria-label={t.navCategories}
                  className="w-10 h-10 border flex items-center justify-center cursor-pointer"
                  style={{
                    backgroundColor: 'var(--store-surface)',
                    borderColor: 'var(--store-border)',
                    borderRadius: 'var(--store-radius)',
                  }}
                >
                  <Menu className="w-4 h-4" />
                </motion.button>

                <button
                  type="button"
                  onClick={() => switchView('home')}
                  className="flex items-center gap-3 whitespace-nowrap shrink-0 cursor-pointer"
                  style={{ color: 'var(--store-ink)' }}
                >
                  <StoreLogo
                    logo={settings.storeLogo}
                    name={storeName}
                    accentColor={tokens.accent}
                    accentInk={tokens.accentInk}
                    glow={glow !== 'none'}
                    size="md"
                  />
                  <span className="text-xl font-extrabold font-display tracking-tight">{storeName}</span>
                </button>
              </div>

              {/* Zone 2: Concise Single-Line Top Links (فوق) */}
              <nav className="flex items-center gap-6 text-sm font-semibold">
                <button
                  type="button"
                  onClick={() => switchView('home')}
                  className="relative py-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:opacity-85"
                  style={{
                    color: activeView === 'home' ? 'var(--store-accent)' : 'var(--store-muted)',
                  }}
                >
                  <span>{t.mHome}</span>
                  {activeView === 'home' && (
                    <motion.span
                      layoutId="desktop-nav-underline"
                      transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                      className="absolute bottom-0 inset-x-0 h-[2.5px]"
                      style={{ backgroundColor: 'var(--store-accent)' }}
                    />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => openDesktopProducts({ catId: 'all', deals: true, favs: false })}
                  className="relative py-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors flex items-center gap-1.5 hover:opacity-85"
                  style={{
                    color:
                      activeView === 'products' && dealsOnly ? 'var(--store-accent)' : 'var(--store-muted)',
                  }}
                >
                  <Tag className="w-3.5 h-3.5" style={{ color: 'var(--store-accent)' }} />
                  <span>{t.dealsSectionTitle}</span>
                  {activeView === 'products' && dealsOnly && (
                    <motion.span
                      layoutId="desktop-nav-underline"
                      transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                      className="absolute bottom-0 inset-x-0 h-[2.5px]"
                      style={{ backgroundColor: 'var(--store-accent)' }}
                    />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => openDesktopProducts({ catId: 'all', deals: false, favs: false })}
                  className="relative py-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:opacity-85"
                  style={{
                    color:
                      activeView === 'products' && !dealsOnly ? 'var(--store-accent)' : 'var(--store-muted)',
                  }}
                >
                  <span>{t.navProducts}</span>
                  {activeView === 'products' && !dealsOnly && (
                    <motion.span
                      layoutId="desktop-nav-underline"
                      transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                      className="absolute bottom-0 inset-x-0 h-[2.5px]"
                      style={{ backgroundColor: 'var(--store-accent)' }}
                    />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setSideNavOpen(true)}
                  className="relative py-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:opacity-85"
                  style={{ color: 'var(--store-muted)' }}
                >
                  {t.navCategories}
                </button>

                <button
                  type="button"
                  onClick={() => switchView('delivery')}
                  className="relative py-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:opacity-85"
                  style={{
                    color: activeView === 'delivery' ? 'var(--store-accent)' : 'var(--store-muted)',
                  }}
                >
                  <span>{t.navDelivery}</span>
                  {activeView === 'delivery' && (
                    <motion.span
                      layoutId="desktop-nav-underline"
                      transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                      className="absolute bottom-0 inset-x-0 h-[2.5px]"
                      style={{ backgroundColor: 'var(--store-accent)' }}
                    />
                  )}
                </button>

                <button
                  type="button"
                  onClick={onNavigateAdmin}
                  className="relative py-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:opacity-85"
                  style={{ color: 'var(--store-muted)' }}
                >
                  {t.navAdmin}
                </button>
              </nav>

              {/* Zone 3: 1 Primary CTA */}
              <div className="shrink-0">
                <motion.button
                  type="button"
                  whileHover={{ y: -1.5, scale: 1.03 }}
                  whileTap={{ scale: 0.94 }}
                  onClick={() => setCartOpen(true)}
                  className="px-5 py-2.5 text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--store-accent)',
                    color: 'var(--store-accent-ink)',
                    borderRadius: 'var(--store-radius)',
                    boxShadow: 'var(--store-glow-btn)',
                  }}
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>{t.cart}</span>
                  <motion.span
                    key={totalItemsInCart}
                    initial={{ scale: 1.35 }}
                    animate={{ scale: 1 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 18 }}
                    className="font-mono-num"
                  >
                    · {totalItemsInCart}
                  </motion.span>
                </motion.button>
              </div>
            </div>
          </header>

          {/* Slide-Out Side Navigation Drawer ("في الجنب") */}
          <AnimatePresence>
            {sideNavOpen && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex justify-start"
                onClick={() => setSideNavOpen(false)}
              >
                <motion.aside
                  initial={{ x: lang === 'ar' ? '100%' : '-100%' }}
                  animate={{ x: 0 }}
                  exit={{ x: lang === 'ar' ? '100%' : '-100%' }}
                  transition={{ type: 'spring', stiffness: 360, damping: 34 }}
                  onClick={(e) => e.stopPropagation()}
                  className="w-[320px] h-full border-e flex flex-col justify-between overflow-y-auto"
                  style={{
                    backgroundColor: 'var(--store-surface)',
                    borderColor: 'var(--store-border)',
                  }}
                >
                  <div className="p-5 space-y-6">
                    <div
                      className="flex items-center justify-between pb-3.5 border-b"
                      style={{ borderColor: 'var(--store-border)' }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <StoreLogo
                          logo={settings.storeLogo}
                          name={storeName}
                          accentColor={tokens.accent}
                          accentInk={tokens.accentInk}
                          glow={glow !== 'none'}
                          size="sm"
                        />
                        <span className="text-sm font-extrabold truncate">{storeName}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSideNavOpen(false)}
                        className="p-1.5 border cursor-pointer hover:opacity-80"
                        style={{
                          borderColor: 'var(--store-border)',
                          borderRadius: 'var(--store-radius)',
                        }}
                        aria-label="Close"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      <motion.button
                        type="button"
                        whileHover={{ x: lang === 'ar' ? -4 : 4 }}
                        whileTap={{ scale: 0.97 }}
                        onClick={() => switchView('home')}
                        className="w-full px-3.5 py-2.5 text-xs font-bold flex items-center gap-2.5 border cursor-pointer"
                        style={{
                          backgroundColor: activeView === 'home' ? 'var(--store-accent)' : 'var(--store-surface-alt)',
                          color: activeView === 'home' ? 'var(--store-accent-ink)' : 'var(--store-ink)',
                          borderColor: activeView === 'home' ? 'var(--store-accent)' : 'var(--store-border)',
                          borderRadius: 'var(--store-radius)',
                        }}
                      >
                        <Home className="w-4 h-4 shrink-0" />
                        <span>{t.mHome}</span>
                      </motion.button>

                      <motion.button
                        type="button"
                        whileHover={{ x: lang === 'ar' ? -4 : 4 }}
                        whileTap={{ scale: 0.97 }}
                        onClick={() => openDesktopProducts({ catId: 'all', deals: true, favs: false })}
                        className="w-full px-3.5 py-2.5 text-xs font-bold flex items-center justify-between border cursor-pointer"
                        style={{
                          backgroundColor:
                            activeView === 'products' && dealsOnly ? 'var(--store-accent)' : 'var(--store-surface-alt)',
                          color:
                            activeView === 'products' && dealsOnly ? 'var(--store-accent-ink)' : 'var(--store-ink)',
                          borderColor:
                            activeView === 'products' && dealsOnly ? 'var(--store-accent)' : 'var(--store-border)',
                          borderRadius: 'var(--store-radius)',
                        }}
                      >
                        <span className="flex items-center gap-2.5">
                          <Tag className="w-4 h-4 shrink-0" />
                          <span>{t.dealsSectionTitle}</span>
                        </span>
                        {dealCount > 0 && <span className="font-mono-num">{dealCount}</span>}
                      </motion.button>

                      <motion.button
                        type="button"
                        whileHover={{ x: lang === 'ar' ? -4 : 4 }}
                        whileTap={{ scale: 0.97 }}
                        onClick={() => openDesktopProducts({ catId: 'all', deals: false, favs: false })}
                        className="w-full px-3.5 py-2.5 text-xs font-bold flex items-center gap-2.5 border cursor-pointer"
                        style={{
                          backgroundColor:
                            activeView === 'products' && !dealsOnly && !showFavoritesOnly
                              ? 'var(--store-accent)'
                              : 'var(--store-surface-alt)',
                          color:
                            activeView === 'products' && !dealsOnly && !showFavoritesOnly
                              ? 'var(--store-accent-ink)'
                              : 'var(--store-ink)',
                          borderColor:
                            activeView === 'products' && !dealsOnly && !showFavoritesOnly
                              ? 'var(--store-accent)'
                              : 'var(--store-border)',
                          borderRadius: 'var(--store-radius)',
                        }}
                      >
                        <Package className="w-4 h-4 shrink-0" />
                        <span>{t.navProducts}</span>
                      </motion.button>

                      <motion.button
                        type="button"
                        whileHover={{ x: lang === 'ar' ? -4 : 4 }}
                        whileTap={{ scale: 0.97 }}
                        onClick={() => openDesktopProducts({ catId: 'all', deals: false, favs: true })}
                        className="w-full px-3.5 py-2.5 text-xs font-bold flex items-center justify-between border cursor-pointer"
                        style={{
                          backgroundColor:
                            activeView === 'products' && showFavoritesOnly
                              ? 'var(--store-accent)'
                              : 'var(--store-surface-alt)',
                          color:
                            activeView === 'products' && showFavoritesOnly
                              ? 'var(--store-accent-ink)'
                              : 'var(--store-ink)',
                          borderColor:
                            activeView === 'products' && showFavoritesOnly
                              ? 'var(--store-accent)'
                              : 'var(--store-border)',
                          borderRadius: 'var(--store-radius)',
                        }}
                      >
                        <span className="flex items-center gap-2.5">
                          <Heart className="w-4 h-4 shrink-0" />
                          <span>{t.favoritesOnly}</span>
                        </span>
                        <span className="font-mono-num">{favorites.size}</span>
                      </motion.button>

                      <motion.button
                        type="button"
                        whileHover={{ x: lang === 'ar' ? -4 : 4 }}
                        whileTap={{ scale: 0.97 }}
                        onClick={() => switchView('delivery')}
                        className="w-full px-3.5 py-2.5 text-xs font-bold flex items-center gap-2.5 border cursor-pointer"
                        style={{
                          backgroundColor: activeView === 'delivery' ? 'var(--store-accent)' : 'var(--store-surface-alt)',
                          color: activeView === 'delivery' ? 'var(--store-accent-ink)' : 'var(--store-ink)',
                          borderColor: activeView === 'delivery' ? 'var(--store-accent)' : 'var(--store-border)',
                          borderRadius: 'var(--store-radius)',
                        }}
                      >
                        <MapPin className="w-4 h-4 shrink-0" />
                        <span>{t.navDelivery}</span>
                      </motion.button>
                    </div>

                    <div className="space-y-2">
                      <div className="text-[11px] font-bold" style={{ color: 'var(--store-muted)' }}>
                        {t.navCategories}
                      </div>
                      <div className="space-y-1">
                        {categories.map((cat, idx) => {
                          const count = categoryCounts.get(cat.id) || 0;
                          const active = activeView === 'products' && selectedCategory === cat.id;
                          return (
                            <motion.button
                              key={cat.id}
                              type="button"
                              initial={{ opacity: 0, x: lang === 'ar' ? 14 : -14 }}
                              animate={{ opacity: 1, x: 0 }}
                              transition={{ duration: 0.22, delay: Math.min(idx * 0.03, 0.24) }}
                              whileHover={{ x: lang === 'ar' ? -4 : 4 }}
                              whileTap={{ scale: 0.97 }}
                              onClick={() => openDesktopProducts({ catId: cat.id, deals: false, favs: false })}
                              className="w-full px-3 py-2 text-xs font-semibold flex items-center justify-between gap-2 border cursor-pointer hover:opacity-90"
                              style={{
                                backgroundColor: active ? 'var(--store-surface-alt)' : 'transparent',
                                borderColor: active ? 'var(--store-accent)' : 'var(--store-border)',
                                borderRadius: 'var(--store-radius)',
                              }}
                            >
                              <span className="flex items-center gap-2.5 min-w-0">
                                <CategoryIcon
                                  categoryId={cat.id}
                                  name={cat.name}
                                  nameEn={cat.nameEn}
                                  className="w-4 h-4 shrink-0"
                                />
                                <span className="truncate">{pickText(lang, cat.name, cat.nameEn)}</span>
                              </span>
                              <span className="font-mono-num text-[11px]" style={{ color: 'var(--store-muted)' }}>
                                {count}
                              </span>
                            </motion.button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="p-5 border-t space-y-2.5" style={{ borderColor: 'var(--store-border)' }}>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
                        className="px-3 py-2 text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer"
                        style={{
                          borderColor: 'var(--store-border)',
                          borderRadius: 'var(--store-radius)',
                        }}
                      >
                        <Globe className="w-3.5 h-3.5" />
                        <span>{lang === 'ar' ? 'English' : 'العربية'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setModeOverride(tokens.isDark ? 'light' : 'dark')}
                        className="px-3 py-2 text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer"
                        style={{
                          borderColor: 'var(--store-border)',
                          borderRadius: 'var(--store-radius)',
                        }}
                      >
                        {tokens.isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                        <span>{tokens.isDark ? t.lightClean : t.darkNeon}</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSideNavOpen(false);
                        onNavigateAdmin();
                      }}
                      className="w-full px-3 py-2.5 text-xs font-bold border flex items-center justify-center gap-2 cursor-pointer"
                      style={{
                        backgroundColor: 'var(--store-surface-alt)',
                        borderColor: 'var(--store-border)',
                        borderRadius: 'var(--store-radius)',
                      }}
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>{t.adminAccess}</span>
                    </button>
                  </div>
                </motion.aside>
              </motion.div>
            )}
          </AnimatePresence>

          {!settings.isStoreOpen && (
            <div className="max-w-[1280px] mx-auto px-8 pt-6">
              <div
                className="px-4 py-3 border text-xs font-semibold text-center"
                style={{
                  backgroundColor: 'var(--store-surface-alt)',
                  borderColor: 'var(--store-border)',
                  borderRadius: 'var(--store-radius)',
                }}
              >
                {t.storeClosed}
              </div>
            </div>
          )}

          <AnimatePresence mode="wait">
            {/* HOME VIEW: ZERO Product Cards — Pure Animated Interactive Showcase + Published Coupons + Live Progress Strip */}
            {activeView === 'home' && (
              <motion.div
                key="desktop-view-home"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                className="max-w-[1280px] mx-auto px-8 py-8 space-y-6"
              >
                {/* Slim Published Coupons Strip at Top ONLY (No product cards) */}
                {promoCodes.length > 0 && (
                  <motion.section
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.16 }}
                    className="space-y-3"
                  >
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-2 text-sm font-extrabold">
                        <motion.span
                          animate={{ rotate: [0, -12, 12, 0] }}
                          transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
                          className="inline-flex"
                        >
                          <Tag className="w-4 h-4" style={{ color: 'var(--store-accent)' }} />
                        </motion.span>
                        <span>{t.couponsTitle}</span>
                      </div>
                      {dealCount > 0 && (
                        <motion.button
                          type="button"
                          whileHover={{ x: lang === 'ar' ? -4 : 4 }}
                          onClick={() => openDesktopProducts({ catId: 'all', deals: true, favs: false })}
                          className="text-xs font-bold hover:underline cursor-pointer"
                          style={{ color: 'var(--store-accent)' }}
                        >
                          {t.viewAllDeals} ({dealCount})
                        </motion.button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {promoCodes.map((promo, idx) => (
                        <motion.div
                          key={promo.id}
                          initial={{ opacity: 0, y: 16, scale: 0.96 }}
                          whileInView={{ opacity: 1, y: 0, scale: 1 }}
                          viewport={{ once: false, amount: 0.18, margin: '-28px 0px -28px 0px' }}
                          transition={{ duration: 0.16, delay: Math.min(idx * 0.03, 0.08), ease: [0.16, 1, 0.3, 1] }}
                          whileHover={{ y: -4, scale: 1.02 }}
                          className="relative overflow-hidden border p-4 flex items-center justify-between gap-4"
                          style={{
                            backgroundColor: 'var(--store-surface)',
                            borderColor: 'var(--store-border)',
                            borderRadius: 'var(--store-radius-lg)',
                          }}
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-baseline gap-2.5">
                              <span className="font-mono-num text-base font-extrabold tracking-wider">
                                {promo.code}
                              </span>
                              <span
                                className="font-mono-num text-xs font-extrabold"
                                style={{ color: 'var(--store-accent)' }}
                              >
                                {promo.type === 'percent' ? `-${promo.value}%` : `-${promo.value} ${currency}`}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono-num" style={{ color: 'var(--store-muted)' }}>
                              {promo.minOrder > 0
                                ? `${t.minOrderLabel}: ${promo.minOrder} ${currency}`
                                : t.offLabel}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.92 }}
                              onClick={() => void handleCopyPromoCode(promo.code)}
                              className="px-2.5 py-1.5 text-[11px] font-bold border flex items-center gap-1 hover:opacity-80 cursor-pointer whitespace-nowrap"
                              style={{
                                backgroundColor: 'var(--store-surface-alt)',
                                borderColor: 'var(--store-border)',
                                borderRadius: 'var(--store-radius)',
                              }}
                            >
                              {copiedPromo === promo.code ? (
                                <>
                                  <Check className="w-3.5 h-3.5" style={{ color: 'var(--store-accent)' }} />
                                  <span>{t.copiedCode}</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>{t.copyCode}</span>
                                </>
                              )}
                            </motion.button>
                            <motion.button
                              type="button"
                              whileHover={{ scale: 1.04 }}
                              whileTap={{ scale: 0.93 }}
                              onClick={() => {
                                setPendingPromoCode(promo.code);
                                setCartOpen(true);
                              }}
                              className="relative overflow-hidden px-3 py-1.5 text-[11px] font-bold cursor-pointer whitespace-nowrap"
                              style={{
                                backgroundColor: 'var(--store-accent)',
                                color: 'var(--store-accent-ink)',
                                borderRadius: 'var(--store-radius)',
                                boxShadow: 'var(--store-glow-btn)',
                              }}
                            >
                              {t.applyCodeNow}
                            </motion.button>
                          </div>
                        </motion.div>
                      ))}
                    </div>
                  </motion.section>
                )}

                {/* Animated Living Hero Stage (ZERO products on Home) */}
                <motion.section
                  id="top"
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  style={{
                    scale: heroScale,
                    backgroundColor: 'var(--store-surface)',
                    borderColor: 'var(--store-border)',
                    borderRadius: 'var(--store-radius-lg)',
                    boxShadow: 'var(--store-glow-card)',
                  }}
                  className="relative border overflow-hidden grid grid-cols-12 items-stretch min-h-[460px]"
                >
                  {/* Architectural Parallax Grid Background */}
                  <motion.div
                    aria-hidden="true"
                    style={{ y: parallaxSlowY }}
                    className={`hero-grid-pattern absolute inset-0 pointer-events-none ${
                      tokens.isDark ? 'opacity-25' : 'opacity-45'
                    }`}
                  />

                  {/* Continuous Gliding Top Beam */}
                  <div
                    aria-hidden="true"
                    className="absolute top-0 inset-x-0 h-[3px] overflow-hidden pointer-events-none"
                    style={{
                      background: `linear-gradient(90deg, ${tokens.accent}44, ${tokens.accentSecondary}44, ${tokens.accent}44)`,
                    }}
                  >
                    <motion.div
                      animate={{ x: ['-100%', '220%'] }}
                      transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
                      className="h-full w-1/3"
                      style={{
                        background: `linear-gradient(90deg, transparent, ${tokens.accent}, ${tokens.accentSecondary}, transparent)`,
                      }}
                    />
                  </div>

                  {/* Bidirectional Scroll-Parallax + Continuous Ambient Floating Glow Orbs */}
                  <motion.div
                    aria-hidden="true"
                    style={{ y: parallaxSlowY }}
                    className="absolute -top-24 -end-24 pointer-events-none"
                  >
                    <motion.div
                      animate={{ x: [0, 36, -18, 0], y: [0, -28, 18, 0], scale: [1, 1.15, 0.92, 1] }}
                      transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
                      className="w-96 h-96 rounded-full blur-3xl opacity-25"
                      style={{ backgroundColor: tokens.accent }}
                    />
                  </motion.div>
                  <motion.div
                    aria-hidden="true"
                    style={{ y: parallaxReverseY }}
                    className="absolute -bottom-24 start-1/4 pointer-events-none"
                  >
                    <motion.div
                      animate={{ x: [0, -32, 22, 0], y: [0, 26, -20, 0], scale: [1, 0.9, 1.12, 1] }}
                      transition={{ duration: 4.2, repeat: Infinity, ease: 'easeInOut' }}
                      className="w-80 h-80 rounded-full blur-3xl opacity-20"
                      style={{ backgroundColor: tokens.accentSecondary }}
                    />
                  </motion.div>

                {/* Left / Main Brand Column */}
                <div className="relative col-span-12 lg:col-span-7 p-8 lg:p-11 flex flex-col justify-between gap-8">
                  <div className="space-y-5">
                    <div className="flex items-center justify-between gap-4 flex-wrap">
                      <motion.div
                        animate={{ opacity: [0.75, 1, 0.75] }}
                        transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
                        className="text-xs font-bold tracking-wide flex items-center gap-1.5"
                        style={{ color: 'var(--store-accent)' }}
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{pickText(lang, settings.heroKicker, settings.heroKickerEn)}</span>
                      </motion.div>

                      <div className="flex items-center gap-2">
                        <motion.button
                          type="button"
                          whileHover={{ y: -1 }}
                          whileTap={{ scale: 0.95 }}
                          onClick={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
                          className="px-3 py-1.5 text-xs font-bold border flex items-center gap-1.5 hover:opacity-85 cursor-pointer whitespace-nowrap"
                          style={{
                            backgroundColor: 'var(--store-surface-alt)',
                            borderColor: 'var(--store-border)',
                            borderRadius: 'var(--store-radius)',
                          }}
                        >
                          <Globe className="w-3.5 h-3.5" style={{ color: 'var(--store-accent)' }} />
                          <span>{lang === 'ar' ? 'English' : 'العربية'}</span>
                        </motion.button>

                        <motion.button
                          type="button"
                          whileHover={{ y: -1 }}
                          whileTap={{ scale: 0.95 }}
                          onClick={() => setModeOverride(tokens.isDark ? 'light' : 'dark')}
                          className="px-3 py-1.5 text-xs font-bold border flex items-center gap-1.5 hover:opacity-85 cursor-pointer whitespace-nowrap"
                          style={{
                            backgroundColor: 'var(--store-surface-alt)',
                            borderColor: 'var(--store-border)',
                            borderRadius: 'var(--store-radius)',
                          }}
                        >
                          {tokens.isDark ? (
                            <>
                              <Sun className="w-3.5 h-3.5" style={{ color: 'var(--store-accent)' }} />
                              <span>{t.lightClean}</span>
                            </>
                          ) : (
                            <>
                              <Moon className="w-3.5 h-3.5" style={{ color: 'var(--store-accent)' }} />
                              <span>{t.darkNeon}</span>
                            </>
                          )}
                        </motion.button>
                      </div>
                    </div>

                    <motion.h1
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.18, delay: 0.02 }}
                      className="font-extrabold leading-[1.15] tracking-tight max-w-2xl"
                      style={{
                        fontSize: 'clamp(2.15rem, 3.3vw, 3.15rem)',
                        textWrap: 'balance',
                      }}
                    >
                      {pickText(lang, settings.heroHeadline, settings.heroHeadlineEn)}
                    </motion.h1>

                    <motion.p
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.18, delay: 0.05 }}
                      className="text-base leading-relaxed max-w-xl"
                      style={{ color: 'var(--store-muted)' }}
                    >
                      {pickText(lang, settings.heroSubheadline, settings.heroSubheadlineEn)}
                    </motion.p>
                  </div>

                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center gap-3.5">
                      <motion.button
                        type="button"
                        whileHover={{ y: -2, scale: 1.02 }}
                        whileTap={{ scale: 0.96 }}
                        onClick={() => openDesktopProducts({ catId: 'all', deals: false, favs: false })}
                        className="relative overflow-hidden px-6 py-3.5 text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                        style={{
                          backgroundColor: 'var(--store-accent)',
                          color: 'var(--store-accent-ink)',
                          borderRadius: 'var(--store-radius)',
                          boxShadow: 'var(--store-glow-btn)',
                        }}
                      >
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0 w-16 bg-white/30 blur-[2px] animate-cta-shimmer"
                        />
                        <span className="relative z-10">
                          {pickText(lang, settings.heroCtaLabel, settings.heroCtaLabelEn)}
                        </span>
                        <ArrowIcon className="w-4 h-4 relative z-10" />
                      </motion.button>

                      <motion.button
                        type="button"
                        whileHover={{ y: -2 }}
                        whileTap={{ scale: 0.97 }}
                        onClick={() => setSideNavOpen(true)}
                        className="px-5 py-3.5 text-sm font-semibold border inline-flex items-center gap-2 hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
                        style={{
                          borderColor: 'var(--store-border)',
                          borderRadius: 'var(--store-radius)',
                        }}
                      >
                        <Menu className="w-4 h-4" style={{ color: 'var(--store-accent)' }} />
                        <span>{t.navCategories}</span>
                      </motion.button>

                      <motion.a
                        href={directWhatsAppUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        whileHover={{ y: -2 }}
                        whileTap={{ scale: 0.97 }}
                        className="px-5 py-3.5 text-sm font-semibold border inline-flex items-center gap-2 hover:opacity-90 whitespace-nowrap shrink-0"
                        style={{
                          borderColor: 'var(--store-border)',
                          borderRadius: 'var(--store-radius)',
                        }}
                      >
                        <MessageCircle className="w-4 h-4" style={{ color: 'var(--store-accent)' }} />
                        <span>{t.whatsappChat}</span>
                      </motion.a>
                    </div>

                    <div
                      className="flex flex-wrap items-center gap-6 pt-4 border-t text-xs"
                      style={{ borderColor: 'var(--store-border)', color: 'var(--store-muted)' }}
                    >
                      <span className="flex items-center gap-1.5 font-semibold" style={{ color: 'var(--store-ink)' }}>
                        <Truck className="w-4 h-4" style={{ color: 'var(--store-accent)' }} />
                        <span>
                          {t.deliveryIn}:{' '}
                          {pickText(lang, settings.deliveryTimeEstimate, settings.deliveryTimeEstimateEn)}
                        </span>
                      </span>
                      <span className="font-mono-num">
                        {t.freeShipping} {t.freeOver} {settings.freeDeliveryThreshold} {currency}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right / Interactive Animated Visual Showcase (NO product cards) */}
                {hasHeroMedia ? (
                  <div
                    className="relative col-span-12 lg:col-span-5 min-h-[360px] overflow-hidden"
                    style={{ backgroundColor: 'var(--store-surface-alt)' }}
                  >
                    <ProductVisual
                      src={settings.heroImage}
                      alt={storeName}
                      fit="cover"
                      className="w-full h-full absolute inset-0"
                    />
                  </div>
                ) : (
                  <div
                    className="relative col-span-12 lg:col-span-5 p-8 flex flex-col justify-center gap-4 border-t lg:border-t-0 lg:border-s overflow-hidden"
                    style={{ borderColor: 'var(--store-border)' }}
                  >
                    {/* Orbital Kinetic Rings behind Portals */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-20"
                    >
                      <div
                        className="w-72 h-72 rounded-full border border-dashed animate-kinetic-orbit"
                        style={{ borderColor: 'var(--store-accent)' }}
                      />
                      <div
                        className="absolute w-52 h-52 rounded-full border border-dotted animate-kinetic-orbit-reverse"
                        style={{ borderColor: 'var(--store-accent-secondary)' }}
                      />
                    </div>

                    {/* Animated Deals Quick Portal Card */}
                    {dealCount > 0 && (
                      <motion.button
                        type="button"
                        animate={{ y: [0, -7, 0] }}
                        transition={{ duration: 1.9, repeat: Infinity, ease: 'easeInOut' }}
                        whileHover={{ scale: 1.03, y: -2 }}
                        whileTap={{ scale: 0.96 }}
                        onClick={() => openDesktopProducts({ catId: 'all', deals: true, favs: false })}
                        className="w-full relative overflow-hidden p-4 border text-start flex items-center justify-between gap-4 cursor-pointer"
                        style={{
                          backgroundColor: tokens.isDark ? 'rgba(23,28,38,0.82)' : 'rgba(255,255,255,0.88)',
                          borderColor: 'var(--store-accent)',
                          borderRadius: 'var(--store-radius)',
                          boxShadow: glow !== 'none' ? `0 0 24px -8px ${tokens.accent}55` : undefined,
                        }}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className="w-10 h-10 shrink-0 flex items-center justify-center"
                            style={{
                              backgroundColor: 'var(--store-accent)',
                              color: 'var(--store-accent-ink)',
                              borderRadius: 'var(--store-radius)',
                            }}
                          >
                            <Tag className="w-5 h-5" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-extrabold truncate">{t.dealsSectionTitle}</div>
                            <div className="text-xs font-mono-num" style={{ color: 'var(--store-muted)' }}>
                              <AnimatedCounter value={dealCount} /> {t.dealsOnly}
                            </div>
                          </div>
                        </div>
                        <ArrowIcon className="w-4 h-4 shrink-0" style={{ color: 'var(--store-accent)' }} />
                      </motion.button>
                    )}

                    {/* Levitating Category Quick Cards */}
                    <div className="relative grid grid-cols-2 gap-3">
                      {featuredCategories.map((cat, idx) => (
                        <motion.button
                          key={cat.id}
                          type="button"
                          animate={{ y: [0, idx % 2 === 0 ? -7 : 7, 0] }}
                          transition={{
                            duration: 1.7 + idx * 0.16,
                            repeat: Infinity,
                            ease: 'easeInOut',
                          }}
                          whileHover={{ scale: 1.04, y: -2 }}
                          whileTap={{ scale: 0.95 }}
                          onClick={() => openDesktopProducts({ catId: cat.id, deals: false, favs: false })}
                          className="w-full p-3.5 border text-start flex items-center gap-3 backdrop-blur-xs cursor-pointer"
                          style={{
                            backgroundColor: tokens.isDark ? 'rgba(23,28,38,0.72)' : 'rgba(255,255,255,0.86)',
                            borderColor: 'var(--store-border)',
                            borderRadius: 'var(--store-radius)',
                          }}
                        >
                          <span
                            className="w-9 h-9 shrink-0 flex items-center justify-center"
                            style={{
                              backgroundColor: 'var(--store-surface-alt)',
                              color: 'var(--store-accent)',
                              borderRadius: 'var(--store-radius)',
                            }}
                          >
                            <CategoryIcon
                              categoryId={cat.id}
                              name={cat.name}
                              nameEn={cat.nameEn}
                              className="w-4 h-4"
                            />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">
                              {pickText(lang, cat.name, cat.nameEn)}
                            </div>
                            <div className="text-[11px] font-mono-num" style={{ color: 'var(--store-muted)' }}>
                              {categoryCounts.get(cat.id) || 0}
                            </div>
                          </div>
                        </motion.button>
                      ))}
                    </div>
                  </div>
                )}
              </motion.section>

              {/* Scroll-Reactive Store Progress & Portal Strip (ZERO product cards) */}
              <motion.section className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <ScrollRevealCard
                  delay={0}
                  whileHover={{ y: -4 }}
                  onClick={() => setCartOpen(true)}
                  className="p-5 border space-y-3 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--store-surface)',
                    borderColor: 'var(--store-border)',
                    borderRadius: 'var(--store-radius-lg)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold flex items-center gap-2">
                      <Truck className="w-4 h-4" style={{ color: 'var(--store-accent)' }} />
                      <span>{t.freeShipping}</span>
                    </span>
                    <span className="text-xs font-mono-num font-bold" style={{ color: 'var(--store-accent)' }}>
                      <AnimatedCounter
                        value={
                          settings.freeDeliveryThreshold > 0
                            ? Math.min(100, Math.round((cartSubtotal / settings.freeDeliveryThreshold) * 100))
                            : 100
                        }
                        suffix="%"
                      />
                    </span>
                  </div>
                  <AnimatedProgressBar
                    percent={
                      settings.freeDeliveryThreshold > 0
                        ? Math.min(100, (cartSubtotal / settings.freeDeliveryThreshold) * 100)
                        : 100
                    }
                    origin={lang === 'ar' ? 'right' : 'left'}
                    heightClass="h-2.5"
                  />
                  <div className="flex items-center justify-between text-[11px] font-mono-num" style={{ color: 'var(--store-muted)' }}>
                    <span>
                      {cartSubtotal} / {settings.freeDeliveryThreshold} {currency}
                    </span>
                    <span className="font-bold" style={{ color: 'var(--store-ink)' }}>
                      {t.openCart}
                    </span>
                  </div>
                </ScrollRevealCard>

                <ScrollRevealCard
                  delay={0.07}
                  whileHover={{ y: -4 }}
                  onClick={() => openDesktopProducts({ catId: 'all', deals: true, favs: false })}
                  className="p-5 border space-y-3 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--store-surface)',
                    borderColor: 'var(--store-border)',
                    borderRadius: 'var(--store-radius-lg)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold flex items-center gap-2">
                      <Tag className="w-4 h-4" style={{ color: 'var(--store-accent)' }} />
                      <span>{t.dealsSectionTitle}</span>
                    </span>
                    <span className="text-xs font-mono-num font-bold" style={{ color: 'var(--store-accent)' }}>
                      <AnimatedCounter value={dealCount} />
                    </span>
                  </div>
                  <AnimatedProgressBar
                    percent={products.length > 0 ? Math.min(100, Math.round((dealCount / products.length) * 100)) : 0}
                    origin={lang === 'ar' ? 'right' : 'left'}
                    heightClass="h-2.5"
                  />
                  <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--store-muted)' }}>
                    <span>
                      {categories.length} {t.navCategories}
                    </span>
                    <span className="font-bold" style={{ color: 'var(--store-accent)' }}>
                      {t.viewAllDeals}
                    </span>
                  </div>
                </ScrollRevealCard>

                <ScrollRevealCard
                  delay={0.14}
                  whileHover={{ y: -4 }}
                  onClick={() => switchView('delivery')}
                  className="p-5 border space-y-3 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--store-surface)',
                    borderColor: 'var(--store-border)',
                    borderRadius: 'var(--store-radius-lg)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold flex items-center gap-2">
                      <MapPin className="w-4 h-4" style={{ color: 'var(--store-accent)' }} />
                      <span>{t.navDelivery}</span>
                    </span>
                    <span className="text-xs font-mono-num font-bold" style={{ color: 'var(--store-accent)' }}>
                      <AnimatedCounter value={deliveryZones.length} />
                    </span>
                  </div>
                  <AnimatedProgressBar
                    percent={100}
                    origin={lang === 'ar' ? 'right' : 'left'}
                    heightClass="h-2.5"
                  />
                  <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--store-muted)' }}>
                    <span>{pickText(lang, settings.deliveryTimeEstimate, settings.deliveryTimeEstimateEn)}</span>
                    <span className="font-bold" style={{ color: 'var(--store-accent)' }}>
                      {t.zonesTitle}
                    </span>
                  </div>
                </ScrollRevealCard>
              </motion.section>
            </motion.div>
          )}

          {/* PRODUCTS VIEW: Dedicated Full Catalog Workspace */}
          {activeView === 'products' && (
            <motion.section
              key={`desktop-view-products-${dealsOnly ? 'deals' : 'all'}`}
              id="catalog"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
              className="max-w-[1280px] mx-auto px-8 py-8 space-y-6"
            >
              <div className="flex items-end justify-between gap-4 flex-wrap">
                <div className="space-y-1">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => switchView('home')}
                      className="text-xs font-bold hover:underline cursor-pointer"
                      style={{ color: 'var(--store-accent)' }}
                    >
                      {t.mHome}
                    </button>
                    <span style={{ color: 'var(--store-muted)' }}>/</span>
                    <h2 className="text-2xl font-extrabold tracking-tight">
                      {dealsOnly ? t.dealsSectionTitle : t.catalogTitle}
                    </h2>
                  </div>
                  <p className="text-sm" style={{ color: 'var(--store-muted)' }}>
                    {t.catalogSub}
                  </p>
                </div>

                <div className="flex items-center gap-2.5 flex-wrap justify-end">
                  <div className="relative w-56 lg:w-64">
                    <Search
                      className="w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      style={{ color: 'var(--store-muted)' }}
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t.searchPlaceholder}
                      className="w-full ps-10 pe-8 py-2.5 text-sm border outline-none transition-colors"
                      style={{
                        backgroundColor: 'var(--store-surface)',
                        borderColor: searchQuery ? 'var(--store-accent)' : 'var(--store-border)',
                        borderRadius: 'var(--store-radius)',
                      }}
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Clear search"
                        className="absolute end-2.5 top-1/2 -translate-y-1/2 p-0.5 hover:opacity-75 cursor-pointer"
                        style={{ color: 'var(--store-muted)' }}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {availableBrands.length > 0 && (
                    <select
                      value={selectedBrand}
                      onChange={(e) => setSelectedBrand(e.target.value)}
                      aria-label={t.brandLabel}
                      className="px-3 py-2.5 text-xs font-semibold border outline-none cursor-pointer max-w-[140px]"
                      style={{
                        backgroundColor: 'var(--store-surface)',
                        color: 'var(--store-ink)',
                        borderColor: selectedBrand !== 'all' ? 'var(--store-accent)' : 'var(--store-border)',
                        borderRadius: 'var(--store-radius)',
                      }}
                    >
                      <option value="all">{t.allBrands}</option>
                      {availableBrands.map((brand) => (
                        <option key={brand} value={brand}>
                          {brand}
                        </option>
                      ))}
                    </select>
                  )}

                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as 'default' | 'price_asc' | 'price_desc')}
                    aria-label="Sort products"
                    className="px-3.5 py-2.5 text-xs font-semibold border outline-none cursor-pointer"
                    style={{
                      backgroundColor: 'var(--store-surface)',
                      color: 'var(--store-ink)',
                      borderColor: 'var(--store-border)',
                      borderRadius: 'var(--store-radius)',
                    }}
                  >
                    <option value="default">{t.sortFeatured}</option>
                    <option value="price_asc">{t.sortAsc}</option>
                    <option value="price_desc">{t.sortDesc}</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => setDealsOnly((v) => !v)}
                    className="px-3.5 py-2.5 text-xs font-bold border flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    style={{
                      backgroundColor: dealsOnly ? 'var(--store-accent)' : 'var(--store-surface)',
                      color: dealsOnly ? 'var(--store-accent-ink)' : 'var(--store-ink)',
                      borderColor: dealsOnly ? 'var(--store-accent)' : 'var(--store-border)',
                      borderRadius: 'var(--store-radius)',
                    }}
                  >
                    <span>% {t.dealsOnly}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowFavoritesOnly((v) => !v)}
                    className="px-3.5 py-2.5 text-xs font-bold border flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    style={{
                      backgroundColor: showFavoritesOnly ? 'var(--store-accent)' : 'var(--store-surface)',
                      color: showFavoritesOnly ? 'var(--store-accent-ink)' : 'var(--store-ink)',
                      borderColor: showFavoritesOnly ? 'var(--store-accent)' : 'var(--store-border)',
                      borderRadius: 'var(--store-radius)',
                    }}
                  >
                    <Heart className="w-3.5 h-3.5" fill={showFavoritesOnly ? 'currentColor' : 'none'} />
                    <span>
                      {t.favoritesOnly} ({favorites.size})
                    </span>
                  </button>
                </div>
              </div>

              {/* Category Selector Row */}
              <div id="categories-bar" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                <motion.button
                  type="button"
                  whileHover={{ y: -2, scale: 1.02 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => {
                    setSelectedCategory('all');
                    setShowFavoritesOnly(false);
                  }}
                  className="relative overflow-hidden p-3.5 border text-start flex items-center gap-3 cursor-pointer"
                  style={{
                    backgroundColor:
                      selectedCategory === 'all' && !showFavoritesOnly
                        ? 'var(--store-surface-alt)'
                        : 'var(--store-surface)',
                    color: 'var(--store-ink)',
                    borderColor:
                      selectedCategory === 'all' && !showFavoritesOnly
                        ? 'var(--store-accent)'
                        : 'var(--store-border)',
                    borderRadius: 'var(--store-radius)',
                  }}
                >
                  {selectedCategory === 'all' && !showFavoritesOnly && (
                    <motion.span
                      layoutId="desktop-cat-active"
                      transition={{ type: 'spring', stiffness: 400, damping: 28 }}
                      className="absolute bottom-0 inset-x-0 h-[3px]"
                      style={{ backgroundColor: 'var(--store-accent)' }}
                    />
                  )}
                  <span
                    className="w-9 h-9 shrink-0 flex items-center justify-center"
                    style={{
                      backgroundColor:
                        selectedCategory === 'all' && !showFavoritesOnly
                          ? 'var(--store-accent)'
                          : 'var(--store-surface-alt)',
                      color:
                        selectedCategory === 'all' && !showFavoritesOnly
                          ? 'var(--store-accent-ink)'
                          : 'var(--store-accent)',
                      borderRadius: 'var(--store-radius)',
                    }}
                  >
                    <CategoryIcon categoryId="all" className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{t.all}</div>
                    <div className="text-[11px] font-mono-num" style={{ color: 'var(--store-muted)' }}>
                      {products.length}
                    </div>
                  </div>
                </motion.button>

                {categories.map((cat) => {
                  const count = categoryCounts.get(cat.id) || 0;
                  const active = selectedCategory === cat.id && !showFavoritesOnly;
                  return (
                    <motion.button
                      key={cat.id}
                      type="button"
                      whileHover={{ y: -2, scale: 1.02 }}
                      whileTap={{ scale: 0.96 }}
                      onClick={() => {
                        setSelectedCategory(cat.id);
                        setShowFavoritesOnly(false);
                      }}
                      className="relative overflow-hidden p-3.5 border text-start flex items-center gap-3 cursor-pointer"
                      style={{
                        backgroundColor: active ? 'var(--store-surface-alt)' : 'var(--store-surface)',
                        color: 'var(--store-ink)',
                        borderColor: active ? 'var(--store-accent)' : 'var(--store-border)',
                        borderRadius: 'var(--store-radius)',
                      }}
                    >
                      {active && (
                        <motion.span
                          layoutId="desktop-cat-active"
                          transition={{ type: 'spring', stiffness: 400, damping: 28 }}
                          className="absolute bottom-0 inset-x-0 h-[3px]"
                          style={{ backgroundColor: 'var(--store-accent)' }}
                        />
                      )}
                      <span
                        className="w-9 h-9 shrink-0 flex items-center justify-center"
                        style={{
                          backgroundColor: active ? 'var(--store-accent)' : 'var(--store-surface-alt)',
                          color: active ? 'var(--store-accent-ink)' : 'var(--store-accent)',
                          borderRadius: 'var(--store-radius)',
                        }}
                      >
                        <CategoryIcon
                          categoryId={cat.id}
                          name={cat.name}
                          nameEn={cat.nameEn}
                          className="w-4 h-4"
                        />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">
                          {pickText(lang, cat.name, cat.nameEn)}
                        </div>
                        <div className="text-[11px] font-mono-num" style={{ color: 'var(--store-muted)' }}>
                          {count}
                        </div>
                      </div>
                    </motion.button>
                  );
                })}
              </div>

              {/* Product Grid */}
              {filteredProducts.length === 0 ? (
                <div
                  className="p-12 border text-center space-y-3"
                  style={{
                    backgroundColor: 'var(--store-surface)',
                    borderColor: 'var(--store-border)',
                    borderRadius: 'var(--store-radius-lg)',
                  }}
                >
                  <p className="text-base font-bold">{t.noResults}</p>
                  <p className="text-xs" style={{ color: 'var(--store-muted)' }}>
                    {t.noResultsSub}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedCategory('all');
                      setSelectedBrand('all');
                      setDealsOnly(false);
                      setShowFavoritesOnly(false);
                    }}
                    className="px-4 py-2 text-xs font-bold cursor-pointer"
                    style={{
                      backgroundColor: 'var(--store-accent)',
                      color: 'var(--store-accent-ink)',
                      borderRadius: 'var(--store-radius)',
                    }}
                  >
                    {t.showAll}
                  </button>
                </div>
              ) : effectiveTheme.layoutMode === 'express' ? (
                <motion.div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
                  {displayedProducts.map((product, index) => {
                    const qty = getCartQuantity(product.id);
                    const catName = categoryMap.get(product.categoryId) || '';
                    return (
                      <motion.article
                        key={product.id}
                        initial={{ opacity: 0, y: 20, scale: 0.96 }}
                        whileInView={{ opacity: 1, y: 0, scale: 1 }}
                        viewport={{ once: false, amount: 0.16, margin: '-32px 0px -32px 0px' }}
                        transition={{
                          duration: 0.16,
                          delay: Math.min((index % 4) * 0.025, 0.06),
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        whileHover={{ y: -4 }}
                        className="border p-3.5 flex items-center gap-4"
                        style={{
                          backgroundColor: 'var(--store-surface)',
                          borderColor: 'var(--store-border)',
                          borderRadius: 'var(--store-radius)',
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => setQuickViewProduct(product)}
                          className="w-24 h-24 shrink-0 overflow-hidden border cursor-pointer group"
                          style={{
                            backgroundColor: 'var(--store-surface-alt)',
                            borderColor: 'var(--store-border)',
                            borderRadius: 'var(--store-radius)',
                          }}
                        >
                          <ProductVisual
                            src={product.image}
                            alt={pickText(lang, product.name, product.nameEn)}
                            className="w-full h-full transition-transform duration-300 group-hover:scale-105"
                          />
                        </button>

                        <div className="flex-1 min-w-0 space-y-2">
                          <div
                            className="text-[11px] flex items-center gap-1.5 truncate"
                            style={{ color: 'var(--store-muted)' }}
                          >
                            <span className="truncate">{catName}</span>
                            <span aria-hidden="true">·</span>
                            <span>{pickText(lang, product.unit, product.unitEn)}</span>
                          </div>
                          <h3
                            onClick={() => setQuickViewProduct(product)}
                            className="text-sm font-bold leading-snug line-clamp-1 cursor-pointer hover:underline"
                          >
                            {pickText(lang, product.name, product.nameEn)}
                          </h3>
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <div className="flex items-baseline gap-2">
                              <span className="text-sm font-bold font-mono-num">
                                {product.price} {currency}
                              </span>
                              {product.oldPrice && product.oldPrice > product.price && (
                                <>
                                  <span
                                    className="text-[11px] line-through font-mono-num"
                                    style={{ color: 'var(--store-muted)' }}
                                  >
                                    {product.oldPrice}
                                  </span>
                                  <span
                                    className="text-[10px] font-mono-num font-extrabold"
                                    style={{ color: 'var(--store-accent)' }}
                                  >
                                    -{Math.round(((product.oldPrice - product.price) / product.oldPrice) * 100)}%
                                  </span>
                                </>
                              )}
                            </div>

                            {!product.inStock ? (
                              <span className="text-[11px] font-semibold" style={{ color: 'var(--store-muted)' }}>
                                {t.outOfStock}
                              </span>
                            ) : qty > 0 ? (
                              <div
                                className="flex items-center border"
                                style={{
                                  borderColor: 'var(--store-accent)',
                                  borderRadius: 'var(--store-radius)',
                                }}
                              >
                                <motion.button
                                  type="button"
                                  whileTap={{ scale: 0.85 }}
                                  onClick={() => updateCartQty(product.id, -1)}
                                  className="w-7 h-7 flex items-center justify-center cursor-pointer"
                                  aria-label="-"
                                >
                                  <Minus className="w-3 h-3" />
                                </motion.button>
                                <motion.span
                                  key={qty}
                                  initial={{ scale: 1.3 }}
                                  animate={{ scale: 1 }}
                                  className="w-6 text-center text-xs font-mono-num font-bold"
                                >
                                  {qty}
                                </motion.span>
                                <motion.button
                                  type="button"
                                  whileTap={{ scale: 0.85 }}
                                  onClick={() => updateCartQty(product.id, 1)}
                                  className="w-7 h-7 flex items-center justify-center cursor-pointer"
                                  aria-label="+"
                                >
                                  <Plus className="w-3 h-3" />
                                </motion.button>
                              </div>
                            ) : (
                              <motion.button
                                type="button"
                                whileHover={{ scale: 1.05 }}
                                whileTap={{ scale: 0.92 }}
                                onClick={() => addToCart(product, 1)}
                                className="px-3 py-1.5 text-xs font-bold cursor-pointer whitespace-nowrap"
                                style={{
                                  backgroundColor: 'var(--store-accent)',
                                  color: 'var(--store-accent-ink)',
                                  borderRadius: 'var(--store-radius)',
                                  boxShadow: 'var(--store-glow-btn)',
                                }}
                              >
                                {t.addShort}
                              </motion.button>
                            )}
                          </div>
                        </div>
                      </motion.article>
                    );
                  })}
                </motion.div>
              ) : (
                <motion.div className="grid grid-cols-2 lg:grid-cols-3 gap-6">
                  {displayedProducts.map((product, index) => {
                    const qty = getCartQuantity(product.id);
                    const catName = categoryMap.get(product.categoryId) || '';
                    const isFav = favorites.has(product.id);
                    const isBentoLead =
                      effectiveTheme.layoutMode === 'bento' && index === 0 && displayedProducts.length >= 4;

                    return (
                      <motion.article
                        key={product.id}
                        initial={{ opacity: 0, y: 22, scale: 0.96 }}
                        whileInView={{ opacity: 1, y: 0, scale: 1 }}
                        viewport={{ once: false, amount: 0.16, margin: '-32px 0px -32px 0px' }}
                        transition={{
                          duration: 0.16,
                          delay: Math.min((index % 4) * 0.025, 0.06),
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        whileHover={{ y: -5 }}
                        className={`border overflow-hidden flex flex-col justify-between group ${
                          isBentoLead ? 'lg:col-span-2 lg:grid lg:grid-cols-2' : ''
                        }`}
                        style={{
                          backgroundColor: 'var(--store-surface)',
                          borderColor: 'var(--store-border)',
                          borderRadius: 'var(--store-radius-lg)',
                        }}
                      >
                        <div
                          className={`relative w-full overflow-hidden ${
                            isBentoLead ? 'aspect-[4/3] lg:aspect-auto lg:h-full' : 'aspect-[4/3]'
                          }`}
                          style={{ backgroundColor: 'var(--store-surface-alt)' }}
                        >
                          <button
                            type="button"
                            onClick={() => setQuickViewProduct(product)}
                            className="w-full h-full block cursor-pointer"
                          >
                            <ProductVisual
                              src={product.image}
                              alt={pickText(lang, product.name, product.nameEn)}
                              className="w-full h-full transition-transform duration-300 group-hover:scale-[1.06]"
                            />
                          </button>

                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.8 }}
                            animate={{ scale: isFav ? [1, 1.32, 1] : 1 }}
                            transition={{ duration: 0.25 }}
                            onClick={() => toggleFavorite(product.id)}
                            aria-label="Favorite"
                            className="absolute top-3 end-3 w-9 h-9 flex items-center justify-center border backdrop-blur-sm cursor-pointer"
                            style={{
                              backgroundColor: 'var(--store-surface)',
                              borderColor: 'var(--store-border)',
                              borderRadius: '99px',
                            }}
                          >
                            <Heart
                              className="w-4 h-4"
                              fill={isFav ? tokens.accent : 'none'}
                              style={{ color: isFav ? tokens.accent : 'var(--store-muted)' }}
                            />
                          </motion.button>
                        </div>

                        <div className="p-5 flex flex-col justify-between gap-4 flex-1">
                          <div className="space-y-2">
                            <div
                              className="flex items-center justify-between gap-2 text-xs"
                              style={{ color: 'var(--store-muted)' }}
                            >
                              <span className="truncate">
                                {catName} · {pickText(lang, product.unit, product.unitEn)}
                              </span>
                              {pickText(lang, product.badge, product.badgeEn) && (
                                <span className="font-bold shrink-0" style={{ color: 'var(--store-accent)' }}>
                                  {pickText(lang, product.badge, product.badgeEn)}
                                </span>
                              )}
                            </div>

                            <h3
                              onClick={() => setQuickViewProduct(product)}
                              className="text-base font-bold leading-snug cursor-pointer hover:underline"
                            >
                              {pickText(lang, product.name, product.nameEn)}
                            </h3>

                            {isBentoLead && (
                              <p className="text-xs leading-relaxed line-clamp-2" style={{ color: 'var(--store-muted)' }}>
                                {pickText(lang, product.description, product.descriptionEn)}
                              </p>
                            )}
                          </div>

                          <div
                            className="flex items-center justify-between gap-3 pt-3 border-t"
                            style={{ borderColor: 'var(--store-border)' }}
                          >
                            <div className="flex items-baseline gap-2">
                              <span className="text-base font-extrabold font-mono-num">
                                {product.price} {currency}
                              </span>
                              {product.oldPrice && product.oldPrice > product.price && (
                                <>
                                  <span
                                    className="text-xs line-through font-mono-num"
                                    style={{ color: 'var(--store-muted)' }}
                                  >
                                    {product.oldPrice}
                                  </span>
                                  <span
                                    className="text-[11px] font-mono-num font-extrabold"
                                    style={{ color: 'var(--store-accent)' }}
                                  >
                                    -{Math.round(((product.oldPrice - product.price) / product.oldPrice) * 100)}%
                                  </span>
                                </>
                              )}
                            </div>

                            {!product.inStock ? (
                              <span className="text-xs font-semibold" style={{ color: 'var(--store-muted)' }}>
                                {t.outOfStock}
                              </span>
                            ) : qty > 0 ? (
                              <div
                                className="flex items-center border"
                                style={{
                                  borderColor: 'var(--store-accent)',
                                  borderRadius: 'var(--store-radius)',
                                }}
                              >
                                <motion.button
                                  type="button"
                                  whileTap={{ scale: 0.85 }}
                                  onClick={() => updateCartQty(product.id, -1)}
                                  className="w-9 h-9 flex items-center justify-center hover:opacity-75 cursor-pointer"
                                  aria-label="-"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </motion.button>
                                <motion.span
                                  key={qty}
                                  initial={{ scale: 1.3 }}
                                  animate={{ scale: 1 }}
                                  className="w-8 text-center text-xs font-mono-num font-bold"
                                >
                                  {qty}
                                </motion.span>
                                <motion.button
                                  type="button"
                                  whileTap={{ scale: 0.85 }}
                                  onClick={() => updateCartQty(product.id, 1)}
                                  className="w-9 h-9 flex items-center justify-center hover:opacity-75 cursor-pointer"
                                  aria-label="+"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </motion.button>
                              </div>
                            ) : (
                              <motion.button
                                type="button"
                                whileHover={{ scale: 1.05 }}
                                whileTap={{ scale: 0.93 }}
                                onClick={() => addToCart(product, 1)}
                                className="px-4 py-2 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                                style={{
                                  backgroundColor: 'var(--store-accent)',
                                  color: 'var(--store-accent-ink)',
                                  borderRadius: 'var(--store-radius)',
                                  boxShadow: 'var(--store-glow-btn)',
                                }}
                              >
                                {t.addToCart}
                              </motion.button>
                            )}
                          </div>
                        </div>
                      </motion.article>
                    );
                  })}
                </motion.div>
              )}

              {filteredProducts.length > visibleLimit && (
                <div className="pt-2 flex justify-center">
                  <motion.button
                    type="button"
                    whileHover={{ y: -2, scale: 1.02 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => setVisibleLimit((v) => v + 18)}
                    className="px-6 py-2.5 text-xs font-bold border hover:opacity-90 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--store-surface)',
                      color: 'var(--store-ink)',
                      borderColor: 'var(--store-border)',
                      borderRadius: 'var(--store-radius)',
                    }}
                  >
                    {t.showMore} ({filteredProducts.length - visibleLimit})
                  </motion.button>
                </div>
              )}
            </motion.section>
          )}

          {/* DELIVERY & PICKUP VIEW */}
          {activeView === 'delivery' && (
            <motion.section
              key="desktop-view-delivery"
              id="delivery"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
              className="max-w-[1280px] mx-auto px-8 py-10 space-y-6"
            >
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => switchView('home')}
                  className="text-xs font-bold hover:underline cursor-pointer"
                  style={{ color: 'var(--store-accent)' }}
                >
                  {t.mHome}
                </button>
                <span style={{ color: 'var(--store-muted)' }}>/</span>
                <h2 className="text-2xl font-extrabold tracking-tight">{t.navDelivery}</h2>
              </div>

              <motion.div className="grid grid-cols-12 gap-6 items-stretch">
                <ScrollRevealCard
                  delay={0}
                  className="col-span-7 border p-8 space-y-5"
                  style={{
                    backgroundColor: 'var(--store-surface)',
                    borderColor: 'var(--store-border)',
                    borderRadius: 'var(--store-radius-lg)',
                  }}
                >
                  <div className="flex items-center justify-between gap-4">
                    <div className="space-y-1">
                      <h3 className="text-xl font-extrabold">{t.zonesTitle}</h3>
                      <p className="text-xs" style={{ color: 'var(--store-muted)' }}>
                        {t.zonesSub} {settings.freeDeliveryThreshold} {currency} {t.zonesOrMore}
                      </p>
                    </div>
                    <MapPin className="w-5 h-5 shrink-0" style={{ color: 'var(--store-accent)' }} />
                  </div>

                  <div className="divide-y" style={{ borderColor: 'var(--store-border)' }}>
                    {deliveryZones.length === 0 ? (
                      <p className="py-3 text-xs" style={{ color: 'var(--store-muted)' }}>
                        {lang === 'en' ? 'No delivery zones added currently.' : 'لا توجد مناطق توصيل مضافة حالياً.'}
                      </p>
                    ) : (
                      deliveryZones.map((zone, idx) => (
                        <motion.div
                          key={zone.id}
                          initial={{ opacity: 0, x: lang === 'ar' ? 16 : -16 }}
                          whileInView={{ opacity: 1, x: 0 }}
                          viewport={{ once: false, amount: 0.18, margin: '-24px 0px -24px 0px' }}
                          transition={{ duration: 0.15, delay: Math.min(idx * 0.02, 0.06) }}
                          whileHover={{ x: lang === 'ar' ? -4 : 4 }}
                          className="py-3.5 flex items-center justify-between gap-4 text-sm"
                          style={{ borderColor: 'var(--store-border)' }}
                        >
                          <span className="font-semibold">{pickText(lang, zone.name, zone.nameEn)}</span>
                          <div className="flex items-center gap-4 text-xs">
                            <span style={{ color: 'var(--store-muted)' }}>
                              {pickText(lang, zone.eta, zone.etaEn)}
                            </span>
                            <span className="font-mono-num font-bold">
                              {zone.fee} {currency}
                            </span>
                          </div>
                        </motion.div>
                      ))
                    )}
                  </div>

                  {pickupLocations.length > 0 && (
                    <div className="pt-5 border-t space-y-3" style={{ borderColor: 'var(--store-border)' }}>
                      <h3 className="text-base font-extrabold">{t.pickupLocationsTitle}</h3>
                      <div className="divide-y" style={{ borderColor: 'var(--store-border)' }}>
                        {pickupLocations.map((loc, idx) => (
                          <motion.div
                            key={loc.id}
                            initial={{ opacity: 0, x: lang === 'ar' ? 16 : -16 }}
                            whileInView={{ opacity: 1, x: 0 }}
                            viewport={{ once: false, amount: 0.18, margin: '-24px 0px -24px 0px' }}
                            transition={{ duration: 0.15, delay: Math.min(idx * 0.02, 0.06) }}
                            whileHover={{ x: lang === 'ar' ? -4 : 4 }}
                            className="py-3 flex items-start justify-between gap-4 text-sm"
                            style={{ borderColor: 'var(--store-border)' }}
                          >
                            <div className="space-y-0.5">
                              <div className="font-semibold">{pickText(lang, loc.name, loc.nameEn)}</div>
                              <div className="text-xs" style={{ color: 'var(--store-muted)' }}>
                                {pickText(lang, loc.address, loc.addressEn)}
                                {pickText(lang, loc.hours, loc.hoursEn)
                                  ? ` · ${pickText(lang, loc.hours, loc.hoursEn)}`
                                  : ''}
                              </div>
                            </div>
                            <span className="text-xs font-bold shrink-0" style={{ color: 'var(--store-accent)' }}>
                              {t.free}
                            </span>
                          </motion.div>
                        ))}
                      </div>
                    </div>
                  )}
                </ScrollRevealCard>

                <ScrollRevealCard
                  delay={0.04}
                  className="col-span-5 border p-8 flex flex-col justify-between gap-6"
                  style={{
                    backgroundColor: 'var(--store-surface)',
                    borderColor: 'var(--store-border)',
                    borderRadius: 'var(--store-radius-lg)',
                  }}
                >
                  <div className="space-y-5">
                    <h3 className="text-xl font-extrabold">{t.stepsTitle}</h3>
                    <div className="relative space-y-5 text-sm ps-6">
                      <motion.div
                        aria-hidden="true"
                        initial={{ scaleY: 0 }}
                        whileInView={{ scaleY: 1 }}
                        viewport={{ once: false, amount: 0.18, margin: '-20px 0px -20px 0px' }}
                        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                        className="absolute top-2 bottom-2 start-2 w-[2px]"
                        style={{ transformOrigin: 'top center', backgroundColor: 'var(--store-accent)' }}
                      />
                      {[
                        { title: t.step1Title, desc: t.step1Desc },
                        { title: t.step2Title, desc: t.step2Desc },
                        { title: t.step3Title, desc: t.step3Desc },
                      ].map((step, idx) => (
                        <motion.div
                          key={step.title}
                          initial={{ opacity: 0, y: 12 }}
                          whileInView={{ opacity: 1, y: 0 }}
                          viewport={{ once: false, amount: 0.18, margin: '-24px 0px -24px 0px' }}
                          transition={{ duration: 0.16, delay: idx * 0.03 }}
                          className="relative space-y-1"
                        >
                          <span
                            aria-hidden="true"
                            className="absolute -start-[21px] top-1 w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: 'var(--store-accent)' }}
                          />
                          <div className="font-bold">{step.title}</div>
                          <p className="text-xs leading-relaxed" style={{ color: 'var(--store-muted)' }}>
                            {step.desc}
                          </p>
                        </motion.div>
                      ))}
                    </div>
                  </div>

                  <motion.button
                    type="button"
                    whileHover={{ y: -2, scale: 1.02 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => setCartOpen(true)}
                    className="w-full py-3 px-4 text-xs font-bold cursor-pointer"
                    style={{
                      backgroundColor: 'var(--store-accent)',
                      color: 'var(--store-accent-ink)',
                      borderRadius: 'var(--store-radius)',
                      boxShadow: 'var(--store-glow-btn)',
                    }}
                  >
                    {t.openCart} ({totalItemsInCart})
                  </motion.button>
                </ScrollRevealCard>
              </motion.div>
            </motion.section>
          )}
          </AnimatePresence>
        </div>

        {/* Quiet 1-Line Minimal Footer */}
        <footer
          className="border-t"
          style={{
            backgroundColor: 'var(--store-surface)',
            borderColor: 'var(--store-border)',
          }}
        >
          <div className="max-w-[1280px] mx-auto px-8 py-4 flex items-center justify-between gap-4 text-xs" style={{ color: 'var(--store-muted)' }}>
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="font-bold" style={{ color: 'var(--store-ink)' }}>
                {storeName}
              </span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{pickText(lang, settings.footerNote, settings.footerNoteEn)}</span>
            </div>

            <div className="flex items-center gap-5 shrink-0">
              <a href={directWhatsAppUrl} target="_blank" rel="noopener noreferrer" className="hover:underline">
                {t.whatsappChat}
              </a>
              <button
                type="button"
                onClick={onNavigateAdmin}
                className="font-bold hover:underline cursor-pointer"
                style={{ color: 'var(--store-ink)' }}
              >
                {t.adminAccess}
              </button>
            </div>
          </div>
        </footer>
      </div>

      {/* Floating Scroll-to-Top Action */}
      <AnimatePresence>
        {showScrollTop && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 16, scale: 0.85 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.85 }}
            whileHover={{ y: -3, scale: 1.08 }}
            whileTap={{ scale: 0.92 }}
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            aria-label="Scroll to top"
            className="hidden md:flex fixed bottom-6 right-6 z-30 w-11 h-11 border items-center justify-center cursor-pointer shadow-lg"
            style={{
              backgroundColor: 'var(--store-surface)',
              color: 'var(--store-accent)',
              borderColor: 'var(--store-border)',
              borderRadius: '99px',
            }}
          >
            <motion.span
              animate={{ y: scrollDir === 'up' ? [-2, 2, -2] : [0, -3, 0] }}
              transition={{ duration: 0.65, repeat: Infinity, ease: 'easeInOut' }}
              className="inline-flex"
            >
              <ArrowUp className="w-4 h-4" />
            </motion.span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* Shared Cart, Quick View & Zizo Assistant */}
      <CartDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        items={cart}
        settings={settings}
        deliveryZones={deliveryZones}
        pickupLocations={pickupLocations}
        activePromos={promoCodes}
        pendingPromoCode={pendingPromoCode}
        onClearPendingPromo={() => setPendingPromoCode(null)}
        lang={lang}
        recentOrders={recentOrders}
        onOrderCreated={(order) =>
          setRecentOrders((prev) => [order, ...prev.filter((o) => o.id !== order.id)].slice(0, 5))
        }
        onReorder={handleReorderItems}
        onUpdateQty={updateCartQty}
        onRemoveItem={removeCartItem}
        onClearCart={() => setCart([])}
      />

      <ProductModal
        product={quickViewProduct}
        categoryName={quickViewProduct ? categoryMap.get(quickViewProduct.categoryId) || '' : ''}
        currency={currency}
        lang={lang}
        settings={settings}
        onClose={() => setQuickViewProduct(null)}
        onAddToCart={addToCart}
      />

      <AiAssistantWidget
        products={products}
        currency={currency}
        settings={settings}
        lang={lang}
        cart={cart}
        deliveryZones={deliveryZones}
        pickupLocations={pickupLocations}
        onAddToCart={addToCart}
        onQuickViewProduct={setQuickViewProduct}
        cartItemCount={totalItemsInCart}
        overlayOpen={cartOpen || sideNavOpen || mobileDrawerOpen || Boolean(quickViewProduct)}
        contextView={`${activeView}-${mobileTabView}-${selectedCategory}-${dealsOnly}-${showFavoritesOnly}`}
      />
    </div>
  );
}
