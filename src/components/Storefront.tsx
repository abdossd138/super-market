import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useScroll, useSpring, useTransform } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Clock,
  Globe,
  Heart,
  MapPin,
  MessageCircle,
  Minus,
  Moon,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Sun,
  Truck,
  X,
} from 'lucide-react';
import type { AppLang, Product, PublicStorePayload, RadiusStyle } from '../types/store';
import { UI_COPY, pickText } from '../utils/i18n';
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

const RADIUS_MAP: Record<RadiusStyle, { sm: string; lg: string }> = {
  sharp: { sm: '4px', lg: '6px' },
  modern: { sm: '12px', lg: '18px' },
  soft: { sm: '20px', lg: '28px' },
};

export function Storefront({ data, onNavigateAdmin }: StorefrontProps) {
  const { settings, activeTheme, themes, categories, products, deliveryZones } = data;

  const [lang, setLang] = useState<AppLang>(settings.defaultLang || 'ar');
  const [modeOverride, setModeOverride] = useState<'auto' | 'dark' | 'light'>('auto');

  useEffect(() => {
    setLang(settings.defaultLang || 'ar');
  }, [settings.defaultLang]);

  useEffect(() => {
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
  }, [lang]);

  // Resolve effective theme when user toggles Light/Dark live on the storefront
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
  const t = UI_COPY[lang];
  const currency = pickText(lang, settings.currency, settings.currencyEn);
  const storeName = pickText(lang, settings.storeName, settings.storeNameEn);

  const [dismissAnnouncement, setDismissAnnouncement] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'default' | 'price_asc' | 'price_desc'>('default');
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  const [favorites, setFavorites] = useState<Set<string>>(() => new Set());
  const [visibleLimit, setVisibleLimit] = useState(24);

  const [cart, setCart] = useState<CartEntry[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);

  const { scrollY, scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, { stiffness: 260, damping: 32, restDelta: 0.001 });
  const heroCardY = useTransform(scrollY, [0, 460], [0, 22]);
  const heroCardScale = useTransform(scrollY, [0, 460], [1, 0.975]);
  const heroCardOpacity = useTransform(scrollY, [0, 520], [1, 0.88]);
  const heroMediaY = useTransform(scrollY, [0, 460], [0, 28]);
  const heroMediaScale = useTransform(scrollY, [0, 460], [1, 1.06]);

  useEffect(() => {
    const onScroll = () => {
      setShowScrollTop(window.scrollY > 480);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const categoryMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) map.set(c.id, pickText(lang, c.name, c.nameEn));
    return map;
  }, [categories, lang]);

  useEffect(() => {
    setVisibleLimit(24);
  }, [selectedCategory, searchQuery, showFavoritesOnly]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = products.filter((p) => {
      if (showFavoritesOnly && !favorites.has(p.id)) return false;
      const matchCat = selectedCategory === 'all' || p.categoryId === selectedCategory;
      const pName = `${p.name} ${p.nameEn} ${p.brand || ''} ${p.brandEn || ''}`.toLowerCase();
      const pDesc = `${p.description} ${p.descriptionEn}`.toLowerCase();
      const matchSearch =
        !q ||
        pName.includes(q) ||
        pDesc.includes(q) ||
        (categoryMap.get(p.categoryId) || '').toLowerCase().includes(q);
      return matchCat && matchSearch;
    });

    if (sortBy === 'price_asc') {
      list = [...list].sort((a, b) => a.price - b.price);
    } else if (sortBy === 'price_desc') {
      list = [...list].sort((a, b) => b.price - a.price);
    } else {
      list = [...list].sort((a, b) => Number(b.featured) - Number(a.featured));
    }
    return list;
  }, [products, selectedCategory, searchQuery, sortBy, categoryMap, showFavoritesOnly, favorites]);

  const displayedProducts = useMemo(
    () => filteredProducts.slice(0, visibleLimit),
    [filteredProducts, visibleLimit]
  );

  const totalItemsInCart = useMemo(
    () => cart.reduce((sum, entry) => sum + entry.quantity, 0),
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

  return (
    <div
      className="min-h-screen transition-colors duration-200 overflow-x-hidden"
      style={{
        ...themeVars,
        backgroundColor: 'var(--store-bg)',
        color: 'var(--store-ink)',
      }}
    >
      {/* Top Scroll-Down Progress Bar */}
      <motion.div
        aria-hidden="true"
        className="fixed top-0 inset-x-0 h-[3px] z-50 pointer-events-none"
        style={{
          scaleX: smoothProgress,
          transformOrigin: lang === 'ar' ? 'right center' : 'left center',
          background: `linear-gradient(90deg, ${tokens.accent}, ${tokens.accentSecondary}, ${tokens.accent})`,
          boxShadow: glow !== 'none' ? `0 0 12px ${tokens.accent}` : undefined,
        }}
      />

      {/* DEDICATED MOBILE DESIGN (< 768px) */}
      <MobileStorefront
        settings={settings}
        activeTheme={effectiveTheme}
        categories={categories}
        filteredProducts={filteredProducts}
        categoryMap={categoryMap}
        deliveryZones={deliveryZones}
        lang={lang}
        isDark={tokens.isDark}
        selectedCategory={selectedCategory}
        searchQuery={searchQuery}
        showFavoritesOnly={showFavoritesOnly}
        favorites={favorites}
        cart={cart}
        onToggleLang={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
        onToggleDark={() => setModeOverride(tokens.isDark ? 'light' : 'dark')}
        onSelectCategory={setSelectedCategory}
        onSearchChange={setSearchQuery}
        onToggleFavoritesOnly={() => setShowFavoritesOnly((v) => !v)}
        onToggleFavorite={toggleFavorite}
        onQuickView={setQuickViewProduct}
        onAddToCart={(p) => addToCart(p, 1)}
        onUpdateQty={updateCartQty}
        onOpenCart={() => setCartOpen(true)}
        onNavigateAdmin={onNavigateAdmin}
      />

      {/* DEDICATED DESKTOP DESIGN (>= 768px) */}
      <div className="hidden md:block">
        {/* Slim Announcement Bar (<= 36px) */}
        <AnimatePresence>
          {settings.showAnnouncement &&
            pickText(lang, settings.announcementText, settings.announcementTextEn) &&
            !dismissAnnouncement && (
              <motion.div
                initial={{ opacity: 0, y: -24 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -24 }}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                className="h-9 px-4 flex items-center justify-center relative text-xs font-bold overflow-hidden"
                style={{
                  backgroundColor: 'var(--store-accent)',
                  color: 'var(--store-accent-ink)',
                }}
              >
                <p className="truncate px-8">
                  {pickText(lang, settings.announcementText, settings.announcementTextEn)}
                </p>
                <button
                  type="button"
                  onClick={() => setDismissAnnouncement(true)}
                  aria-label="Close announcement"
                  className="absolute left-3 p-1 opacity-80 hover:opacity-100 cursor-pointer transition-transform hover:scale-110"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </motion.div>
            )}
        </AnimatePresence>

        {/* Top Bar Contract: 1 Row, 3 Zones */}
        <header
          className="sticky top-0 z-30 border-b backdrop-blur-md transition-colors duration-200"
          style={{
            backgroundColor: tokens.isDark ? 'rgba(7,8,11,0.85)' : 'rgba(255,255,255,0.88)',
            borderColor: 'var(--store-border)',
          }}
        >
          <div className="max-w-[1280px] mx-auto px-8 h-16 flex items-center justify-between gap-8">
            {/* Zone 1: Logo + Brand Wordmark */}
            <motion.a
              href="#top"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              className="flex items-center gap-3 whitespace-nowrap shrink-0"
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
            </motion.a>

            {/* Zone 2: 4 Concise Single-Line Links */}
            <nav
              className="flex items-center gap-7 text-sm font-medium"
              style={{ color: 'var(--store-muted)' }}
            >
              <a href="#catalog" className="hover:underline underline-offset-4 whitespace-nowrap shrink-0 transition-colors">
                {t.navProducts}
              </a>
              <a href="#categories-bar" className="hover:underline underline-offset-4 whitespace-nowrap shrink-0 transition-colors">
                {t.navCategories}
              </a>
              <a href="#delivery" className="hover:underline underline-offset-4 whitespace-nowrap shrink-0 transition-colors">
                {t.navDelivery}
              </a>
              <button
                type="button"
                onClick={onNavigateAdmin}
                className="hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                {t.navAdmin}
              </button>
            </nav>

            {/* Zone 3: 1 Primary CTA */}
            <div className="shrink-0">
              <motion.button
                type="button"
                whileHover={{ y: -1.5, scale: 1.02 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => setCartOpen(true)}
                className="px-5 py-2.5 text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer relative overflow-hidden"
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
                  initial={{ scale: 1.35, opacity: 0.6 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 20 }}
                  className="font-mono-num"
                >
                  · {totalItemsInCart}
                </motion.span>
              </motion.button>
            </div>
          </div>
        </header>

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

        {/* Section 1: Hero Showcase + Controls + 4-Column Feature Strip */}
        <section id="top" className="max-w-[1280px] mx-auto px-8 pt-8 pb-10 space-y-6">
          {/* Quick Mode & Language Workspace Toolbar */}
          <div className="flex items-center justify-between gap-4">
            <div className="text-xs font-bold tracking-wide" style={{ color: 'var(--store-accent)' }}>
              {pickText(lang, settings.heroKicker, settings.heroKickerEn)}
            </div>

            <div className="flex items-center gap-2">
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
                className="px-3 py-1.5 text-xs font-bold border flex items-center gap-1.5 hover:opacity-85 cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--store-surface)',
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
                  backgroundColor: 'var(--store-surface)',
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

          {/* Neon Hero Card (Full-width when no media, split when admin uploads photo/video) */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="relative border overflow-hidden grid grid-cols-12 items-stretch"
            style={{
              backgroundColor: 'var(--store-surface)',
              borderColor: 'var(--store-border)',
              borderRadius: 'var(--store-radius-lg)',
              boxShadow: 'var(--store-glow-card)',
              y: heroCardY,
              scale: heroCardScale,
              opacity: heroCardOpacity,
            }}
          >
            {/* Architectural grid texture & top neon line */}
            <div
              aria-hidden="true"
              className={`hero-grid-pattern absolute inset-0 pointer-events-none ${
                tokens.isDark ? 'opacity-25' : 'opacity-45'
              }`}
            />
            <div
              aria-hidden="true"
              className="absolute top-0 inset-x-0 h-[3px] pointer-events-none"
              style={{
                background: `linear-gradient(90deg, ${tokens.accent}, ${tokens.accentSecondary}, ${tokens.accent})`,
              }}
            />

            {glow !== 'none' && (
              <>
                <motion.div
                  animate={{ x: [0, 18, -10, 0], y: [0, -14, 10, 0], scale: [1, 1.08, 0.96, 1] }}
                  transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
                  className="absolute -top-24 -right-24 w-80 h-80 rounded-full blur-3xl pointer-events-none opacity-25"
                  style={{ backgroundColor: tokens.accent }}
                />
                <motion.div
                  animate={{ x: [0, -20, 12, 0], y: [0, 14, -12, 0], scale: [1, 0.94, 1.07, 1] }}
                  transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }}
                  className="absolute -bottom-24 left-1/4 w-72 h-72 rounded-full blur-3xl pointer-events-none opacity-20"
                  style={{ backgroundColor: tokens.accentSecondary }}
                />
              </>
            )}

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
              className={`relative p-10 lg:p-12 flex flex-col justify-between gap-8 ${
                hasHeroMedia ? 'col-span-6' : 'col-span-12 max-w-4xl'
              }`}
            >
              <div className="space-y-5">
                <motion.h1
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.48, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
                  className="font-extrabold leading-[1.15] tracking-tight"
                  style={{
                    fontSize: hasHeroMedia ? 'clamp(2.15rem, 3.4vw, 3.25rem)' : 'clamp(2.4rem, 4.1vw, 3.75rem)',
                    textWrap: 'balance',
                  }}
                >
                  {pickText(lang, settings.heroHeadline, settings.heroHeadlineEn)}
                </motion.h1>
                <motion.p
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, delay: 0.14, ease: [0.16, 1, 0.3, 1] }}
                  className="text-base leading-relaxed max-w-2xl"
                  style={{ color: 'var(--store-muted)' }}
                >
                  {pickText(lang, settings.heroSubheadline, settings.heroSubheadlineEn)}
                </motion.p>
              </div>

              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.42, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="flex flex-wrap items-center gap-3.5"
              >
                <motion.a
                  href="#catalog"
                  whileHover={{ y: -2, scale: 1.02 }}
                  whileTap={{ scale: 0.96 }}
                  className="relative overflow-hidden px-6 py-3.5 text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0"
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
                  <span className="relative z-10">{pickText(lang, settings.heroCtaLabel, settings.heroCtaLabelEn)}</span>
                  <ArrowIcon className="w-4 h-4 relative z-10" />
                </motion.a>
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
              </motion.div>
            </motion.div>

            {hasHeroMedia && (
              <motion.div
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                className="col-span-6 min-h-[420px] relative overflow-hidden"
                style={{
                  backgroundColor: 'var(--store-surface-alt)',
                  y: heroMediaY,
                  scale: heroMediaScale,
                }}
              >
                <ProductVisual
                  src={settings.heroImage}
                  alt={storeName}
                  fit="cover"
                  className="w-full h-full absolute inset-0"
                />
              </motion.div>
            )}
          </motion.div>

          {/* 4-Column Feature Strip */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.42, delay: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="grid grid-cols-4 border divide-x rtl:divide-x-reverse overflow-hidden"
            style={{
              backgroundColor: 'var(--store-surface)',
              borderColor: 'var(--store-border)',
              borderRadius: 'var(--store-radius)',
            }}
          >
            <div className="p-5 flex items-center gap-3.5 transition-transform duration-200 hover:-translate-y-0.5" style={{ borderColor: 'var(--store-border)' }}>
              <Truck className="w-5 h-5 shrink-0" style={{ color: 'var(--store-accent)' }} />
              <div>
                <div className="text-xs font-bold">{t.deliveryIn}</div>
                <div className="text-xs font-mono-num" style={{ color: 'var(--store-muted)' }}>
                  {pickText(lang, settings.deliveryTimeEstimate, settings.deliveryTimeEstimateEn)}
                </div>
              </div>
            </div>
            <div className="p-5 flex items-center gap-3.5 transition-transform duration-200 hover:-translate-y-0.5" style={{ borderColor: 'var(--store-border)' }}>
              <Sparkles className="w-5 h-5 shrink-0" style={{ color: 'var(--store-accent)' }} />
              <div>
                <div className="text-xs font-bold">{t.freeShipping}</div>
                <div className="text-xs font-mono-num" style={{ color: 'var(--store-muted)' }}>
                  {t.freeOver} {settings.freeDeliveryThreshold} {currency}
                </div>
              </div>
            </div>
            <div className="p-5 flex items-center gap-3.5 transition-transform duration-200 hover:-translate-y-0.5" style={{ borderColor: 'var(--store-border)' }}>
              <MessageCircle className="w-5 h-5 shrink-0" style={{ color: 'var(--store-accent)' }} />
              <div>
                <div className="text-xs font-bold">{t.whatsappOrder}</div>
                <div className="text-xs" style={{ color: 'var(--store-muted)' }}>
                  {t.fastDirect}
                </div>
              </div>
            </div>
            <div className="p-5 flex items-center gap-3.5 transition-transform duration-200 hover:-translate-y-0.5" style={{ borderColor: 'var(--store-border)' }}>
              <Clock className="w-5 h-5 shrink-0" style={{ color: 'var(--store-accent)' }} />
              <div>
                <div className="text-xs font-bold">{t.storeStatus}</div>
                <div className="text-xs" style={{ color: 'var(--store-muted)' }}>
                  {settings.isStoreOpen ? t.openNow : t.closedNow}
                </div>
              </div>
            </div>
          </motion.div>
          {/* Kinetic Marquee Highlights Ticker */}
          <div
            className="border overflow-hidden py-2.5"
            style={{
              backgroundColor: 'var(--store-surface-alt)',
              borderColor: 'var(--store-border)',
              borderRadius: 'var(--store-radius)',
            }}
          >
            <div
              className={`marquee-track flex w-max items-center gap-8 text-xs font-bold whitespace-nowrap ${
                lang === 'ar' ? 'animate-marquee-rtl' : 'animate-marquee-ltr'
              }`}
              style={{ color: 'var(--store-muted)' }}
            >
              {[0, 1].map((dup) => (
                <div key={dup} className="flex items-center gap-8 px-4">
                  <span style={{ color: 'var(--store-ink)' }}>
                    {products.length.toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US')}{' '}
                    {lang === 'ar' ? 'منتج سوبر ماركت أصلي' : 'Real Supermarket Items'}
                  </span>
                  <span style={{ color: 'var(--store-accent)' }}>✦</span>
                  <span>
                    {t.deliveryIn}:{' '}
                    {pickText(lang, settings.deliveryTimeEstimate, settings.deliveryTimeEstimateEn)}
                  </span>
                  <span style={{ color: 'var(--store-accent)' }}>✦</span>
                  <span>
                    {t.freeShipping} {t.freeOver} {settings.freeDeliveryThreshold} {currency}
                  </span>
                  <span style={{ color: 'var(--store-accent)' }}>✦</span>
                  <span>
                    {lang === 'ar'
                      ? 'دفع مرن: كاش · إنستاباي · محفظة إلكترونية'
                      : 'Flexible Pay: Cash · InstaPay · Wallet'}
                  </span>
                  <span style={{ color: 'var(--store-accent)' }}>✦</span>
                  <span>
                    {lang === 'ar'
                      ? 'تأكيد سريع مباشرة عبر واتساب'
                      : 'Instant WhatsApp Order Dispatch'}
                  </span>
                  <span style={{ color: 'var(--store-accent)' }}>✦</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Section 2: Catalog, Search & Interactive Category Filters */}
        <section id="catalog" className="max-w-[1280px] mx-auto px-8 py-8 space-y-6">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
            className="flex items-end justify-between gap-4"
          >
            <div className="space-y-1">
              <h2 className="text-3xl font-extrabold tracking-tight">{t.catalogTitle}</h2>
              <p className="text-sm" style={{ color: 'var(--store-muted)' }}>
                {t.catalogSub}
              </p>
            </div>

            <div className="flex items-center gap-3">
              <div className="relative w-64">
                <Search
                  className="w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--store-muted)' }}
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.searchPlaceholder}
                  className="w-full pr-10 pl-8 py-2.5 text-sm border outline-none transition-colors"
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
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 p-0.5 hover:opacity-75 cursor-pointer"
                    style={{ color: 'var(--store-muted)' }}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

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
                onClick={() => setShowFavoritesOnly((v) => !v)}
                className="px-3.5 py-2.5 text-xs font-bold border flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                style={{
                  backgroundColor: showFavoritesOnly ? 'var(--store-accent)' : 'var(--store-surface)',
                  color: showFavoritesOnly ? 'var(--store-accent-ink)' : 'var(--store-ink)',
                  borderColor: showFavoritesOnly ? 'var(--store-accent)' : 'var(--store-border)',
                  borderRadius: 'var(--store-radius)',
                  boxShadow: showFavoritesOnly ? 'var(--store-glow-btn)' : undefined,
                }}
              >
                <Heart className="w-3.5 h-3.5" fill={showFavoritesOnly ? 'currentColor' : 'none'} />
                <span>
                  {t.favoritesOnly} ({favorites.size})
                </span>
              </button>
            </div>
          </motion.div>

          {/* Architectural Category Selector Grid with Shared layoutId Highlight */}
          <div id="categories-bar" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <motion.button
              type="button"
              whileHover={{ y: -3, scale: 1.015 }}
              whileTap={{ scale: 0.97 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              onClick={() => {
                setSelectedCategory('all');
                setShowFavoritesOnly(false);
              }}
              className="relative p-3.5 border text-start flex items-center gap-3 cursor-pointer overflow-hidden"
              style={{
                backgroundColor: 'var(--store-surface)',
                color: 'var(--store-ink)',
                borderColor:
                  selectedCategory === 'all' && !showFavoritesOnly
                    ? 'var(--store-accent)'
                    : 'var(--store-border)',
                borderRadius: 'var(--store-radius)',
                boxShadow:
                  selectedCategory === 'all' && !showFavoritesOnly && glow !== 'none'
                    ? `0 0 18px -6px ${tokens.accent}66`
                    : undefined,
              }}
            >
              {selectedCategory === 'all' && !showFavoritesOnly && (
                <motion.span
                  layoutId="desktop-cat-active"
                  transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                  className="absolute inset-0 pointer-events-none"
                  style={{ backgroundColor: `${tokens.accent}18` }}
                />
              )}
              <span
                className="relative z-10 w-9 h-9 shrink-0 flex items-center justify-center transition-colors duration-200"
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
              <div className="relative z-10 min-w-0">
                <div className="text-xs font-bold truncate">{t.all}</div>
                <div className="text-[11px] font-mono-num" style={{ color: 'var(--store-muted)' }}>
                  {products.length}
                </div>
              </div>
            </motion.button>

            {categories.map((cat, catIdx) => {
              const count = products.filter((p) => p.categoryId === cat.id).length;
              const active = selectedCategory === cat.id && !showFavoritesOnly;
              return (
                <motion.button
                  key={cat.id}
                  type="button"
                  initial={{ opacity: 0, y: 16, scale: 0.95 }}
                  whileInView={{ opacity: 1, y: 0, scale: 1 }}
                  viewport={{ once: true, amount: 0.1 }}
                  whileHover={{ y: -3, scale: 1.015 }}
                  whileTap={{ scale: 0.97 }}
                  transition={{
                    duration: 0.28,
                    delay: Math.min((catIdx % 5) * 0.04, 0.18),
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  onClick={() => {
                    setSelectedCategory(cat.id);
                    setShowFavoritesOnly(false);
                  }}
                  className="relative p-3.5 border text-start flex items-center gap-3 cursor-pointer overflow-hidden"
                  style={{
                    backgroundColor: 'var(--store-surface)',
                    color: 'var(--store-ink)',
                    borderColor: active ? 'var(--store-accent)' : 'var(--store-border)',
                    borderRadius: 'var(--store-radius)',
                    boxShadow:
                      active && glow !== 'none' ? `0 0 18px -6px ${tokens.accent}66` : undefined,
                  }}
                >
                  {active && (
                    <motion.span
                      layoutId="desktop-cat-active"
                      transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                      className="absolute inset-0 pointer-events-none"
                      style={{ backgroundColor: `${tokens.accent}18` }}
                    />
                  )}
                  <span
                    className="relative z-10 w-9 h-9 shrink-0 flex items-center justify-center transition-colors duration-200"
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
                  <div className="relative z-10 min-w-0">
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
            <motion.div
              key={`express-${selectedCategory}-${sortBy}-${showFavoritesOnly}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              className="grid grid-cols-2 lg:grid-cols-3 gap-4"
            >
              {displayedProducts.map((product, index) => {
                const qty = getCartQuantity(product.id);
                const catName = categoryMap.get(product.categoryId) || '';
                return (
                  <motion.article
                    key={product.id}
                    initial={{ opacity: 0, y: 26, scale: 0.95, filter: 'blur(4px)' }}
                    whileInView={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
                    whileHover={{ y: -3 }}
                    viewport={{ once: true, amount: 0.06 }}
                    transition={{
                      duration: 0.36,
                      delay: Math.min((index % 6) * 0.035, 0.16),
                      ease: [0.16, 1, 0.3, 1],
                    }}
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
                          <motion.div
                            initial={{ scale: 0.9, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            transition={{ type: 'spring', stiffness: 450, damping: 26 }}
                            className="flex items-center border"
                            style={{
                              borderColor: 'var(--store-accent)',
                              borderRadius: 'var(--store-radius)',
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => updateCartQty(product.id, -1)}
                              className="w-7 h-7 flex items-center justify-center cursor-pointer active:scale-90 transition-transform"
                              aria-label="-"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <motion.span
                              key={qty}
                              initial={{ scale: 1.25 }}
                              animate={{ scale: 1 }}
                              className="w-6 text-center text-xs font-mono-num font-bold"
                            >
                              {qty}
                            </motion.span>
                            <button
                              type="button"
                              onClick={() => updateCartQty(product.id, 1)}
                              className="w-7 h-7 flex items-center justify-center cursor-pointer active:scale-90 transition-transform"
                              aria-label="+"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </motion.div>
                        ) : (
                          <motion.button
                            type="button"
                            whileHover={{ scale: 1.04 }}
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
            <motion.div
              key={`grid-${selectedCategory}-${sortBy}-${showFavoritesOnly}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              className="grid grid-cols-2 lg:grid-cols-3 gap-6"
            >
              {displayedProducts.map((product, index) => {
                const qty = getCartQuantity(product.id);
                const catName = categoryMap.get(product.categoryId) || '';
                const isFav = favorites.has(product.id);
                const isBentoLead =
                  effectiveTheme.layoutMode === 'bento' && index === 0 && displayedProducts.length >= 4;

                return (
                  <motion.article
                    key={product.id}
                    initial={{ opacity: 0, y: 28, scale: 0.95, filter: 'blur(4px)' }}
                    whileInView={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
                    whileHover={{ y: -4 }}
                    viewport={{ once: true, amount: 0.06 }}
                    transition={{
                      duration: 0.38,
                      delay: Math.min((index % 3) * 0.045, 0.16),
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    className={`border overflow-hidden flex flex-col justify-between group ${
                      isBentoLead ? 'lg:col-span-2 lg:grid lg:grid-cols-2' : ''
                    }`}
                    style={{
                      backgroundColor: 'var(--store-surface)',
                      borderColor: 'var(--store-border)',
                      borderRadius: 'var(--store-radius-lg)',
                      boxShadow: isBentoLead ? 'var(--store-glow-card)' : undefined,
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
                          className="w-full h-full transition-transform duration-300 group-hover:scale-[1.05]"
                        />
                      </button>

                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.85 }}
                        whileHover={{ scale: 1.08 }}
                        animate={{ scale: isFav ? [1, 1.25, 1] : 1 }}
                        transition={{ duration: 0.25 }}
                        onClick={() => toggleFavorite(product.id)}
                        aria-label="Favorite"
                        className="absolute top-3 left-3 w-9 h-9 flex items-center justify-center border backdrop-blur-sm cursor-pointer"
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
                          <motion.div
                            initial={{ scale: 0.9, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            transition={{ type: 'spring', stiffness: 450, damping: 26 }}
                            className="flex items-center border"
                            style={{
                              borderColor: 'var(--store-accent)',
                              borderRadius: 'var(--store-radius)',
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => updateCartQty(product.id, -1)}
                              className="w-9 h-9 flex items-center justify-center hover:opacity-75 active:scale-90 transition-transform cursor-pointer"
                              aria-label="-"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <motion.span
                              key={qty}
                              initial={{ scale: 1.25 }}
                              animate={{ scale: 1 }}
                              className="w-8 text-center text-xs font-mono-num font-bold"
                            >
                              {qty}
                            </motion.span>
                            <button
                              type="button"
                              onClick={() => updateCartQty(product.id, 1)}
                              className="w-9 h-9 flex items-center justify-center hover:opacity-75 active:scale-90 transition-transform cursor-pointer"
                              aria-label="+"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </motion.div>
                        ) : (
                          <motion.button
                            type="button"
                            whileHover={{ scale: 1.04 }}
                            whileTap={{ scale: 0.92 }}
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
        </section>

        {/* Section 3: Delivery Zones & How It Works */}
        <section id="delivery" className="max-w-[1280px] mx-auto px-8 py-10">
          <div className="grid grid-cols-12 gap-6 items-stretch">
            <motion.div
              initial={{ opacity: 0, x: lang === 'ar' ? 28 : -28, y: 12 }}
              whileInView={{ opacity: 1, x: 0, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
              className="col-span-7 border p-8 space-y-5"
              style={{
                backgroundColor: 'var(--store-surface)',
                borderColor: 'var(--store-border)',
                borderRadius: 'var(--store-radius-lg)',
              }}
            >
              <div className="flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <h2 className="text-xl font-extrabold">{t.zonesTitle}</h2>
                  <p className="text-xs" style={{ color: 'var(--store-muted)' }}>
                    {t.zonesSub} {settings.freeDeliveryThreshold} {currency} {t.zonesOrMore}
                  </p>
                </div>
                <MapPin className="w-5 h-5 shrink-0" style={{ color: 'var(--store-accent)' }} />
              </div>

              <div className="divide-y" style={{ borderColor: 'var(--store-border)' }}>
                {deliveryZones.map((zone, zIdx) => (
                  <motion.div
                    key={zone.id}
                    initial={{ opacity: 0, x: lang === 'ar' ? 14 : -14 }}
                    whileInView={{ opacity: 1, x: 0 }}
                    viewport={{ once: true, amount: 0.1 }}
                    transition={{ duration: 0.28, delay: Math.min(zIdx * 0.05, 0.28) }}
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
                ))}
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, x: lang === 'ar' ? -28 : 28, y: 12 }}
              whileInView={{ opacity: 1, x: 0, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.42, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="col-span-5 border p-8 flex flex-col justify-between gap-6"
              style={{
                backgroundColor: 'var(--store-surface)',
                borderColor: 'var(--store-border)',
                borderRadius: 'var(--store-radius-lg)',
              }}
            >
              <div className="space-y-4">
                <h2 className="text-xl font-extrabold">{t.stepsTitle}</h2>
                <div className="space-y-4 text-sm">
                  {[
                    { title: t.step1Title, desc: t.step1Desc },
                    { title: t.step2Title, desc: t.step2Desc },
                    { title: t.step3Title, desc: t.step3Desc },
                  ].map((step) => (
                    <motion.div
                      key={step.title}
                      whileHover={{ x: lang === 'ar' ? -4 : 4 }}
                      transition={{ duration: 0.16 }}
                      className="space-y-1"
                    >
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
                whileHover={{ y: -2, scale: 1.01 }}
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
            </motion.div>
          </div>
        </section>

        {/* Section 4: Footer */}
        <motion.footer
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.1 }}
          transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
          className="border-t mt-8"
          style={{
            backgroundColor: 'var(--store-surface)',
            borderColor: 'var(--store-border)',
          }}
        >
          <div className="max-w-[1280px] mx-auto px-8 py-10 flex items-center justify-between gap-6">
            <div className="flex items-center gap-3.5">
              <StoreLogo
                logo={settings.storeLogo}
                name={storeName}
                accentColor={tokens.accent}
                accentInk={tokens.accentInk}
                glow={glow !== 'none'}
                size="md"
              />
              <div className="space-y-1">
                <div className="text-lg font-extrabold font-display">{storeName}</div>
                <p className="text-xs max-w-md" style={{ color: 'var(--store-muted)' }}>
                  {pickText(lang, settings.footerNote, settings.footerNoteEn)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6 text-xs font-medium" style={{ color: 'var(--store-muted)' }}>
              <a
                href={directWhatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:underline"
              >
                {t.whatsappChat}: {settings.whatsappNumber}
              </a>
              {settings.instagramHandle && <span>Instagram: {settings.instagramHandle}</span>}
              {settings.tiktokHandle && <span>TikTok: {settings.tiktokHandle}</span>}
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
        </motion.footer>
      </div>

      {/* Floating Scroll-to-Top Action (Desktop) */}
      <AnimatePresence>
        {showScrollTop && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 16, scale: 0.85 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.85 }}
            whileHover={{ y: -3, scale: 1.06 }}
            whileTap={{ scale: 0.92 }}
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            aria-label="Scroll to top"
            className="hidden md:flex fixed bottom-6 left-6 z-30 w-11 h-11 border items-center justify-center cursor-pointer shadow-lg"
            style={{
              backgroundColor: 'var(--store-surface)',
              color: 'var(--store-accent)',
              borderColor: 'var(--store-border)',
              borderRadius: '99px',
              boxShadow: 'var(--store-glow-card)',
            }}
          >
            <ArrowUp className="w-4 h-4" />
          </motion.button>
        )}
      </AnimatePresence>

      {/* Shared Slide-Over Cart & Quick View Modal */}
      <CartDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        items={cart}
        settings={settings}
        deliveryZones={deliveryZones}
        lang={lang}
        onUpdateQty={updateCartQty}
        onRemoveItem={removeCartItem}
        onClearCart={() => setCart([])}
      />

      <ProductModal
        product={quickViewProduct}
        categoryName={quickViewProduct ? categoryMap.get(quickViewProduct.categoryId) || '' : ''}
        currency={currency}
        lang={lang}
        onClose={() => setQuickViewProduct(null)}
        onAddToCart={addToCart}
      />

      <AiAssistantWidget products={products} currency={currency} onAddToCart={addToCart} cartItemCount={totalItemsInCart} />
    </div>
  );
}
