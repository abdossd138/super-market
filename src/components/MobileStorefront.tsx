import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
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
import type {
  AppLang,
  Category,
  DeliveryZone,
  PickupLocation,
  Product,
  PromoCode,
  StoreSettings,
  ThemePreset,
} from '../types/store';
import { getStoreCopy, pickText } from '../utils/i18n';
import { buildWhatsAppUrl } from '../utils/whatsapp';
import type { CartEntry } from './CartDrawer';
import { CategoryIcon } from './CategoryIcon';
import { AnimatedCounter, AnimatedProgressBar, ScrollRevealCard, useBidirectionalScroll } from './KineticPrimitives';
import { ProductVisual } from './ProductVisual';
import { StoreLogo } from './StoreLogo';

type MobileTab = 'home' | 'products' | 'saved' | 'delivery';

interface MobileStorefrontProps {
  settings: StoreSettings;
  activeTheme: ThemePreset;
  categories: Category[];
  filteredProducts: Product[];
  allProducts?: Product[];
  categoryMap: Map<string, string>;
  deliveryZones: DeliveryZone[];
  pickupLocations: PickupLocation[];
  promoCodes?: PromoCode[];
  lang: AppLang;
  isDark: boolean;
  selectedCategory: string;
  searchQuery: string;
  sortBy: 'default' | 'price_asc' | 'price_desc';
  dealsOnly: boolean;
  selectedBrand: string;
  availableBrands: string[];
  showFavoritesOnly: boolean;
  favorites: Set<string>;
  cart: CartEntry[];
  onToggleLang: () => void;
  onToggleDark: () => void;
  onSelectCategory: (id: string) => void;
  onSearchChange: (q: string) => void;
  onSortChange: (sort: 'default' | 'price_asc' | 'price_desc') => void;
  onToggleDealsOnly: () => void;
  onSelectBrand: (brand: string) => void;
  onToggleFavoritesOnly: () => void;
  onToggleFavorite: (id: string) => void;
  onQuickView: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  onUpdateQty: (productId: string, delta: number) => void;
  onOpenCart: () => void;
  onApplyPromoToCart?: (code: string) => void;
  onNavigateAdmin: () => void;
  onDrawerOpenChange?: (open: boolean) => void;
  onTabChange?: (tab: MobileTab) => void;
}

