import { useEffect, useState } from 'react';
import { motion, useScroll, useTransform } from 'motion/react';
import {
  Globe,
  Heart,
  Home,
  Lock,
  Minus,
  Moon,
  Plus,
  Search,
  ShoppingBag,
  Sun,
  Truck,
  X,
} from 'lucide-react';
import type {
  AppLang,
  Category,
  DeliveryZone,
  Product,
  StoreSettings,
  ThemePreset,
} from '../types/store';
import { getStoreCopy, pickText } from '../utils/i18n';
import type { CartEntry } from './CartDrawer';
import { CategoryIcon } from './CategoryIcon';
import { ProductVisual } from './ProductVisual';
import { StoreLogo } from './StoreLogo';

interface MobileStorefrontProps {
  settings: StoreSettings;
  activeTheme: ThemePreset;
  categories: Category[];
  filteredProducts: Product[];
  categoryMap: Map<string, string>;
  deliveryZones: DeliveryZone[];
  lang: AppLang;
  isDark: boolean;
  selectedCategory: string;
  searchQuery: string;
  showFavoritesOnly: boolean;
  favorites: Set<string>;
  cart: CartEntry[];
  onToggleLang: () => void;
  onToggleDark: () => void;
  onSelectCategory: (id: string) => void;
  onSearchChange: (q: string) => void;
  onToggleFavoritesOnly: () => void;
  onToggleFavorite: (id: string) => void;
  onQuickView: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  onUpdateQty: (productId: string, delta: number) => void;
  onOpenCart: () => void;
  onNavigateAdmin: () => void;
}

