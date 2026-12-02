import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Minus, Plus, ShoppingBag, X } from 'lucide-react';
import type { AppLang, Product, StoreSettings } from '../types/store';
import { getStoreCopy, pickText } from '../utils/i18n';
import { ProductVisual } from './ProductVisual';

interface ProductModalProps {
  product: Product | null;
  categoryName: string;
  currency: string;
  lang: AppLang;
  settings?: StoreSettings;
  onClose: () => void;
  onAddToCart: (product: Product, quantity: number) => void;
}

export function ProductModal({
  product,
  categoryName,
  currency,
  lang,
  settings,
  onClose,
  onAddToCart,
}: ProductModalProps) {
  const [qty, setQty] = useState(1);
  const t = getStoreCopy(lang, settings);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    setQty(1);
  }, [product?.id]);

  useEffect(() => {
    if (!product) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [product]);

  return (
    <AnimatePresence>
      {product && (
        <motion.div
          key="product-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.12 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-product-title"
        >
          <motion.div
            key="product-modal-card"
            initial={{ opacity: 0, x: lang === 'ar' ? -28 : 28, scale: 0.97 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: lang === 'ar' ? 28 : -28, scale: 0.97 }}
            transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-2xl overflow-hidden shadow-2xl border grid grid-cols-1 md:grid-cols-2"
            style={{
              backgroundColor: 'var(--store-surface)',
              color: 'var(--store-ink)',
              borderColor: 'var(--store-border)',
              borderRadius: 'var(--store-radius-lg)',
              boxShadow: 'var(--store-glow-card)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="relative aspect-[4/3] md:aspect-auto md:h-full min-h-[240px] overflow-hidden"
              style={{ backgroundColor: 'var(--store-surface-alt)' }}
            >
              <motion.div
                initial={{ scale: 1.08, opacity: 0.8 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="w-full h-full"
              >
                <ProductVisual
                  src={product.image}
                  alt={pickText(lang, product.name, product.nameEn)}
                  className="w-full h-full"
                />
              </motion.div>
              <motion.button
                type="button"
                whileHover={{ scale: 1.08 }}
                whileTap={{ scale: 0.9 }}
                onClick={onClose}
                aria-label="Close"
                className="absolute top-3 start-3 w-10 h-10 flex items-center justify-center border cursor-pointer"
                style={{
                  backgroundColor: 'var(--store-surface)',
                  color: 'var(--store-ink)',
                  borderColor: 'var(--store-border)',
                  borderRadius: 'var(--store-radius)',
                }}
              >
                <X className="w-4 h-4" />
              </motion.button>
            </div>

            <div className="p-6 flex flex-col justify-between gap-6">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--store-muted)' }}>
                  {pickText(lang, product.brand, product.brandEn) && (
                    <>
                      <span className="font-bold" style={{ color: 'var(--store-ink)' }}>
                        {pickText(lang, product.brand, product.brandEn)}
                      </span>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
                  <span>{categoryName}</span>
                  <span aria-hidden="true">·</span>
                  <span>{pickText(lang, product.unit, product.unitEn)}</span>
                  {pickText(lang, product.badge, product.badgeEn) && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-bold" style={{ color: 'var(--store-accent)' }}>
                        {pickText(lang, product.badge, product.badgeEn)}
                      </span>
                    </>
                  )}
                </div>

                <h2 id="modal-product-title" className="text-xl font-bold leading-snug">
                  {pickText(lang, product.name, product.nameEn)}
                </h2>

                <div className="flex items-baseline gap-3">
                  <span className="text-2xl font-bold font-mono-num">
                    {product.price} {currency}
                  </span>
                  {product.oldPrice && product.oldPrice > product.price && (
                    <span
                      className="text-sm line-through font-mono-num"
                      style={{ color: 'var(--store-muted)' }}
                    >
                      {product.oldPrice} {currency}
                    </span>
                  )}
                </div>

                <p className="text-sm leading-relaxed" style={{ color: 'var(--store-muted)' }}>
                  {pickText(lang, product.description, product.descriptionEn)}
                </p>
              </div>

              <div className="space-y-4 pt-4 border-t" style={{ borderColor: 'var(--store-border)' }}>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium" style={{ color: 'var(--store-muted)' }}>
                    {t.quantity}
                  </span>
                  <div
                    className="flex items-center border"
                    style={{
                      borderColor: 'var(--store-border)',
                      borderRadius: 'var(--store-radius)',
                    }}
                  >
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.85 }}
                      onClick={() => setQty((q) => Math.max(1, q - 1))}
                      className="w-10 h-10 flex items-center justify-center hover:opacity-75 cursor-pointer"
                      aria-label="-"
                    >
                      <Minus className="w-4 h-4" />
                    </motion.button>
                    <motion.span
                      key={qty}
                      initial={{ scale: 1.32 }}
                      animate={{ scale: 1 }}
                      className="w-10 text-center text-sm font-semibold font-mono-num"
                    >
                      {qty}
                    </motion.span>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.85 }}
                      onClick={() => setQty((q) => Math.min(99, q + 1))}
                      className="w-10 h-10 flex items-center justify-center hover:opacity-75 cursor-pointer"
                      aria-label="+"
                    >
                      <Plus className="w-4 h-4" />
                    </motion.button>
                  </div>
                </div>

                <motion.button
                  type="button"
                  whileHover={{ y: -2, scale: 1.01 }}
                  whileTap={{ scale: 0.96 }}
                  disabled={!product.inStock}
                  onClick={() => {
                    onAddToCart(product, qty);
                    setQty(1);
                    onClose();
                  }}
                  className="relative overflow-hidden w-full py-3.5 px-4 font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--store-accent)',
                    color: 'var(--store-accent-ink)',
                    borderRadius: 'var(--store-radius)',
                    boxShadow: 'var(--store-glow-btn)',
                  }}
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>
                    {product.inStock
                      ? `${t.addToCart} · ${product.price * qty} ${currency}`
                      : t.outOfStock}
                  </span>
                </motion.button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
