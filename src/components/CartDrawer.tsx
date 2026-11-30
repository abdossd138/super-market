import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, Copy, MessageCircle, Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import type { AppLang, DeliveryZone, Order, PaymentMethod, Product, StoreSettings } from '../types/store';
import { createOrderClient, validatePromoCodeClient } from '../services/firestoreStore';
import { getStoreCopy, pickText } from '../utils/i18n';
import { buildOrderWhatsAppText, buildWhatsAppUrl } from '../utils/whatsapp';
import { ProductVisual } from './ProductVisual';

export interface CartEntry {
  product: Product;
  quantity: number;
}

interface CartDrawerProps {
  open: boolean;
  onClose: () => void;
  items: CartEntry[];
  settings: StoreSettings;
  deliveryZones: DeliveryZone[];
  lang: AppLang;
  onUpdateQty: (productId: string, delta: number) => void;
  onRemoveItem: (productId: string) => void;
  onClearCart: () => void;
}

export function CartDrawer({
  open,
  onClose,
  items,
  settings,
  deliveryZones,
  lang,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
}: CartDrawerProps) {
  const t = getStoreCopy(lang, settings);
  const currency = pickText(lang, settings.currency, settings.currencyEn);
  const storeName = pickText(lang, settings.storeName, settings.storeNameEn);

  const [step, setStep] = useState<'cart' | 'checkout' | 'confirmed'>('cart');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [zoneId, setZoneId] = useState(deliveryZones[0]?.id || '');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');

  useEffect(() => {
    if (deliveryZones.length > 0 && !deliveryZones.some((z) => z.id === zoneId)) {
      setZoneId(deliveryZones[0].id);
    }
  }, [deliveryZones, zoneId]);

  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<{ code: string; discount: number } | null>(null);
  const [promoError, setPromoError] = useState('');
  const [promoLoading, setPromoLoading] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const [copied, setCopied] = useState(false);

  const subtotal = useMemo(
    () => items.reduce((sum, entry) => sum + entry.product.price * entry.quantity, 0),
    [items]
  );

  const selectedZone = useMemo(
    () => deliveryZones.find((z) => z.id === zoneId) || deliveryZones[0],
    [deliveryZones, zoneId]
  );

  const isFreeDelivery =
    settings.freeDeliveryThreshold > 0 && subtotal >= settings.freeDeliveryThreshold;
  const deliveryFee = items.length === 0 ? 0 : isFreeDelivery ? 0 : selectedZone?.fee || 0;
  const discount = appliedPromo ? Math.min(appliedPromo.discount, subtotal) : 0;
  const total = Math.max(0, subtotal - discount + deliveryFee);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (step === 'confirmed') {
          setStep('cart');
          setConfirmedOrder(null);
        }
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, step]);

  const appliedPromoCode = appliedPromo?.code;
  useEffect(() => {
    if (items.length === 0) {
      if (appliedPromoCode) setAppliedPromo(null);
      setPromoError('');
      return;
    }
    if (!appliedPromoCode) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const result = await validatePromoCodeClient(appliedPromoCode, subtotal, lang);
        if (cancelled) return;
        if (!result.ok) {
          setAppliedPromo(null);
          setPromoError(result.error);
        } else {
          setAppliedPromo((prev) =>
            prev && prev.code === result.code && prev.discount === result.discount
              ? prev
              : { code: result.code, discount: result.discount }
          );
          setPromoError('');
        }
      } catch {
        // Keep current promo if transient network check fails
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [subtotal, items.length, appliedPromoCode, lang]);

  const remainingForFree =
    settings.freeDeliveryThreshold > 0
      ? Math.max(0, settings.freeDeliveryThreshold - subtotal)
      : 0;

  const handleApplyPromo = async () => {
    setPromoError('');
    if (!promoInput.trim()) return;
    setPromoLoading(true);
    try {
      const result = await validatePromoCodeClient(promoInput, subtotal, lang);
      if (!result.ok) {
        setAppliedPromo(null);
        setPromoError(result.error);
      } else {
        setAppliedPromo({ code: result.code, discount: result.discount });
      }
    } catch {
      setPromoError(lang === 'en' ? 'Could not validate code.' : 'تعذر التحقق من الكود.');
    } finally {
      setPromoLoading(false);
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedZone) {
      setSubmitError(lang === 'en' ? 'Please select a delivery zone.' : 'اختر منطقة التوصيل أولاً.');
      return;
    }
    setSubmitError('');
    setSubmitting(true);
    try {
      const result = await createOrderClient({
        customerName,
        customerPhone,
        zone: selectedZone,
        address,
        notes,
        paymentMethod,
        promoCode: appliedPromo?.code,
        discount,
        deliveryFee,
        subtotal,
        total,
        items,
        lang,
      });
      if (!result.ok) {
        setSubmitError(result.error);
      } else {
        setConfirmedOrder(result.order);
        setStep('confirmed');
        onClearCart();
        setAppliedPromo(null);
        setPromoInput('');
      }
    } catch {
      setSubmitError(lang === 'en' ? 'Connection error. Please retry.' : 'تعذر الاتصال بالسيرفر، حاول مرة أخرى.');
    } finally {
      setSubmitting(false);
    }
  };

  const resetAndClose = () => {
    if (step === 'confirmed') {
      setStep('cart');
      setConfirmedOrder(null);
    }
    onClose();
  };

  const whatsappText = confirmedOrder
    ? buildOrderWhatsAppText(confirmedOrder, storeName, currency, lang)
    : '';
  const whatsappUrl = confirmedOrder
    ? buildWhatsAppUrl(settings.whatsappNumber, whatsappText)
    : '#';

  const handleCopySummary = async () => {
    if (!whatsappText) return;
    try {
      await navigator.clipboard.writeText(whatsappText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const slideOffset = lang === 'ar' ? -420 : 420;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="cart-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm"
          onClick={resetAndClose}
          role="dialog"
          aria-modal="true"
          aria-label={t.cartTitle}
        >
          <motion.aside
            key="cart-panel"
            initial={{ x: slideOffset }}
            animate={{ x: 0 }}
            exit={{ x: slideOffset }}
            transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-md h-full flex flex-col border-s shadow-2xl overflow-hidden"
            style={{
              backgroundColor: 'var(--store-surface)',
              color: 'var(--store-ink)',
              borderColor: 'var(--store-border)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              className="px-6 py-4 flex items-center justify-between border-b shrink-0"
              style={{ borderColor: 'var(--store-border)' }}
            >
              <div className="flex items-center gap-2.5">
                <ShoppingBag className="w-5 h-5" style={{ color: 'var(--store-accent)' }} />
                <h2 className="text-base font-bold">
                  {step === 'cart' && `${t.cartTitle} (${items.reduce((s, i) => s + i.quantity, 0)})`}
                  {step === 'checkout' && t.checkoutTitle}
                  {step === 'confirmed' && t.confirmedTitle}
                </h2>
              </div>
              <button
                type="button"
                onClick={resetAndClose}
                aria-label="Close"
                className="w-9 h-9 flex items-center justify-center border hover:opacity-75 cursor-pointer"
                style={{
                  borderColor: 'var(--store-border)',
                  borderRadius: 'var(--store-radius)',
                }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-6">
              {step === 'confirmed' && confirmedOrder ? (
                <motion.div
                  initial={{ opacity: 0, x: lang === 'ar' ? -20 : 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="space-y-6"
                >
                  <div
                    className="p-5 border text-center space-y-2"
                    style={{
                      backgroundColor: 'var(--store-surface-alt)',
                      borderColor: 'var(--store-border)',
                      borderRadius: 'var(--store-radius-lg)',
                      boxShadow: 'var(--store-glow-card)',
                    }}
                  >
                    <CheckCircle2 className="w-10 h-10 mx-auto" style={{ color: 'var(--store-accent)' }} />
                    <div className="text-xs font-mono-num" style={{ color: 'var(--store-muted)' }}>
                      #{confirmedOrder.orderNumber}
                    </div>
                    <h3 className="text-lg font-bold">{t.orderConfirmedHeading}</h3>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--store-muted)' }}>
                      {t.orderConfirmedDesc}
                    </p>
                  </div>

                  <div
                    className="p-4 border space-y-2.5 text-sm"
                    style={{
                      borderColor: 'var(--store-border)',
                      borderRadius: 'var(--store-radius)',
                    }}
                  >
                    <div className="flex justify-between">
                      <span style={{ color: 'var(--store-muted)' }}>{t.fullName.replace(' *', '')}</span>
                      <span className="font-semibold">{confirmedOrder.customerName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span style={{ color: 'var(--store-muted)' }}>{t.zone.replace(' *', '')}</span>
                      <span>{confirmedOrder.zoneName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span style={{ color: 'var(--store-muted)' }}>{t.total}</span>
                      <span className="font-bold font-mono-num">
                        {confirmedOrder.total} {currency}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-3.5 px-4 font-bold text-sm flex items-center justify-center gap-2 transition-transform active:scale-95"
                      style={{
                        backgroundColor: 'var(--store-accent)',
                        color: 'var(--store-accent-ink)',
                        borderRadius: 'var(--store-radius)',
                        boxShadow: 'var(--store-glow-btn)',
                      }}
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>{t.sendWhatsapp}</span>
                    </a>

                    <button
                      type="button"
                      onClick={handleCopySummary}
                      className="w-full py-2.5 px-4 text-xs font-semibold border flex items-center justify-center gap-2 hover:opacity-80 cursor-pointer"
                      style={{
                        borderColor: 'var(--store-border)',
                        borderRadius: 'var(--store-radius)',
                      }}
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{copied ? t.copied : t.copySummary}</span>
                    </button>

                    <button
                      type="button"
                      onClick={resetAndClose}
                      className="w-full py-2.5 px-4 text-xs font-medium hover:underline cursor-pointer"
                      style={{ color: 'var(--store-muted)' }}
                    >
                      {t.backToShop}
                    </button>
                  </div>
                </motion.div>
              ) : items.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-16 space-y-4">
                  <div
                    className="w-16 h-16 flex items-center justify-center border"
                    style={{
                      backgroundColor: 'var(--store-surface-alt)',
                      borderColor: 'var(--store-border)',
                      borderRadius: 'var(--store-radius-lg)',
                    }}
                  >
                    <ShoppingBag className="w-7 h-7 opacity-60" />
                  </div>
                  <div className="space-y-1">
                    <p className="font-bold text-base">{t.emptyCart}</p>
                    <p className="text-xs max-w-[240px]" style={{ color: 'var(--store-muted)' }}>
                      {t.emptyCartSub}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-5 py-2.5 text-xs font-bold cursor-pointer"
                    style={{
                      backgroundColor: 'var(--store-accent)',
                      color: 'var(--store-accent-ink)',
                      borderRadius: 'var(--store-radius)',
                      boxShadow: 'var(--store-glow-btn)',
                    }}
                  >
                    {t.browseProducts}
                  </button>
                </div>
              ) : step === 'cart' ? (
                <div className="space-y-5">
                  {settings.freeDeliveryThreshold > 0 && (
                    <div
                      className="p-3.5 border text-xs space-y-2"
                      style={{
                        backgroundColor: 'var(--store-surface-alt)',
                        borderColor: 'var(--store-border)',
                        borderRadius: 'var(--store-radius)',
                      }}
                    >
                      <div className="flex justify-between font-medium">
                        <span>
                          {remainingForFree > 0
                            ? `${t.freeDeliveryRemaining} ${remainingForFree} ${currency}`
                            : t.freeDeliveryUnlocked}
                        </span>
                        <span className="font-mono-num">
                          {Math.min(100, Math.round((subtotal / settings.freeDeliveryThreshold) * 100))}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 overflow-hidden bg-black/20" style={{ borderRadius: '99px' }}>
                        <div
                          className="h-full transition-all duration-300"
                          style={{
                            width: `${Math.min(100, (subtotal / settings.freeDeliveryThreshold) * 100)}%`,
                            backgroundColor: 'var(--store-accent)',
                          }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="divide-y" style={{ borderColor: 'var(--store-border)' }}>
                    {items.map(({ product, quantity }) => (
                      <div
                        key={product.id}
                        className="py-4 flex gap-3.5 items-center"
                        style={{ borderColor: 'var(--store-border)' }}
                      >
                        <div
                          className="w-16 h-16 shrink-0 overflow-hidden border"
                          style={{
                            borderColor: 'var(--store-border)',
                            borderRadius: 'var(--store-radius)',
                          }}
                        >
                          <ProductVisual
                            src={product.image}
                            alt={pickText(lang, product.name, product.nameEn)}
                            className="w-full h-full"
                          />
                        </div>
                        <div className="flex-1 min-w-0 space-y-1">
                          <h4 className="text-sm font-semibold truncate">
                            {pickText(lang, product.name, product.nameEn)}
                          </h4>
                          <div className="text-xs flex items-center gap-2" style={{ color: 'var(--store-muted)' }}>
                            <span>{pickText(lang, product.unit, product.unitEn)}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-num font-semibold" style={{ color: 'var(--store-ink)' }}>
                              {product.price * quantity} {currency}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <div
                            className="flex items-center border"
                            style={{
                              borderColor: 'var(--store-border)',
                              borderRadius: 'var(--store-radius)',
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => onUpdateQty(product.id, -1)}
                              className="w-8 h-8 flex items-center justify-center hover:opacity-70 cursor-pointer"
                              aria-label="-"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="w-7 text-center text-xs font-mono-num font-semibold">{quantity}</span>
                            <button
                              type="button"
                              onClick={() => onUpdateQty(product.id, 1)}
                              className="w-8 h-8 flex items-center justify-center hover:opacity-70 cursor-pointer"
                              aria-label="+"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => onRemoveItem(product.id)}
                            className="w-8 h-8 flex items-center justify-center opacity-60 hover:opacity-100 cursor-pointer"
                            aria-label="Remove"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Promo Code */}
                  <div className="pt-2 space-y-2">
                    <label className="text-xs font-semibold block" style={{ color: 'var(--store-muted)' }}>
                      {t.promoLabel}
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={promoInput}
                        onChange={(e) => setPromoInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleApplyPromo();
                          }
                        }}
                        placeholder={t.promoPlaceholder}
                        className="flex-1 px-3 py-2 text-sm border outline-none bg-transparent"
                        style={{
                          borderColor: 'var(--store-border)',
                          borderRadius: 'var(--store-radius)',
                        }}
                      />
                      <button
                        type="button"
                        disabled={promoLoading}
                        onClick={handleApplyPromo}
                        className="px-4 py-2 text-xs font-semibold border hover:opacity-80 cursor-pointer whitespace-nowrap"
                        style={{
                          borderColor: 'var(--store-border)',
                          backgroundColor: 'var(--store-surface-alt)',
                          borderRadius: 'var(--store-radius)',
                        }}
                      >
                        {promoLoading ? '...' : t.apply}
                      </button>
                    </div>
                    {promoError && <p className="text-xs text-red-500">{promoError}</p>}
                    {appliedPromo && (
                      <div className="flex items-center justify-between text-xs text-emerald-500 font-medium">
                        <span>
                          {appliedPromo.code}: -{appliedPromo.discount} {currency}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setAppliedPromo(null);
                            setPromoError('');
                          }}
                          className="p-0.5 hover:opacity-75 cursor-pointer"
                          aria-label="Remove promo"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <motion.form
                  id="checkout-form"
                  initial={{ opacity: 0, x: lang === 'ar' ? -20 : 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  onSubmit={handleSubmitOrder}
                  className="space-y-4"
                >
                  {submitError && (
                    <div
                      className="p-3 text-xs border border-red-500/40 bg-red-500/10 text-red-500"
                      style={{ borderRadius: 'var(--store-radius)' }}
                    >
                      {submitError}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold block">{t.fullName}</label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder={t.namePlaceholder}
                      className="w-full px-3.5 py-2.5 text-sm border outline-none bg-transparent"
                      style={{ borderColor: 'var(--store-border)', borderRadius: 'var(--store-radius)' }}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold block">{t.phone}</label>
                    <input
                      type="tel"
                      required
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="01xxxxxxxxx"
                      className="w-full px-3.5 py-2.5 text-sm border outline-none bg-transparent font-mono-num"
                      style={{ borderColor: 'var(--store-border)', borderRadius: 'var(--store-radius)' }}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold block">{t.zone}</label>
                    <select
                      value={selectedZone?.id || ''}
                      onChange={(e) => setZoneId(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border outline-none"
                      style={{
                        backgroundColor: 'var(--store-surface)',
                        color: 'var(--store-ink)',
                        borderColor: 'var(--store-border)',
                        borderRadius: 'var(--store-radius)',
                      }}
                    >
                      {deliveryZones.map((zone) => (
                        <option key={zone.id} value={zone.id}>
                          {pickText(lang, zone.name, zone.nameEn)} (
                          {isFreeDelivery ? t.free : `${zone.fee} ${currency}`})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold block">{t.address}</label>
                    <textarea
                      required
                      rows={2}
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder={t.addressPlaceholder}
                      className="w-full px-3.5 py-2.5 text-sm border outline-none bg-transparent resize-none"
                      style={{ borderColor: 'var(--store-border)', borderRadius: 'var(--store-radius)' }}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold block">{t.paymentMethod}</label>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'cash', label: t.payCash },
                          { id: 'instapay', label: t.payInstapay },
                          { id: 'wallet', label: t.payWallet },
                        ] as const
                      ).map((pm) => (
                        <button
                          key={pm.id}
                          type="button"
                          onClick={() => setPaymentMethod(pm.id)}
                          className="py-2 px-2 text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap"
                          style={{
                            borderColor:
                              paymentMethod === pm.id ? 'var(--store-accent)' : 'var(--store-border)',
                            backgroundColor:
                              paymentMethod === pm.id ? 'var(--store-accent)' : 'transparent',
                            color:
                              paymentMethod === pm.id ? 'var(--store-accent-ink)' : 'var(--store-ink)',
                            borderRadius: 'var(--store-radius)',
                          }}
                        >
                          {pm.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold block">{t.notes}</label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder={t.notesPlaceholder}
                      className="w-full px-3.5 py-2.5 text-sm border outline-none bg-transparent"
                      style={{ borderColor: 'var(--store-border)', borderRadius: 'var(--store-radius)' }}
                    />
                  </div>
                </motion.form>
              )}
            </div>

            {/* Footer Totals & CTA */}
            {items.length > 0 && step !== 'confirmed' && (
              <div
                className="p-6 border-t space-y-4 shrink-0"
                style={{
                  backgroundColor: 'var(--store-surface-alt)',
                  borderColor: 'var(--store-border)',
                }}
              >
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span style={{ color: 'var(--store-muted)' }}>{t.subtotal}</span>
                    <span className="font-mono-num font-semibold">
                      {subtotal} {currency}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span style={{ color: 'var(--store-muted)' }}>{t.deliveryFee}</span>
                    <span className="font-mono-num font-semibold">
                      {deliveryFee === 0 ? t.free : `${deliveryFee} ${currency}`}
                    </span>
                  </div>
                  {discount > 0 && (
                    <div className="flex justify-between text-emerald-500">
                      <span>{t.discount}</span>
                      <span className="font-mono-num font-semibold">
                        -{discount} {currency}
                      </span>
                    </div>
                  )}
                  <div
                    className="flex justify-between text-base font-bold pt-2 border-t"
                    style={{ borderColor: 'var(--store-border)' }}
                  >
                    <span>{t.total}</span>
                    <span className="font-mono-num">
                      {total} {currency}
                    </span>
                  </div>
                </div>

                {step === 'cart' ? (
                  <button
                    type="button"
                    disabled={!settings.isStoreOpen}
                    onClick={() => setStep('checkout')}
                    className="w-full py-3.5 px-4 font-bold text-sm transition-transform active:scale-95 disabled:opacity-50 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--store-accent)',
                      color: 'var(--store-accent-ink)',
                      borderRadius: 'var(--store-radius)',
                      boxShadow: 'var(--store-glow-btn)',
                    }}
                  >
                    {settings.isStoreOpen ? t.proceedCheckout : t.closedNow}
                  </button>
                ) : (
                  <div className="flex gap-2.5">
                    <button
                      type="button"
                      onClick={() => setStep('cart')}
                      className="px-4 py-3 text-xs font-semibold border cursor-pointer"
                      style={{
                        borderColor: 'var(--store-border)',
                        borderRadius: 'var(--store-radius)',
                      }}
                    >
                      {t.back}
                    </button>
                    <button
                      type="submit"
                      form="checkout-form"
                      disabled={submitting}
                      className="flex-1 py-3 px-4 font-bold text-sm flex items-center justify-center gap-2 transition-transform active:scale-95 disabled:opacity-50 cursor-pointer"
                      style={{
                        backgroundColor: 'var(--store-accent)',
                        color: 'var(--store-accent-ink)',
                        borderRadius: 'var(--store-radius)',
                        boxShadow: 'var(--store-glow-btn)',
                      }}
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>{submitting ? t.submitting : t.confirmWhatsappBtn}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