export function MobileStorefront({
  settings,
  activeTheme,
  categories,
  filteredProducts,
  categoryMap,
  deliveryZones,
  lang,
  isDark,
  selectedCategory,
  searchQuery,
  showFavoritesOnly,
  favorites,
  cart,
  onToggleLang,
  onToggleDark,
  onSelectCategory,
  onSearchChange,
  onToggleFavoritesOnly,
  onToggleFavorite,
  onQuickView,
  onAddToCart,
  onUpdateQty,
  onOpenCart,
  onNavigateAdmin,
}: MobileStorefrontProps) {
  const t = getStoreCopy(lang, settings);
  const currency = pickText(lang, settings.currency, settings.currencyEn);
  const storeName = pickText(lang, settings.storeName, settings.storeNameEn);
  const tokens = activeTheme.tokens;

  const [mobileLimit, setMobileLimit] = useState(16);
  useEffect(() => {
    setMobileLimit(16);
  }, [selectedCategory, searchQuery, showFavoritesOnly]);

  const { scrollY } = useScroll();
  const mHeroY = useTransform(scrollY, [0, 320], [0, 16]);
  const mHeroScale = useTransform(scrollY, [0, 320], [1, 0.975]);
  const mHeroOpacity = useTransform(scrollY, [0, 360], [1, 0.88]);

  const totalItems = cart.reduce((s, c) => s + c.quantity, 0);
  const getQty = (id: string) => cart.find((c) => c.product.id === id)?.quantity || 0;
  const displayedMobile = filteredProducts.slice(0, mobileLimit);
  const hasHeroMedia = Boolean(settings.heroImage && settings.heroImage.trim().length > 0);

  return (
    <div className="md:hidden pb-24">
      {/* Compact Mobile App Top Bar (52px) */}
      <header
        className="sticky top-0 z-30 h-[52px] px-4 flex items-center justify-between border-b backdrop-blur-md"
        style={{
          backgroundColor: isDark ? 'rgba(7,8,11,0.88)' : 'rgba(255,255,255,0.9)',
          borderColor: 'var(--store-border)',
        }}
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
          <span className="text-sm font-extrabold font-display truncate">{storeName}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            onClick={onToggleLang}
            aria-label="Language"
            className="h-8 px-2.5 text-[11px] font-bold border flex items-center gap-1 cursor-pointer"
            style={{
              borderColor: 'var(--store-border)',
              backgroundColor: 'var(--store-surface)',
              borderRadius: 'var(--store-radius)',
            }}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'EN' : 'AR'}</span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            onClick={onToggleDark}
            aria-label="Theme mode"
            className="w-8 h-8 border flex items-center justify-center cursor-pointer"
            style={{
              borderColor: 'var(--store-border)',
              backgroundColor: 'var(--store-surface)',
              borderRadius: 'var(--store-radius)',
            }}
          >
            {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </motion.button>
        </div>
      </header>

      {/* Mobile Content Flow */}
      <div className="px-4 pt-4 space-y-5">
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

        {/* Neon Hero Banner Card (Dedicated Mobile Layout) */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
          className="relative overflow-hidden border p-5 space-y-4"
          style={{
            backgroundColor: 'var(--store-surface)',
            borderColor: 'var(--store-border)',
            borderRadius: 'var(--store-radius-lg)',
            boxShadow: 'var(--store-glow-card)',
            y: mHeroY,
            scale: mHeroScale,
            opacity: mHeroOpacity,
          }}
        >
          <div
            aria-hidden="true"
            className={`hero-grid-pattern absolute inset-0 pointer-events-none ${
              isDark ? 'opacity-20' : 'opacity-40'
            }`}
          />
          <div
            aria-hidden="true"
            className="absolute top-0 inset-x-0 h-[3px] pointer-events-none"
            style={{
              background: `linear-gradient(90deg, ${tokens.accent}, ${tokens.accentSecondary}, ${tokens.accent})`,
            }}
          />

          {/* Ambient neon corner aura */}
          {activeTheme.glowIntensity !== 'none' && (
            <motion.div
              animate={{ x: [0, 14, -8, 0], y: [0, -10, 8, 0], scale: [1, 1.1, 0.95, 1] }}
              transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute -top-14 -left-14 w-44 h-44 rounded-full blur-3xl pointer-events-none opacity-30"
              style={{ backgroundColor: tokens.accent }}
            />
          )}

          <div className="relative space-y-3">
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold tracking-wide" style={{ color: 'var(--store-accent)' }}>
                {pickText(lang, settings.heroKicker, settings.heroKickerEn)}
              </div>
              <h1 className="text-xl font-extrabold leading-snug" style={{ textWrap: 'balance' }}>
                {pickText(lang, settings.heroHeadline, settings.heroHeadlineEn)}
              </h1>
            </div>

            {hasHeroMedia && (
              <motion.div
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                className="w-full aspect-[16/9] overflow-hidden border"
                style={{
                  borderColor: 'var(--store-border)',
                  borderRadius: 'var(--store-radius)',
                  backgroundColor: 'var(--store-surface-alt)',
                }}
              >
                <ProductVisual src={settings.heroImage} alt={storeName} fit="cover" className="w-full h-full" />
              </motion.div>
            )}
          </div>

          <div
            className="relative flex items-center justify-between pt-3 border-t text-[11px]"
            style={{ borderColor: 'var(--store-border)', color: 'var(--store-muted)' }}
          >
            <span className="flex items-center gap-1.5 font-semibold" style={{ color: 'var(--store-ink)' }}>
              <Truck className="w-3.5 h-3.5" style={{ color: 'var(--store-accent)' }} />
              {pickText(lang, settings.deliveryTimeEstimate, settings.deliveryTimeEstimateEn)}
            </span>
            <span className="font-mono-num">
              {t.freeShipping} &gt; {settings.freeDeliveryThreshold} {currency}
            </span>
          </div>
        </motion.div>

        {/* Mobile Kinetic Ticker Strip */}
        <div
          className="border overflow-hidden py-2"
          style={{
            backgroundColor: 'var(--store-surface-alt)',
            borderColor: 'var(--store-border)',
            borderRadius: 'var(--store-radius)',
          }}
        >
          <div
            className={`flex w-max items-center gap-6 text-[11px] font-bold whitespace-nowrap ${
              lang === 'ar' ? 'animate-marquee-rtl' : 'animate-marquee-ltr'
            }`}
            style={{ color: 'var(--store-muted)' }}
          >
            {[0, 1].map((dup) => (
              <div key={dup} className="flex items-center gap-6 px-3">
                <span style={{ color: 'var(--store-ink)' }}>{t.mobileCatalogTag}</span>
                <span style={{ color: 'var(--store-accent)' }}>✦</span>
                <span>
                  {t.deliveryIn}:{' '}
                  {pickText(lang, settings.deliveryTimeEstimate, settings.deliveryTimeEstimateEn)}
                </span>
                <span style={{ color: 'var(--store-accent)' }}>✦</span>
                <span>{t.mobilePayLabel}</span>
                <span style={{ color: 'var(--store-accent)' }}>✦</span>
              </div>
            ))}
          </div>
        </div>

        {/* Mobile Search Bar */}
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
              className="absolute end-3 top-1/2 -translate-y-1/2 p-0.5 cursor-pointer"
              style={{ color: 'var(--store-muted)' }}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Horizontal Swipeable Icon Category Tiles */}
        <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1 no-scrollbar">
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            onClick={() => {
              onSelectCategory('all');
              if (showFavoritesOnly) onToggleFavoritesOnly();
            }}
            className="relative min-w-[84px] py-2.5 px-2.5 border flex flex-col items-center justify-center gap-1.5 shrink-0 cursor-pointer overflow-hidden"
            style={{
              backgroundColor: 'var(--store-surface)',
              color: 'var(--store-ink)',
              borderColor:
                selectedCategory === 'all' && !showFavoritesOnly
                  ? 'var(--store-accent)'
                  : 'var(--store-border)',
              borderRadius: 'var(--store-radius)',
              boxShadow:
                selectedCategory === 'all' && !showFavoritesOnly && activeTheme.glowIntensity !== 'none'
                  ? `0 0 14px -6px ${tokens.accent}66`
                  : undefined,
            }}
          >
            {selectedCategory === 'all' && !showFavoritesOnly && (
              <motion.span
                layoutId="mobile-cat-active"
                transition={{ type: 'spring', stiffness: 380, damping: 28 }}
                className="absolute inset-0 pointer-events-none"
                style={{ backgroundColor: `${tokens.accent}1A` }}
              />
            )}
            <span
              className="relative z-10 w-8 h-8 flex items-center justify-center transition-colors duration-200"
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
            <span className="relative z-10 text-[11px] font-bold truncate max-w-[76px]">{t.all}</span>
          </motion.button>

          {categories.map((cat) => {
            const active = selectedCategory === cat.id && !showFavoritesOnly;
            return (
              <motion.button
                key={cat.id}
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() => {
                  onSelectCategory(cat.id);
                  if (showFavoritesOnly) onToggleFavoritesOnly();
                }}
                className="relative min-w-[92px] py-2.5 px-2.5 border flex flex-col items-center justify-center gap-1.5 shrink-0 cursor-pointer overflow-hidden"
                style={{
                  backgroundColor: 'var(--store-surface)',
                  color: 'var(--store-ink)',
                  borderColor: active ? 'var(--store-accent)' : 'var(--store-border)',
                  borderRadius: 'var(--store-radius)',
                  boxShadow:
                    active && activeTheme.glowIntensity !== 'none'
                      ? `0 0 14px -6px ${tokens.accent}66`
                      : undefined,
                }}
              >
                {active && (
                  <motion.span
                    layoutId="mobile-cat-active"
                    transition={{ type: 'spring', stiffness: 380, damping: 28 }}
                    className="absolute inset-0 pointer-events-none"
                    style={{ backgroundColor: `${tokens.accent}1A` }}
                  />
                )}
                <span
                  className="relative z-10 w-8 h-8 flex items-center justify-center transition-colors duration-200"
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
                <span className="relative z-10 text-[11px] font-bold truncate max-w-[82px]">
                  {pickText(lang, cat.name, cat.nameEn)}
                </span>
              </motion.button>
            );
          })}
        </div>

        {/* Dedicated 2-Column Mobile Product Cards */}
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
                if (showFavoritesOnly) onToggleFavoritesOnly();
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
          <motion.div
            key={`m-${selectedCategory}-${showFavoritesOnly}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="grid grid-cols-2 gap-3"
          >
            {displayedMobile.map((product, idx) => {
              const qty = getQty(product.id);
              const isFav = favorites.has(product.id);
              return (
                <motion.article
                  key={product.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  whileTap={{ scale: 0.985 }}
                  transition={{
                    duration: 0.16,
                    delay: Math.min((idx % 2) * 0.02, 0.05),
                    ease: [0.16, 1, 0.3, 1],
                  }}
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
                      whileTap={{ scale: 0.85 }}
                      animate={{ scale: isFav ? [1, 1.25, 1] : 1 }}
                      transition={{ duration: 0.25 }}
                      onClick={() => onToggleFavorite(product.id)}
                      aria-label="Favorite"
                      className="absolute top-2 end-2 w-7 h-7 flex items-center justify-center border backdrop-blur-sm cursor-pointer"
                      style={{
                        backgroundColor: 'var(--store-surface)',
                        borderColor: 'var(--store-border)',
                        borderRadius: '99px',
                      }}
                    >
                      <Heart
                        className="w-3.5 h-3.5"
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
                        <motion.div
                          initial={{ scale: 0.9, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          className="flex items-center border"
                          style={{
                            borderColor: 'var(--store-accent)',
                            borderRadius: 'var(--store-radius)',
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => onUpdateQty(product.id, -1)}
                            className="w-6 h-6 flex items-center justify-center cursor-pointer active:scale-90 transition-transform"
                            aria-label="-"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <motion.span
                            key={qty}
                            initial={{ scale: 1.25 }}
                            animate={{ scale: 1 }}
                            className="w-5 text-center text-[11px] font-mono-num font-bold"
                          >
                            {qty}
                          </motion.span>
                          <button
                            type="button"
                            onClick={() => onUpdateQty(product.id, 1)}
                            className="w-6 h-6 flex items-center justify-center cursor-pointer active:scale-90 transition-transform"
                            aria-label="+"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </motion.div>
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

        {/* Compact Mobile Delivery Zones Strip */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.12 }}
          transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
          className="border p-4 space-y-3"
          style={{
            backgroundColor: 'var(--store-surface)',
            borderColor: 'var(--store-border)',
            borderRadius: 'var(--store-radius-lg)',
          }}
        >
          <h2 className="text-sm font-extrabold">{t.zonesTitle}</h2>
          <div className="divide-y text-xs" style={{ borderColor: 'var(--store-border)' }}>
            {deliveryZones.map((z, zIdx) => (
              <motion.div
                key={z.id}
                initial={{ opacity: 0, y: 6 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.1 }}
                transition={{ duration: 0.22, delay: Math.min(zIdx * 0.04, 0.2) }}
                className="py-2 flex items-center justify-between"
                style={{ borderColor: 'var(--store-border)' }}
              >
                <span>{pickText(lang, z.name, z.nameEn)}</span>
                <span className="font-mono-num font-bold">
                  {z.fee} {currency}
                </span>
              </motion.div>
            ))}
          </div>
        </motion.div>
      </div>

      {/* Native Thumb-Zone Bottom App Dock (56px height) */}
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
          onClick={() => {
            if (showFavoritesOnly) onToggleFavoritesOnly();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold cursor-pointer"
          style={{ color: !showFavoritesOnly ? 'var(--store-accent)' : 'var(--store-muted)' }}
        >
          {!showFavoritesOnly && (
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
          onClick={onToggleFavoritesOnly}
          className="relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold cursor-pointer"
          style={{ color: showFavoritesOnly ? 'var(--store-accent)' : 'var(--store-muted)' }}
        >
          {showFavoritesOnly && (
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

        <motion.button
          type="button"
          whileTap={{ scale: 0.9 }}
          onClick={onOpenCart}
          className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold cursor-pointer"
          style={{ color: totalItems > 0 ? 'var(--store-accent)' : 'var(--store-ink)' }}
        >
          <motion.span
            key={totalItems}
            initial={{ scale: 1.25 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 450, damping: 20 }}
            className="flex flex-col items-center gap-0.5"
          >
            <ShoppingBag className="w-4 h-4" />
            <span className="font-mono-num">
              {t.mCart} ({totalItems})
            </span>
          </motion.span>
        </motion.button>

        <button
          type="button"
          onClick={onNavigateAdmin}
          className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold cursor-pointer"
          style={{ color: 'var(--store-muted)' }}
        >
          <Lock className="w-4 h-4" />
          <span>{t.mAdmin}</span>
        </button>
      </nav>
    </div>
  );
}