export function MobileStorefront({
  settings,
  activeTheme,
  categories,
  filteredProducts,
  allProducts,
  categoryMap,
  deliveryZones,
  pickupLocations,
  promoCodes = [],
  lang,
  isDark,
  selectedCategory,
  searchQuery,
  sortBy,
  dealsOnly,
  selectedBrand,
  availableBrands,
  showFavoritesOnly,
  favorites,
  cart,
  onToggleLang,
  onToggleDark,
  onSelectCategory,
  onSearchChange,
  onSortChange,
  onToggleDealsOnly,
  onSelectBrand,
  onToggleFavoritesOnly,
  onToggleFavorite,
  onQuickView,
  onAddToCart,
  onUpdateQty,
  onOpenCart,
  onApplyPromoToCart,
  onNavigateAdmin,
  onDrawerOpenChange,
  onTabChange,
}: MobileStorefrontProps) {
  const t = getStoreCopy(lang, settings);
  const currency = pickText(lang, settings.currency, settings.currencyEn);
  const storeName = pickText(lang, settings.storeName, settings.storeNameEn);
  const tokens = activeTheme.tokens;

  const [mobileTab, setMobileTab] = useState<MobileTab>('home');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [mobileLimit, setMobileLimit] = useState(16);
  const [copiedPromo, setCopiedPromo] = useState<string | null>(null);

  useEffect(() => {
    onDrawerOpenChange?.(drawerOpen);
  }, [drawerOpen, onDrawerOpenChange]);

  useEffect(() => {
    onTabChange?.(mobileTab);
  }, [mobileTab, onTabChange]);

  useEffect(() => {
    setMobileLimit(16);
  }, [selectedCategory, searchQuery, showFavoritesOnly, dealsOnly, selectedBrand, sortBy]);

  const { parallaxSlowY, parallaxReverseY } = useBidirectionalScroll();

  const totalItems = cart.reduce((s, c) => s + c.quantity, 0);
  const cartSubtotal = cart.reduce((s, c) => s + c.product.price * c.quantity, 0);
  const getQty = (id: string) => cart.find((c) => c.product.id === id)?.quantity || 0;
  const displayedMobile = filteredProducts.slice(0, mobileLimit);
  const hasHeroMedia = Boolean(settings.heroImage && settings.heroImage.trim().length > 0);
  const dealCount = (allProducts || filteredProducts).filter(
    (p) => typeof p.oldPrice === 'number' && p.oldPrice > p.price
  ).length;
  const featuredCategories = categories.slice(0, 4);

  const ArrowIcon = lang === 'ar' ? ArrowLeft : ArrowRight;
  const directWhatsAppUrl = buildWhatsAppUrl(
    settings.whatsappNumber,
    lang === 'en'
      ? `Hi ${storeName}, I'd like to ask about delivery and orders.`
      : `أهلاً ${storeName}، عايز أستفسر عن الطلبات والتوصيل.`
  );

  const handleCopyPromo = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedPromo(code);
      setTimeout(() => setCopiedPromo((prev) => (prev === code ? null : prev)), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const openProductsTab = (options?: { deals?: boolean; favs?: boolean; catId?: string }) => {
    if (options?.catId !== undefined) onSelectCategory(options.catId);
    if (options?.deals !== undefined && options.deals !== dealsOnly) onToggleDealsOnly();
    if (options?.favs !== undefined && options.favs !== showFavoritesOnly) onToggleFavoritesOnly();
    setMobileTab(options?.favs ? 'saved' : 'products');
    setDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goToTab = (next: MobileTab) => {
    if (next === 'saved') {
      if (!showFavoritesOnly) onToggleFavoritesOnly();
    } else if (next === 'products') {
      if (showFavoritesOnly) onToggleFavoritesOnly();
    }
    setMobileTab(next);
    setDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="md:hidden pb-20">
      {/* Compact Mobile Top Bar (52px) */}
      <header
        className="sticky top-0 z-30 h-[52px] px-4 flex items-center justify-between border-b backdrop-blur-md"
        style={{
          backgroundColor: isDark ? 'rgba(7,8,11,0.88)' : 'rgba(255,255,255,0.92)',
          borderColor: 'var(--store-border)',
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            onClick={() => setDrawerOpen(true)}
            aria-label={t.navCategories}
            className="w-9 h-9 border flex items-center justify-center shrink-0 cursor-pointer"
            style={{
              borderColor: 'var(--store-border)',
              backgroundColor: 'var(--store-surface)',
              borderRadius: 'var(--store-radius)',
            }}
          >
            <Menu className="w-4 h-4" />
          </motion.button>

          <button
            type="button"
            onClick={() => goToTab('home')}
            className="flex items-center gap-2 min-w-0 cursor-pointer"
          >
            <StoreLogo
              logo={settings.storeLogo}
              name={storeName}
              accentColor={tokens.accent}
              accentInk={tokens.accentInk}
              glow={activeTheme.glowIntensity !== 'none'}
              size="sm"
            />
            <span className="text-sm font-extrabold font-display truncate">{storeName}</span>
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleLang}
            aria-label="Language"
            className="h-9 px-2.5 text-[11px] font-bold border flex items-center gap-1 cursor-pointer"
            style={{
              borderColor: 'var(--store-border)',
              backgroundColor: 'var(--store-surface)',
              borderRadius: 'var(--store-radius)',
            }}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'EN' : 'AR'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleDark}
            aria-label="Theme mode"
            className="w-9 h-9 border flex items-center justify-center cursor-pointer"
            style={{
              borderColor: 'var(--store-border)',
              backgroundColor: 'var(--store-surface)',
              borderRadius: 'var(--store-radius)',
            }}
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Top Quick Navigation Bar (فوق) */}
      <div
        className="border-b px-4 py-2 flex items-center gap-4 overflow-x-auto no-scrollbar text-xs font-bold"
        style={{
          backgroundColor: 'var(--store-surface)',
          borderColor: 'var(--store-border)',
        }}
      >
        <button
          type="button"
          onClick={() => goToTab('home')}
          className="relative whitespace-nowrap shrink-0 cursor-pointer py-1.5"
          style={{ color: mobileTab === 'home' ? 'var(--store-accent)' : 'var(--store-muted)' }}
        >
          <span>{t.mHome}</span>
          {mobileTab === 'home' && (
            <motion.span
              layoutId="mobile-top-nav-underline"
              transition={{ type: 'spring', stiffness: 420, damping: 30 }}
              className="absolute bottom-0 inset-x-0 h-[2px]"
              style={{ backgroundColor: 'var(--store-accent)' }}
            />
          )}
        </button>
        <button
          type="button"
          onClick={() => openProductsTab({ deals: true, favs: false, catId: 'all' })}
          className="relative whitespace-nowrap shrink-0 cursor-pointer py-1.5 flex items-center gap-1"
          style={{
            color: mobileTab === 'products' && dealsOnly ? 'var(--store-accent)' : 'var(--store-muted)',
          }}
        >
          <Tag className="w-3.5 h-3.5" style={{ color: 'var(--store-accent)' }} />
          <span>{t.dealsSectionTitle}</span>
          {mobileTab === 'products' && dealsOnly && (
            <motion.span
              layoutId="mobile-top-nav-underline"
              transition={{ type: 'spring', stiffness: 420, damping: 30 }}
              className="absolute bottom-0 inset-x-0 h-[2px]"
              style={{ backgroundColor: 'var(--store-accent)' }}
            />
          )}
        </button>
        <button
          type="button"
          onClick={() => openProductsTab({ deals: false, favs: false, catId: 'all' })}
          className="relative whitespace-nowrap shrink-0 cursor-pointer py-1.5"
          style={{
            color: mobileTab === 'products' && !dealsOnly ? 'var(--store-accent)' : 'var(--store-muted)',
          }}
        >
          <span>{t.navProducts}</span>
          {mobileTab === 'products' && !dealsOnly && (
            <motion.span
              layoutId="mobile-top-nav-underline"
              transition={{ type: 'spring', stiffness: 420, damping: 30 }}
              className="absolute bottom-0 inset-x-0 h-[2px]"
              style={{ backgroundColor: 'var(--store-accent)' }}
            />
          )}
        </button>
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="whitespace-nowrap shrink-0 cursor-pointer py-1.5"
          style={{ color: 'var(--store-muted)' }}
        >
          {t.navCategories}
        </button>
        <button
          type="button"
          onClick={() => goToTab('delivery')}
          className="relative whitespace-nowrap shrink-0 cursor-pointer py-1.5"
          style={{ color: mobileTab === 'delivery' ? 'var(--store-accent)' : 'var(--store-muted)' }}
        >
          <span>{t.navDelivery}</span>
          {mobileTab === 'delivery' && (
            <motion.span
              layoutId="mobile-top-nav-underline"
              transition={{ type: 'spring', stiffness: 420, damping: 30 }}
              className="absolute bottom-0 inset-x-0 h-[2px]"
              style={{ backgroundColor: 'var(--store-accent)' }}
            />
          )}
        </button>
      </div>

      {/* Slide-out Side Drawer ("في الجنب") */}
      <AnimatePresence>
        {drawerOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex justify-start"
            onClick={() => setDrawerOpen(false)}
          >
            <motion.aside
              initial={{ x: lang === 'ar' ? '100%' : '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: lang === 'ar' ? '100%' : '-100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              onClick={(e) => e.stopPropagation()}
              className="w-[82%] max-w-[320px] h-full border-e flex flex-col justify-between overflow-y-auto"
              style={{
                backgroundColor: 'var(--store-surface)',
                borderColor: 'var(--store-border)',
              }}
            >
              <div className="p-4 space-y-5">
                <div
                  className="flex items-center justify-between pb-3 border-b"
                  style={{ borderColor: 'var(--store-border)' }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <StoreLogo
                      logo={settings.storeLogo}
                      name={storeName}
                      accentColor={tokens.accent}
                      accentInk={tokens.accentInk}
                      glow={activeTheme.glowIntensity !== 'none'}
                      size="sm"
                    />
                    <span className="text-sm font-extrabold truncate">{storeName}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(false)}
                    className="p-1.5 border cursor-pointer"
                    style={{
                      borderColor: 'var(--store-border)',
                      borderRadius: 'var(--store-radius)',
                    }}
                    aria-label="Close"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Quick Navigation */}
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => goToTab('home')}
                    className="w-full px-3 py-2.5 text-xs font-bold flex items-center gap-2.5 border cursor-pointer"
                    style={{
                      backgroundColor: mobileTab === 'home' ? 'var(--store-accent)' : 'var(--store-surface-alt)',
                      color: mobileTab === 'home' ? 'var(--store-accent-ink)' : 'var(--store-ink)',
                      borderColor: mobileTab === 'home' ? 'var(--store-accent)' : 'var(--store-border)',
                      borderRadius: 'var(--store-radius)',
                    }}
                  >
                    <Home className="w-4 h-4 shrink-0" />
                    <span>{t.mHome}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openProductsTab({ deals: true, favs: false, catId: 'all' })}
                    className="w-full px-3 py-2.5 text-xs font-bold flex items-center justify-between border cursor-pointer"
                    style={{
                      backgroundColor:
                        dealsOnly && mobileTab === 'products' ? 'var(--store-accent)' : 'var(--store-surface-alt)',
                      color: dealsOnly && mobileTab === 'products' ? 'var(--store-accent-ink)' : 'var(--store-ink)',
                      borderColor:
                        dealsOnly && mobileTab === 'products' ? 'var(--store-accent)' : 'var(--store-border)',
                      borderRadius: 'var(--store-radius)',
                    }}
                  >
                    <span className="flex items-center gap-2.5">
                      <Tag className="w-4 h-4 shrink-0" />
                      <span>{t.dealsSectionTitle}</span>
                    </span>
                    {dealCount > 0 && <span className="font-mono-num">{dealCount}</span>}
                  </button>

                  <button
                    type="button"
                    onClick={() => openProductsTab({ deals: false, favs: false, catId: 'all' })}
                    className="w-full px-3 py-2.5 text-xs font-bold flex items-center gap-2.5 border cursor-pointer"
                    style={{
                      backgroundColor:
                        mobileTab === 'products' && !dealsOnly ? 'var(--store-accent)' : 'var(--store-surface-alt)',
                      color:
                        mobileTab === 'products' && !dealsOnly ? 'var(--store-accent-ink)' : 'var(--store-ink)',
                      borderColor:
                        mobileTab === 'products' && !dealsOnly ? 'var(--store-accent)' : 'var(--store-border)',
                      borderRadius: 'var(--store-radius)',
                    }}
                  >
                    <Package className="w-4 h-4 shrink-0" />
                    <span>{t.navProducts}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => goToTab('delivery')}
                    className="w-full px-3 py-2.5 text-xs font-bold flex items-center gap-2.5 border cursor-pointer"
                    style={{
                      backgroundColor: mobileTab === 'delivery' ? 'var(--store-accent)' : 'var(--store-surface-alt)',
                      color: mobileTab === 'delivery' ? 'var(--store-accent-ink)' : 'var(--store-ink)',
                      borderColor: mobileTab === 'delivery' ? 'var(--store-accent)' : 'var(--store-border)',
                      borderRadius: 'var(--store-radius)',
                    }}
                  >
                    <MapPin className="w-4 h-4 shrink-0" />
                    <span>{t.navDelivery}</span>
                  </button>
                </div>

                {/* Categories List inside Side Drawer */}
                <div className="space-y-2">
                  <div className="text-[11px] font-bold" style={{ color: 'var(--store-muted)' }}>
                    {t.navCategories}
                  </div>
                  <div className="space-y-1">
                    {categories.map((cat) => {
                      const active = mobileTab === 'products' && selectedCategory === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => openProductsTab({ catId: cat.id, deals: false, favs: false })}
                          className="w-full px-3 py-2 text-xs font-semibold flex items-center gap-2.5 border cursor-pointer"
                          style={{
                            backgroundColor: active ? 'var(--store-surface-alt)' : 'transparent',
                            borderColor: active ? 'var(--store-accent)' : 'var(--store-border)',
                            borderRadius: 'var(--store-radius)',
                          }}
                        >
                          <CategoryIcon
                            categoryId={cat.id}
                            name={cat.name}
                            nameEn={cat.nameEn}
                            className="w-4 h-4 shrink-0"
                          />
                          <span className="truncate">{pickText(lang, cat.name, cat.nameEn)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="p-4 border-t space-y-2" style={{ borderColor: 'var(--store-border)' }}>
                <a
                  href={directWhatsAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full px-3 py-2.5 text-xs font-bold border flex items-center justify-center gap-2"
                  style={{
                    borderColor: 'var(--store-border)',
                    borderRadius: 'var(--store-radius)',
                  }}
                >
                  <MessageCircle className="w-4 h-4" style={{ color: 'var(--store-accent)' }} />
                  <span>{t.whatsappChat}</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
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
                  <span>{t.navAdmin}</span>
                </button>
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile Content Flow */}
      <div className="px-4 pt-4 space-y-4">
        {!settings.isStoreOpen && (
          <div
            className="px-3.5 py-2.5 border text-xs font-semibold text-center"
            style={{
              backgroundColor: 'var(--store-surface-alt)',
              borderColor: 'var(--store-border)',
              borderRadius: 'var(--store-radius)',
            }}
          >
            {t.storeClosed}
          </div>
        )}

        <AnimatePresence mode="wait">
        {/* HOME VIEW: ZERO Products — Animated Hero Showcase + Top Published Coupons Only */}
        {mobileTab === 'home' && (
          <motion.div
            key="mobile-view-home"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-4"
          >
            {/* Published Coupons Bar at Top ONLY (no products) */}
            {promoCodes.length > 0 && (
              <motion.section className="space-y-2" aria-label={t.couponsTitle}>
                <div className="flex items-center gap-1.5 text-xs font-extrabold">
                  <Tag className="w-3.5 h-3.5" style={{ color: 'var(--store-accent)' }} />
                  <span>{t.couponsTitle}</span>
                </div>
                <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1 no-scrollbar">
                  {promoCodes.map((promo, idx) => (
                    <motion.div
                      key={promo.id}
                      initial={{ opacity: 0, scale: 0.94 }}
                      whileInView={{ opacity: 1, scale: 1 }}
                      viewport={{ once: false, amount: 0.18, margin: '-24px 0px -24px 0px' }}
                      transition={{ duration: 0.15, delay: Math.min(idx * 0.025, 0.06) }}
                      whileTap={{ scale: 0.97 }}
                      className="min-w-[215px] p-3 border shrink-0 flex flex-col justify-between gap-2"
                      style={{
                        backgroundColor: 'var(--store-surface)',
                        borderColor: 'var(--store-border)',
                        borderRadius: 'var(--store-radius)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-num text-xs font-extrabold tracking-wider">
                          {promo.code}
                        </span>
                        <span
                          className="font-mono-num text-xs font-extrabold"
                          style={{ color: 'var(--store-accent)' }}
                        >
                          {promo.type === 'percent' ? `-${promo.value}%` : `-${promo.value} ${currency}`}
                        </span>
                      </div>
                      {promo.minOrder > 0 && (
                        <div className="text-[10px] font-mono-num" style={{ color: 'var(--store-muted)' }}>
                          {t.minOrderLabel}: {promo.minOrder} {currency}
                        </div>
                      )}
                      <div className="flex items-center gap-1.5 pt-0.5">
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.92 }}
                          onClick={() => void handleCopyPromo(promo.code)}
                          className="px-2 py-1 text-[10px] font-bold border flex items-center gap-1 cursor-pointer"
                          style={{
                            borderColor: 'var(--store-border)',
                            backgroundColor: 'var(--store-surface-alt)',
                            borderRadius: 'var(--store-radius)',
                          }}
                        >
                          {copiedPromo === promo.code ? (
                            <>
                              <Check className="w-3 h-3" style={{ color: 'var(--store-accent)' }} />
                              <span>{t.copiedCode}</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>{t.copyCode}</span>
                            </>
                          )}
                        </motion.button>
                        {onApplyPromoToCart && (
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.92 }}
                            onClick={() => onApplyPromoToCart(promo.code)}
                            className="flex-1 px-2 py-1 text-[10px] font-bold text-center cursor-pointer whitespace-nowrap"
                            style={{
                              backgroundColor: 'var(--store-accent)',
                              color: 'var(--store-accent-ink)',
                              borderRadius: 'var(--store-radius)',
                            }}
                          >
                            {t.applyCodeNow}
                          </motion.button>
                        )}
                      </div>
                    </motion.div>
                  ))}
                </div>
              </motion.section>
            )}

            {/* Animated Interactive Hero Card (No Product Cards) */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              style={{
                backgroundColor: 'var(--store-surface)',
                borderColor: 'var(--store-border)',
                borderRadius: 'var(--store-radius-lg)',
                boxShadow: 'var(--store-glow-card)',
              }}
              className="relative overflow-hidden border p-5 space-y-5"
            >
              {/* Architectural Parallax Grid Texture */}
              <motion.div
                aria-hidden="true"
                style={{ y: parallaxSlowY }}
                className={`hero-grid-pattern absolute inset-0 pointer-events-none ${
                  isDark ? 'opacity-20' : 'opacity-40'
                }`}
              />

              {/* Subtle Orbital Ring */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -end-16 -bottom-16 w-44 h-44 rounded-full border border-dashed opacity-20 animate-kinetic-orbit"
                style={{ borderColor: 'var(--store-accent)' }}
              />

              {/* Continuous Sliding Top Light Beam */}
              <div
                aria-hidden="true"
                className="absolute top-0 inset-x-0 h-[3px] overflow-hidden pointer-events-none"
                style={{
                  background: `linear-gradient(90deg, ${tokens.accent}44, ${tokens.accentSecondary}44, ${tokens.accent}44)`,
                }}
              >
                <motion.div
                  animate={{ x: ['-100%', '220%'] }}
                  transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
                  className="h-full w-1/2"
                  style={{
                    background: `linear-gradient(90deg, transparent, ${tokens.accent}, ${tokens.accentSecondary}, transparent)`,
                  }}
                />
              </div>

              {/* Continuous + Scroll Parallax Floating Ambient Glow Orbs */}
              <motion.div
                aria-hidden="true"
                style={{ y: parallaxSlowY }}
                className="absolute -top-14 -end-14 pointer-events-none"
              >
                <motion.div
                  animate={{ x: [0, 28, -14, 0], y: [0, -20, 14, 0], scale: [1, 1.15, 0.92, 1] }}
                  transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
                  className="w-48 h-48 rounded-full blur-3xl opacity-30"
                  style={{ backgroundColor: tokens.accent }}
                />
              </motion.div>
              <motion.div
                aria-hidden="true"
                style={{ y: parallaxReverseY }}
                className="absolute -bottom-16 -start-12 pointer-events-none"
              >
                <motion.div
                  animate={{ x: [0, -24, 16, 0], y: [0, 18, -14, 0], scale: [1, 0.92, 1.12, 1] }}
                  transition={{ duration: 4.0, repeat: Infinity, ease: 'easeInOut' }}
                  className="w-44 h-44 rounded-full blur-3xl opacity-25"
                  style={{ backgroundColor: tokens.accentSecondary }}
                />
              </motion.div>

              <div className="relative space-y-2.5">
                <motion.div
                  animate={{ opacity: [0.75, 1, 0.75] }}
                  transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
                  className="text-[11px] font-bold tracking-wide flex items-center gap-1.5"
                  style={{ color: 'var(--store-accent)' }}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{pickText(lang, settings.heroKicker, settings.heroKickerEn)}</span>
                </motion.div>

                <h1 className="text-2xl font-extrabold leading-snug" style={{ textWrap: 'balance' }}>
                  {pickText(lang, settings.heroHeadline, settings.heroHeadlineEn)}
                </h1>

                <p className="text-xs leading-relaxed" style={{ color: 'var(--store-muted)' }}>
                  {pickText(lang, settings.heroSubheadline, settings.heroSubheadlineEn)}
                </p>
              </div>

              {hasHeroMedia ? (
                <div
                  className="relative w-full aspect-[16/9] overflow-hidden border"
                  style={{
                    borderColor: 'var(--store-border)',
                    borderRadius: 'var(--store-radius)',
                    backgroundColor: 'var(--store-surface-alt)',
                  }}
                >
                  <ProductVisual src={settings.heroImage} alt={storeName} fit="cover" className="w-full h-full" />
                </div>
              ) : (
                /* Continuous Levitating Category Tiles (NO product cards) */
                <div className="relative grid grid-cols-2 gap-2.5 pt-1">
                  {featuredCategories.map((cat, idx) => (
                    <motion.div key={cat.id}>
                      <motion.button
                        type="button"
                        animate={{ y: [0, idx % 2 === 0 ? -6 : 6, 0] }}
                        transition={{
                          duration: 1.65 + idx * 0.16,
                          repeat: Infinity,
                          ease: 'easeInOut',
                        }}
                        whileTap={{ scale: 0.94 }}
                        onClick={() => openProductsTab({ catId: cat.id, deals: false, favs: false })}
                        className="w-full p-3 border text-start flex items-center gap-2.5 backdrop-blur-xs cursor-pointer"
                        style={{
                          backgroundColor: isDark ? 'rgba(23,28,38,0.72)' : 'rgba(255,255,255,0.82)',
                          borderColor: 'var(--store-border)',
                          borderRadius: 'var(--store-radius)',
                        }}
                      >
                        <span
                          className="w-8 h-8 shrink-0 flex items-center justify-center"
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
                        <span className="text-xs font-bold truncate">
                          {pickText(lang, cat.name, cat.nameEn)}
                        </span>
                      </motion.button>
                    </motion.div>
                  ))}
                </div>
              )}

              <div className="relative flex flex-wrap items-center gap-2.5 pt-1">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={() => openProductsTab({ deals: false, favs: false, catId: 'all' })}
                  className="relative overflow-hidden flex-1 py-3 px-4 text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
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
                  <ArrowIcon className="w-3.5 h-3.5 relative z-10" />
                </motion.button>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={() => openProductsTab({ deals: true, favs: false, catId: 'all' })}
                  className="py-3 px-4 text-xs font-bold border inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  style={{
                    borderColor: 'var(--store-border)',
                    borderRadius: 'var(--store-radius)',
                  }}
                >
                  <Tag className="w-3.5 h-3.5" style={{ color: 'var(--store-accent)' }} />
                  <span>{t.navDeals}</span>
                </motion.button>
              </div>

              <div
                className="relative flex items-center justify-between pt-3 border-t text-[11px]"
                style={{ borderColor: 'var(--store-border)', color: 'var(--store-muted)' }}
              >
                <span className="flex items-center gap-1.5 font-semibold" style={{ color: 'var(--store-ink)' }}>
                  <Truck className="w-3.5 h-3.5" style={{ color: 'var(--store-accent)' }} />
                  {pickText(lang, settings.deliveryTimeEstimate, settings.deliveryTimeEstimateEn)}
                </span>
                <button
                  type="button"
                  onClick={() => goToTab('delivery')}
                  className="font-semibold hover:underline cursor-pointer"
                  style={{ color: 'var(--store-accent)' }}
                >
                  {t.navDelivery}
                </button>
              </div>
            </motion.div>

            {/* Mobile Scroll-Reactive Progress & Quick Portals (ZERO products on Home) */}
            <motion.div className="space-y-3">
              <ScrollRevealCard
                delay={0}
                onClick={onOpenCart}
                className="p-4 border space-y-2.5 cursor-pointer"
                style={{
                  backgroundColor: 'var(--store-surface)',
                  borderColor: 'var(--store-border)',
                  borderRadius: 'var(--store-radius-lg)',
                }}
              >
                <div className="flex items-center justify-between text-xs font-extrabold">
                  <span className="flex items-center gap-1.5">
                    <Truck className="w-3.5 h-3.5" style={{ color: 'var(--store-accent)' }} />
                    <span>{t.freeShipping}</span>
                  </span>
                  <span className="font-mono-num" style={{ color: 'var(--store-accent)' }}>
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
                  heightClass="h-2"
                />
                <div className="flex items-center justify-between text-[10px] font-mono-num" style={{ color: 'var(--store-muted)' }}>
                  <span>
                    {cartSubtotal} / {settings.freeDeliveryThreshold} {currency}
                  </span>
                  <span className="font-bold" style={{ color: 'var(--store-ink)' }}>
                    {t.openCart}
                  </span>
                </div>
              </ScrollRevealCard>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <ScrollRevealCard
                    delay={0.02}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => openProductsTab({ deals: true, favs: false, catId: 'all' })}
                    className="p-3.5 border space-y-1.5 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--store-surface)',
                      borderColor: 'var(--store-border)',
                      borderRadius: 'var(--store-radius)',
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <Tag className="w-4 h-4" style={{ color: 'var(--store-accent)' }} />
                      <span className="text-sm font-extrabold font-mono-num" style={{ color: 'var(--store-accent)' }}>
                        <AnimatedCounter value={dealCount} />
                      </span>
                    </div>
                    <div className="text-xs font-bold">{t.dealsSectionTitle}</div>
                  </ScrollRevealCard>
                </div>

                <div>
                  <ScrollRevealCard
                    delay={0.04}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => goToTab('delivery')}
                    className="p-3.5 border space-y-1.5 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--store-surface)',
                      borderColor: 'var(--store-border)',
                      borderRadius: 'var(--store-radius)',
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <MapPin className="w-4 h-4" style={{ color: 'var(--store-accent)' }} />
                      <span className="text-sm font-extrabold font-mono-num" style={{ color: 'var(--store-accent)' }}>
                        <AnimatedCounter value={deliveryZones.length} />
                      </span>
                    </div>
                    <div className="text-xs font-bold">{t.zonesTitle}</div>
                  </ScrollRevealCard>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}

        {/* PRODUCTS & FAVORITES VIEW */}
        {(mobileTab === 'products' || mobileTab === 'saved') && (
          <motion.div
            key={`mobile-view-${mobileTab}-${dealsOnly ? 'deals' : 'all'}`}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-extrabold">
                {mobileTab === 'saved'
                  ? `${t.mSaved} (${favorites.size})`
                  : dealsOnly
                    ? t.dealsSectionTitle
                    : t.navProducts}
              </h2>
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="text-[11px] font-bold px-2.5 py-1.5 border inline-flex items-center gap-1 cursor-pointer"
                style={{
                  borderColor: 'var(--store-border)',
                  borderRadius: 'var(--store-radius)',
                }}
              >
                <Menu className="w-3.5 h-3.5" />
                <span>{t.navCategories}</span>
              </button>
            </div>

            {/* Mobile Search Bar */}
            <div className="space-y-2.5">
              <div className="relative">
                <Search
                  className="w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--store-muted)' }}
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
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
                    onClick={() => onSearchChange('')}
                    aria-label="Clear search"
                    className="absolute end-3 top-1/2 -translate-y-1/2 p-1 cursor-pointer"
                    style={{ color: 'var(--store-muted)' }}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Quick Filter Row */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={onToggleDealsOnly}
                  className="h-8 px-3 text-[11px] font-bold border whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  style={{
                    backgroundColor: dealsOnly ? 'var(--store-accent)' : 'var(--store-surface)',
                    color: dealsOnly ? 'var(--store-accent-ink)' : 'var(--store-ink)',
                    borderColor: dealsOnly ? 'var(--store-accent)' : 'var(--store-border)',
                    borderRadius: 'var(--store-radius)',
                  }}
                >
                  % {t.dealsOnly}
                </button>

                {availableBrands.length > 0 && (
                  <select
                    value={selectedBrand}
                    onChange={(e) => onSelectBrand(e.target.value)}
                    aria-label={t.brandLabel}
                    className="h-8 px-2.5 text-[11px] font-semibold border outline-none shrink-0 cursor-pointer"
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
                  onChange={(e) => onSortChange(e.target.value as 'default' | 'price_asc' | 'price_desc')}
                  aria-label="Sort"
                  className="h-8 px-2.5 text-[11px] font-semibold border outline-none shrink-0 cursor-pointer"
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
              </div>
            </div>

            {/* Category Strip */}
            <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1 no-scrollbar">
              <button
                type="button"
                onClick={() => {
                  onSelectCategory('all');
                  if (showFavoritesOnly) {
                    onToggleFavoritesOnly();
                    setMobileTab('products');
                  }
                }}
                className="min-w-[80px] py-2 px-2.5 border flex flex-col items-center justify-center gap-1 shrink-0 cursor-pointer"
                style={{
                  backgroundColor:
                    selectedCategory === 'all' && !showFavoritesOnly ? 'var(--store-accent)' : 'var(--store-surface)',
                  color:
                    selectedCategory === 'all' && !showFavoritesOnly ? 'var(--store-accent-ink)' : 'var(--store-ink)',
                  borderColor:
                    selectedCategory === 'all' && !showFavoritesOnly ? 'var(--store-accent)' : 'var(--store-border)',
                  borderRadius: 'var(--store-radius)',
                }}
              >
                <CategoryIcon categoryId="all" className="w-4 h-4" />
                <span className="text-[11px] font-bold truncate max-w-[74px]">{t.all}</span>
              </button>

              {categories.map((cat) => {
                const active = selectedCategory === cat.id && !showFavoritesOnly;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      onSelectCategory(cat.id);
                      if (showFavoritesOnly) {
                        onToggleFavoritesOnly();
                        setMobileTab('products');
                      }
                    }}
                    className="min-w-[88px] py-2 px-2.5 border flex flex-col items-center justify-center gap-1 shrink-0 cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--store-accent)' : 'var(--store-surface)',
                      color: active ? 'var(--store-accent-ink)' : 'var(--store-ink)',
                      borderColor: active ? 'var(--store-accent)' : 'var(--store-border)',
                      borderRadius: 'var(--store-radius)',
                    }}
                  >
                    <CategoryIcon
                      categoryId={cat.id}
                      name={cat.name}
                      nameEn={cat.nameEn}
                      className="w-4 h-4"
                    />
                    <span className="text-[11px] font-bold truncate max-w-[80px]">
                      {pickText(lang, cat.name, cat.nameEn)}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* 2-Column Product Cards */}
            {filteredProducts.length === 0 ? (
              <div
                className="p-8 border text-center space-y-2"
                style={{
                  backgroundColor: 'var(--store-surface)',
                  borderColor: 'var(--store-border)',
                  borderRadius: 'var(--store-radius-lg)',
                }}
              >
                <p className="text-sm font-bold">{t.noResults}</p>
                <button
                  type="button"
                  onClick={() => {
                    onSearchChange('');
                    onSelectCategory('all');
                    onSelectBrand('all');
                    if (dealsOnly) onToggleDealsOnly();
                    if (showFavoritesOnly) {
                      onToggleFavoritesOnly();
                      setMobileTab('products');
                    }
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
            ) : (
              <div className="space-y-4">
                <motion.div className="grid grid-cols-2 gap-3">
                  {displayedMobile.map((product, idx) => {
                    const qty = getQty(product.id);
                    const isFav = favorites.has(product.id);
                    return (
                      <motion.article
                        key={product.id}
                        initial={{ opacity: 0, y: 18, scale: 0.96 }}
                        whileInView={{ opacity: 1, y: 0, scale: 1 }}
                        viewport={{ once: false, amount: 0.16, margin: '-28px 0px -28px 0px' }}
                        transition={{
                          duration: 0.15,
                          delay: Math.min((idx % 4) * 0.02, 0.05),
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        whileTap={{ scale: 0.98 }}
                        className="border overflow-hidden flex flex-col justify-between"
                        style={{
                          backgroundColor: 'var(--store-surface)',
                          borderColor: 'var(--store-border)',
                          borderRadius: 'var(--store-radius-lg)',
                        }}
                      >
                        <div className="relative aspect-[4/3]" style={{ backgroundColor: 'var(--store-surface-alt)' }}>
                          <button
                            type="button"
                            onClick={() => onQuickView(product)}
                            className="w-full h-full block cursor-pointer"
                          >
                            <ProductVisual
                              src={product.image}
                              alt={pickText(lang, product.name, product.nameEn)}
                              className="w-full h-full"
                            />
                          </button>
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.78 }}
                            animate={{ scale: isFav ? [1, 1.32, 1] : 1 }}
                            transition={{ duration: 0.24 }}
                            onClick={() => onToggleFavorite(product.id)}
                            aria-label="Favorite"
                            className="absolute top-2 end-2 w-8 h-8 flex items-center justify-center border backdrop-blur-sm cursor-pointer"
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

                        <div className="p-3 flex flex-col justify-between gap-2.5 flex-1">
                          <div className="space-y-1">
                            <div className="text-[10px] truncate" style={{ color: 'var(--store-muted)' }}>
                              {categoryMap.get(product.categoryId)} · {pickText(lang, product.unit, product.unitEn)}
                            </div>
                            <h3
                              onClick={() => onQuickView(product)}
                              className="text-xs font-bold leading-snug line-clamp-2 cursor-pointer"
                            >
                              {pickText(lang, product.name, product.nameEn)}
                            </h3>
                          </div>

                          <div className="flex items-center justify-between gap-1 pt-1">
                            <div className="flex items-baseline gap-1 min-w-0">
                              <span className="text-xs font-extrabold font-mono-num">
                                {product.price} {currency}
                              </span>
                              {product.oldPrice && product.oldPrice > product.price && (
                                <span
                                  className="text-[10px] font-mono-num font-bold"
                                  style={{ color: 'var(--store-accent)' }}
                                >
                                  -{Math.round(((product.oldPrice - product.price) / product.oldPrice) * 100)}%
                                </span>
                              )}
                            </div>

                            {!product.inStock ? (
                              <span className="text-[10px]" style={{ color: 'var(--store-muted)' }}>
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
                                  whileTap={{ scale: 0.84 }}
                                  onClick={() => onUpdateQty(product.id, -1)}
                                  className="w-7 h-7 flex items-center justify-center cursor-pointer"
                                  aria-label="-"
                                >
                                  <Minus className="w-3 h-3" />
                                </motion.button>
                                <motion.span
                                  key={qty}
                                  initial={{ scale: 1.3 }}
                                  animate={{ scale: 1 }}
                                  className="w-5 text-center text-[11px] font-mono-num font-bold"
                                >
                                  {qty}
                                </motion.span>
                                <motion.button
                                  type="button"
                                  whileTap={{ scale: 0.84 }}
                                  onClick={() => onUpdateQty(product.id, 1)}
                                  className="w-7 h-7 flex items-center justify-center cursor-pointer"
                                  aria-label="+"
                                >
                                  <Plus className="w-3 h-3" />
                                </motion.button>
                              </div>
                            ) : (
                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.9 }}
                                onClick={() => onAddToCart(product)}
                                className="px-2.5 py-1.5 text-[11px] font-bold cursor-pointer"
                                style={{
                                  backgroundColor: 'var(--store-accent)',
                                  color: 'var(--store-accent-ink)',
                                  borderRadius: 'var(--store-radius)',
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
                {filteredProducts.length > mobileLimit && (
                  <div className="flex justify-center">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.95 }}
                      onClick={() => setMobileLimit((v) => v + 16)}
                      className="px-5 py-2 text-xs font-bold border cursor-pointer"
                      style={{
                        backgroundColor: 'var(--store-surface)',
                        color: 'var(--store-ink)',
                        borderColor: 'var(--store-border)',
                        borderRadius: 'var(--store-radius)',
                      }}
                    >
                      {t.showMore} ({filteredProducts.length - mobileLimit})
                    </motion.button>
                  </div>
                )}
              </div>
            )}
          </motion.div>
        )}

        {/* DELIVERY & PICKUP VIEW */}
        {mobileTab === 'delivery' && (
          <motion.div
            key="mobile-view-delivery"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
            style={{}}
            className="space-y-4"
          >
            <ScrollRevealCard
              className="border p-4 space-y-4"
              style={{
                backgroundColor: 'var(--store-surface)',
                borderColor: 'var(--store-border)',
                borderRadius: 'var(--store-radius-lg)',
              }}
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-extrabold">{t.zonesTitle}</h2>
                  <MapPin className="w-4 h-4" style={{ color: 'var(--store-accent)' }} />
                </div>
                {deliveryZones.length === 0 ? (
                  <p className="text-xs" style={{ color: 'var(--store-muted)' }}>
                    {lang === 'en' ? 'No delivery zones added currently.' : 'لا توجد مناطق توصيل مضافة حالياً.'}
                  </p>
                ) : (
                  <div className="divide-y text-xs" style={{ borderColor: 'var(--store-border)' }}>
                    {deliveryZones.map((z, idx) => (
                      <motion.div
                        key={z.id}
                        initial={{ opacity: 0, x: lang === 'ar' ? 12 : -12 }}
                        whileInView={{ opacity: 1, x: 0 }}
                        viewport={{ once: false, amount: 0.18, margin: '-24px 0px -24px 0px' }}
                        transition={{ duration: 0.14, delay: Math.min(idx * 0.02, 0.05) }}
                        className="py-2.5 flex items-center justify-between"
                        style={{ borderColor: 'var(--store-border)' }}
                      >
                        <span className="font-semibold">{pickText(lang, z.name, z.nameEn)}</span>
                        <span className="font-mono-num font-bold">
                          {z.fee} {currency}
                        </span>
                      </motion.div>
                    ))}
                  </div>
                )}
              </div>

              {pickupLocations.length > 0 && (
                <div className="pt-3 border-t space-y-2.5" style={{ borderColor: 'var(--store-border)' }}>
                  <h3 className="text-sm font-extrabold">{t.pickupLocationsTitle}</h3>
                  <div className="divide-y text-xs" style={{ borderColor: 'var(--store-border)' }}>
                    {pickupLocations.map((loc, idx) => (
                      <motion.div
                        key={loc.id}
                        initial={{ opacity: 0, x: lang === 'ar' ? 12 : -12 }}
                        whileInView={{ opacity: 1, x: 0 }}
                        viewport={{ once: false, amount: 0.18, margin: '-24px 0px -24px 0px' }}
                        transition={{ duration: 0.14, delay: Math.min(idx * 0.02, 0.05) }}
                        className="py-2.5 flex items-start justify-between gap-3"
                        style={{ borderColor: 'var(--store-border)' }}
                      >
                        <div className="min-w-0">
                          <div className="font-semibold">{pickText(lang, loc.name, loc.nameEn)}</div>
                          <div className="text-[11px]" style={{ color: 'var(--store-muted)' }}>
                            {pickText(lang, loc.address, loc.addressEn)}
                            {pickText(lang, loc.hours, loc.hoursEn)
                              ? ` · ${pickText(lang, loc.hours, loc.hoursEn)}`
                              : ''}
                          </div>
                        </div>
                        <span className="font-bold shrink-0" style={{ color: 'var(--store-accent)' }}>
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
              className="border p-4 space-y-3"
              style={{
                backgroundColor: 'var(--store-surface)',
                borderColor: 'var(--store-border)',
                borderRadius: 'var(--store-radius-lg)',
              }}
            >
              <h3 className="text-sm font-extrabold">{t.stepsTitle}</h3>
              <div className="relative space-y-3 ps-5 text-xs">
                <motion.div
                  aria-hidden="true"
                  initial={{ scaleY: 0 }}
                  whileInView={{ scaleY: 1 }}
                  viewport={{ once: false, amount: 0.18, margin: '-20px 0px -20px 0px' }}
                  transition={{ duration: 0.24 }}
                  className="absolute top-1.5 bottom-1.5 start-1.5 w-[2px]"
                  style={{ transformOrigin: 'top center', backgroundColor: 'var(--store-accent)' }}
                />
                {[
                  { title: t.step1Title, desc: t.step1Desc },
                  { title: t.step2Title, desc: t.step2Desc },
                  { title: t.step3Title, desc: t.step3Desc },
                ].map((step, idx) => (
                  <motion.div
                    key={step.title}
                    initial={{ opacity: 0, y: 10 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: false, amount: 0.18, margin: '-24px 0px -24px 0px' }}
                    transition={{ duration: 0.14, delay: idx * 0.03 }}
                    className="relative"
                  >
                    <span
                      aria-hidden="true"
                      className="absolute -start-[17px] top-1 w-2 h-2 rounded-full"
                      style={{ backgroundColor: 'var(--store-accent)' }}
                    />
                    <div className="font-bold">{step.title}</div>
                    <p className="text-[11px]" style={{ color: 'var(--store-muted)' }}>
                      {step.desc}
                    </p>
                  </motion.div>
                ))}
              </div>
            </ScrollRevealCard>
          </motion.div>
        )}
        </AnimatePresence>
      </div>

      {/* Native Thumb-Zone Bottom App Dock (4 Items, 56px height) */}
      <nav
        className="fixed bottom-0 inset-x-0 z-40 h-14 border-t backdrop-blur-md grid grid-cols-4"
        style={{
          backgroundColor: isDark ? 'rgba(7,8,11,0.92)' : 'rgba(255,255,255,0.94)',
          borderColor: 'var(--store-border)',
        }}
        aria-label="Mobile Navigation"
      >
        <button
          type="button"
          onClick={() => goToTab('home')}
          className="relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold cursor-pointer"
          style={{ color: mobileTab === 'home' ? 'var(--store-accent)' : 'var(--store-muted)' }}
        >
          {mobileTab === 'home' && (
            <motion.span
              layoutId="mobile-dock-indicator"
              transition={{ type: 'spring', stiffness: 420, damping: 30 }}
              className="absolute top-0 inset-x-4 h-[2.5px]"
              style={{ backgroundColor: 'var(--store-accent)' }}
            />
          )}
          <Home className="w-4 h-4" />
          <span>{t.mHome}</span>
        </button>

        <button
          type="button"
          onClick={() => openProductsTab({ deals: false, favs: false, catId: 'all' })}
          className="relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold cursor-pointer"
          style={{ color: mobileTab === 'products' ? 'var(--store-accent)' : 'var(--store-muted)' }}
        >
          {mobileTab === 'products' && (
            <motion.span
              layoutId="mobile-dock-indicator"
              transition={{ type: 'spring', stiffness: 420, damping: 30 }}
              className="absolute top-0 inset-x-4 h-[2.5px]"
              style={{ backgroundColor: 'var(--store-accent)' }}
            />
          )}
          <Package className="w-4 h-4" />
          <span>{t.navProducts}</span>
        </button>

        <button
          type="button"
          onClick={() => goToTab('saved')}
          className="relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold cursor-pointer"
          style={{ color: mobileTab === 'saved' ? 'var(--store-accent)' : 'var(--store-muted)' }}
        >
          {mobileTab === 'saved' && (
            <motion.span
              layoutId="mobile-dock-indicator"
              transition={{ type: 'spring', stiffness: 420, damping: 30 }}
              className="absolute top-0 inset-x-4 h-[2.5px]"
              style={{ backgroundColor: 'var(--store-accent)' }}
            />
          )}
          <Heart className="w-4 h-4" />
          <span>
            {t.mSaved} ({favorites.size})
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenCart}
          className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold cursor-pointer"
          style={{ color: totalItems > 0 ? 'var(--store-accent)' : 'var(--store-ink)' }}
        >
          <ShoppingBag className="w-4 h-4" />
          <span className="font-mono-num">
            {t.mCart} ({totalItems})
          </span>
        </button>
      </nav>
    </div>
  );
}
