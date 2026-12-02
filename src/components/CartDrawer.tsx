import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, Clock, Copy, MapPin, MessageCircle, Minus, Plus, RotateCcw, ShoppingBag, Store, Trash2, Truck, X } from 'lucide-react';
import type { AppLang, DeliveryZone, FulfillmentType, Order, OrderItem, PaymentMethod, PickupLocation, Product, PromoCode, StoreSettings } from '../types/store';
import { createOrderClient, validatePromoCodeClient } from '../services/firestoreStore';
import { getStoreCopy, pickText } from '../utils/i18n';
import { buildOrderWhatsAppText, buildWhatsAppUrl } from '../utils/whatsapp';
import { AnimatedCounter, AnimatedProgressBar } from './KineticPrimitives';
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
  pickupLocations: PickupLocation[];
  activePromos?: PromoCode[];
  pendingPromoCode?: string | null;
  onClearPendingPromo?: () => void;
  lang: AppLang;
  recentOrders?: Order[];
  onOrderCreated?: (order: Order) => void;
  onReorder?: (items: OrderItem[]) => void;
  onUpdateQty: (productId: string, delta: number) => void;
  onRemoveItem: (productId: string) => void;
  onClearCart: () => void;
}

const CHECKOUT_PROFILE_KEY = 'zest_checkout_profile_v1';

export function CartDrawer({
  open,
  onClose,
  items,
  settings,
  deliveryZones,
  pickupLocations,
  activePromos = [],
  pendingPromoCode,
  onClearPendingPromo,
  lang,
  recentOrders = [],
  onOrderCreated,
  onReorder,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
}: CartDrawerProps) {
  const t = getStoreCopy(lang, settings);
  const currency = pickText(lang, settings.currency, settings.currencyEn);
  const storeName = pickText(lang, settings.storeName, settings.storeNameEn);

  const hasDeliveryZones = deliveryZones.length > 0;
  const hasPickupLocations = pickupLocations.length > 0;

  const savedProfile = useMemo(() => {
    try {
      const raw = localStorage.getItem(CHECKOUT_PROFILE_KEY);
      if (raw) {
        return JSON.parse(raw) as Partial<{
          customerName: string;
          customerPhone: string;
          fulfillmentType: FulfillmentType;
          zoneId: string;
          pickupLocationId: string;
          address: string;
          paymentMethod: PaymentMethod;
        }>;
      }
    } catch {
      // Ignore storage error
    }
    return {};
  }, []);

  const [step, setStep] = useState<'cart' | 'checkout' | 'confirmed'>('cart');
  const [customerName, setCustomerName] = useState(() => savedProfile.customerName || '');
  const [customerPhone, setCustomerPhone] = useState(() => savedProfile.customerPhone || '');
  const [fulfillmentType, setFulfillmentType] = useState<FulfillmentType>(() => {
    if (savedProfile.fulfillmentType === 'pickup' && hasPickupLocations) return 'pickup';
    if (!hasDeliveryZones && hasPickupLocations) return 'pickup';
    return 'delivery';
  });
  const [zoneId, setZoneId] = useState(() => savedProfile.zoneId || deliveryZones[0]?.id || '');
  const [pickupLocationId, setPickupLocationId] = useState(
    () => savedProfile.pickupLocationId || pickupLocations[0]?.id || ''
  );
  const [address, setAddress] = useState(() => savedProfile.address || '');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(() => savedProfile.paymentMethod || 'cash');

  useEffect(() => {
    try {
      localStorage.setItem(
        CHECKOUT_PROFILE_KEY,
        JSON.stringify({
          customerName,
          customerPhone,
          fulfillmentType,
          zoneId,
          pickupLocationId,
          address,
          paymentMethod,
        })
      );
    } catch {
      // Ignore storage error
    }
  }, [customerName, customerPhone, fulfillmentType, zoneId, pickupLocationId, address, paymentMethod]);

  useEffect(() => {
    if (deliveryZones.length > 0 && !deliveryZones.some((z) => z.id === zoneId)) {
      setZoneId(deliveryZones[0].id);
    } else if (deliveryZones.length === 0 && zoneId) {
      setZoneId('');
    }
  }, [deliveryZones, zoneId]);

  useEffect(() => {
    if (pickupLocations.length > 0 && !pickupLocations.some((p) => p.id === pickupLocationId)) {
      setPickupLocationId(pickupLocations[0].id);
    } else if (pickupLocations.length === 0 && pickupLocationId) {
      setPickupLocationId('');
    }
  }, [pickupLocations, pickupLocationId]);

  useEffect(() => {
    if (fulfillmentType === 'delivery' && !hasDeliveryZones && hasPickupLocations) {
      setFulfillmentType('pickup');
    } else if (fulfillmentType === 'pickup' && !hasPickupLocations && hasDeliveryZones) {
      setFulfillmentType('delivery');
    }
  }, [fulfillmentType, hasDeliveryZones, hasPickupLocations]);

  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<{ code: string; discount: number } | null>(null);
  const [promoError, setPromoError] = useState('');
  const [promoLoading, setPromoLoading] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const [copied, setCopied] = useState(false);

  const hasOutOfStockItem = useMemo(
    () => items.some((entry) => !entry.product.inStock),
    [items]
  );

  const subtotal = useMemo(
    () => items.reduce((sum, entry) => sum + entry.product.price * entry.quantity, 0),
    [items]
  );

  const selectedZone = useMemo(
    () => deliveryZones.find((z) => z.id === zoneId) || deliveryZones[0],
    [deliveryZones, zoneId]
  );

  const selectedPickupLocation = useMemo(
    () => pickupLocations.find((p) => p.id === pickupLocationId) || pickupLocations[0],
    [pickupLocations, pickupLocationId]
  );

  const isPickup = fulfillmentType === 'pickup' && hasPickupLocations;
  const isFreeDelivery =
    settings.freeDeliveryThreshold > 0 && subtotal >= settings.freeDeliveryThreshold;
  const deliveryFee =
    items.length === 0 || isPickup ? 0 : isFreeDelivery ? 0 : selectedZone?.fee || 0;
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

  useEffect(() => {
    if (!open || !pendingPromoCode) return;
    const targetCode = pendingPromoCode.trim();
    if (!targetCode) return;
    setPromoInput(targetCode);
    setPromoError('');
    onClearPendingPromo?.();
    if (items.length === 0) return;

    let cancelled = false;
    setPromoLoading(true);
    void (async () => {
      try {
        const result = await validatePromoCodeClient(targetCode, subtotal, lang);
        if (cancelled) return;
        if (!result.ok) {
          setAppliedPromo(null);
          setPromoError(result.error);
        } else {
          setAppliedPromo({ code: result.code, discount: result.discount });
        }
      } catch {
        if (!cancelled) {
          setPromoError(lang === 'en' ? 'Could not validate code.' : 'تعذر التحقق من الكود.');
        }
      } finally {
        if (!cancelled) setPromoLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, pendingPromoCode, items.length, subtotal, lang, onClearPendingPromo]);

  const remainingForFree =
    settings.freeDeliveryThreshold > 0
      ? Math.max(0, settings.freeDeliveryThreshold - subtotal)
      : 0;

  const handleApplyPromo = async (codeOverride?: string) => {
    setPromoError('');
    const targetCode = (codeOverride !== undefined ? codeOverride : promoInput).trim();
    if (!targetCode) return;
    if (codeOverride !== undefined) setPromoInput(targetCode);
    setPromoLoading(true);
    try {
      const result = await validatePromoCodeClient(targetCode, subtotal, lang);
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
    if (!hasDeliveryZones && !hasPickupLocations) {
      setSubmitError(
        lang === 'en'
          ? 'No delivery zones or pickup locations are configured yet.'
          : 'لا توجد مناطق توصيل أو أماكن استلام مضافة حالياً.'
      );
      return;
    }
    if (isPickup && !selectedPickupLocation) {
      setSubmitError(lang === 'en' ? 'Please select a pickup location.' : 'اختر مكان الاستلام أولاً.');
      return;
    }
    if (!isPickup && !selectedZone) {
      setSubmitError(lang === 'en' ? 'Please select a delivery zone.' : 'اختر منطقة التوصيل أولاً.');
      return;
    }
    setSubmitError('');
    setSubmitting(true);
    try {
      const result = await createOrderClient({
        customerName,
        customerPhone,
        fulfillmentType: isPickup ? 'pickup' : 'delivery',
        pickupLocation: isPickup ? selectedPickupLocation : undefined,
        zone: !isPickup ? selectedZone : undefined,
        address: isPickup ? '' : address,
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
        onOrderCreated?.(result.order);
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
          transition={{ duration: 0.12 }}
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
            transition={{ duration: 0.17, ease: [0.16, 1, 0.3, 1] }}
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

            {/* Animated 3-Step Checkout Progress Bar */}
            {(items.length > 0 || step === 'confirmed') && (
              <div
                className="px-6 py-3 border-b space-y-2 shrink-0"
                style={{
                  backgroundColor: 'var(--store-surface-alt)',
                  borderColor: 'var(--store-border)',
                }}
              >
                <div className="flex items-center justify-between text-[11px] font-bold">
                  {[
                    { id: 'cart', label: t.cart },
                    { id: 'checkout', label: t.checkoutTitle },
                    { id: 'confirmed', label: t.confirmedTitle },
                  ].map((s, idx) => {
                    const activeIdx = step === 'cart' ? 0 : step === 'checkout' ? 1 : 2;
                    const active = idx <= activeIdx;
                    return (
                      <div key={s.id} className="flex items-center gap-1.5">
                        <motion.span
                          animate={{
                            scale: idx === activeIdx ? [1, 1.22, 1] : 1,
                          }}
                          transition={{ duration: 0.16 }}
                          className="w-4 h-4 rounded-full border flex items-center justify-center text-[10px] font-mono-num"
                          style={{
                            borderColor: active ? 'var(--store-accent)' : 'var(--store-border)',
                            backgroundColor: active ? 'var(--store-accent)' : 'transparent',
                            color: active ? 'var(--store-accent-ink)' : 'var(--store-muted)',
                          }}
                        >
                          {idx + 1}
                        </motion.span>
                        <span style={{ color: active ? 'var(--store-ink)' : 'var(--store-muted)' }}>
                          {s.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <AnimatedProgressBar
                  percent={step === 'cart' ? 33 : step === 'checkout' ? 67 : 100}
                  origin={lang === 'ar' ? 'right' : 'left'}
                  heightClass="h-1.5"
                />
              </div>
            )}

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-6">
              <AnimatePresence mode="wait">
              {step === 'confirmed' && confirmedOrder ? (
                <motion.div
                  key="cart-step-confirmed"
                  initial={{ opacity: 0, x: lang === 'ar' ? -20 : 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: lang === 'ar' ? 20 : -20 }}
                  transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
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
                    <motion.div
                      initial={{ scale: 0, rotate: -25 }}
                      animate={{ scale: 1, rotate: 0 }}
                      transition={{ type: 'spring', stiffness: 360, damping: 18 }}
                      className="inline-flex"
                    >
                      <CheckCircle2 className="w-10 h-10 mx-auto" style={{ color: 'var(--store-accent)' }} />
                    </motion.div>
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
                    <div className="flex justify-between gap-2">
                      <span style={{ color: 'var(--store-muted)' }}>{t.fullName.replace(' *', '')}</span>
                      <span className="font-semibold">{confirmedOrder.customerName}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span style={{ color: 'var(--store-muted)' }}>{t.fulfillmentLabel.replace(' *', '')}</span>
                      <span className="font-semibold">
                        {confirmedOrder.fulfillmentType === 'pickup'
                          ? t.fulfillmentPickup
                          : t.fulfillmentDelivery}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span style={{ color: 'var(--store-muted)' }}>
                        {confirmedOrder.fulfillmentType === 'pickup'
                          ? t.pickupLocationLabel.replace(' *', '')
                          : t.zone.replace(' *', '')}
                      </span>
                      <span className="text-end font-semibold">
                        {confirmedOrder.fulfillmentType === 'pickup'
                          ? confirmedOrder.pickupLocationName || confirmedOrder.zoneName
                          : confirmedOrder.zoneName}
                      </span>
                    </div>
                    {confirmedOrder.fulfillmentType === 'pickup' && confirmedOrder.address && (
                      <div className="flex justify-between gap-2 text-xs">
                        <span style={{ color: 'var(--store-muted)' }}>{t.pickupAddressLabel}</span>
                        <span className="text-end">{confirmedOrder.address}</span>
                      </div>
                    )}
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
                <motion.div
                  key="cart-step-empty"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.13 }}
                  className="space-y-6"
                >
                  <div className="flex flex-col items-center justify-center text-center py-10 space-y-4">
                    <motion.div
                      animate={{ y: [0, -7, 0] }}
                      transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
                      className="w-16 h-16 flex items-center justify-center border"
                      style={{
                        backgroundColor: 'var(--store-surface-alt)',
                        borderColor: 'var(--store-border)',
                        borderRadius: 'var(--store-radius-lg)',
                      }}
                    >
                      <ShoppingBag className="w-7 h-7 opacity-60" />
                    </motion.div>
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

                  {recentOrders.length > 0 && (
                    <div
                      className="pt-5 border-t space-y-3"
                      style={{ borderColor: 'var(--store-border)' }}
                    >
                      <h3 className="text-xs font-extrabold uppercase tracking-wide" style={{ color: 'var(--store-muted)' }}>
                        {t.recentOrdersTitle}
                      </h3>
                      <div className="space-y-2.5">
                        {recentOrders.slice(0, 3).map((ord) => {
                          const resendUrl = buildWhatsAppUrl(
                            settings.whatsappNumber,
                            buildOrderWhatsAppText(ord, storeName, currency, lang)
                          );
                          return (
                            <div
                              key={ord.id}
                              className="p-3 border space-y-2 text-xs"
                              style={{
                                backgroundColor: 'var(--store-surface-alt)',
                                borderColor: 'var(--store-border)',
                                borderRadius: 'var(--store-radius)',
                              }}
                            >
                              <div className="flex items-center justify-between font-bold">
                                <span className="font-mono-num">#{ord.orderNumber}</span>
                                <span className="font-mono-num" style={{ color: 'var(--store-accent)' }}>
                                  {ord.total} {currency}
                                </span>
                              </div>
                              <p className="text-[11px] line-clamp-1" style={{ color: 'var(--store-muted)' }}>
                                {(ord.items || []).map((i) => `${i.name} ×${i.quantity}`).join(' · ')}
                              </p>
                              <div className="flex items-center gap-2 pt-1">
                                {onReorder && (
                                  <button
                                    type="button"
                                    onClick={() => onReorder(ord.items || [])}
                                    className="flex-1 py-1.5 px-2.5 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                                    style={{
                                      backgroundColor: 'var(--store-accent)',
                                      color: 'var(--store-accent-ink)',
                                      borderRadius: 'var(--store-radius)',
                                    }}
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>{t.reorderBtn}</span>
                                  </button>
                                )}
                                <a
                                  href={resendUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="py-1.5 px-2.5 text-[11px] font-semibold border flex items-center justify-center gap-1"
                                  style={{
                                    borderColor: 'var(--store-border)',
                                    borderRadius: 'var(--store-radius)',
                                  }}
                                >
                                  <MessageCircle className="w-3 h-3" />
                                  <span>{t.whatsappChat}</span>
                                </a>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </motion.div>
              ) : step === 'cart' ? (
                <motion.div
                  key="cart-step-cart"
                  initial={{ opacity: 0, x: lang === 'ar' ? 18 : -18 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: lang === 'ar' ? -18 : 18 }}
                  transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                  className="space-y-5"
                >
                  <div className="flex items-center justify-end">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.94 }}
                      onClick={onClearCart}
                      className="text-[11px] font-semibold inline-flex items-center gap-1 opacity-75 hover:opacity-100 cursor-pointer"
                      style={{ color: 'var(--store-muted)' }}
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{t.clearCart}</span>
                    </motion.button>
                  </div>

                  {hasOutOfStockItem && (
                    <div
                      className="p-3 text-xs border border-red-500/40 bg-red-500/10 text-red-500 font-semibold"
                      style={{ borderRadius: 'var(--store-radius)' }}
                    >
                      {t.itemOutOfStockNotice}
                    </div>
                  )}

                  {settings.freeDeliveryThreshold > 0 && (
                    <motion.div
                      animate={{ scale: remainingForFree === 0 ? [1, 1.02, 1] : 1 }}
                      transition={{ duration: 0.18 }}
                      className="p-3.5 border text-xs space-y-2"
                      style={{
                        backgroundColor: 'var(--store-surface-alt)',
                        borderColor: remainingForFree === 0 ? 'var(--store-accent)' : 'var(--store-border)',
                        borderRadius: 'var(--store-radius)',
                      }}
                    >
                      <div className="flex justify-between font-medium">
                        <span>
                          {remainingForFree > 0
                            ? `${t.freeDeliveryRemaining} ${remainingForFree} ${currency}`
                            : t.freeDeliveryUnlocked}
                        </span>
                        <AnimatedCounter
                          value={Math.min(100, Math.round((subtotal / settings.freeDeliveryThreshold) * 100))}
                          suffix="%"
                        />
                      </div>
                      <AnimatedProgressBar
                        percent={Math.min(100, (subtotal / settings.freeDeliveryThreshold) * 100)}
                        origin={lang === 'ar' ? 'right' : 'left'}
                        heightClass="h-2"
                      />
                    </motion.div>
                  )}

                  <div className="divide-y" style={{ borderColor: 'var(--store-border)' }}>
                    <AnimatePresence initial={false}>
                      {items.map(({ product, quantity }) => (
                        <motion.div
                          key={product.id}
                          layout
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, x: lang === 'ar' ? 30 : -30, height: 0, paddingTop: 0, paddingBottom: 0 }}
                          transition={{ duration: 0.14 }}
                          className="py-4 flex gap-3.5 items-center overflow-hidden"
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
                            <div className="text-xs flex items-center gap-2 flex-wrap" style={{ color: 'var(--store-muted)' }}>
                              <span>{pickText(lang, product.unit, product.unitEn)}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-num font-semibold" style={{ color: 'var(--store-ink)' }}>
                                {product.price * quantity} {currency}
                              </span>
                              {!product.inStock && (
                                <span className="text-[10px] font-bold text-red-500">({t.outOfStock})</span>
                              )}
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
                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.84 }}
                                onClick={() => onUpdateQty(product.id, -1)}
                                className="w-8 h-8 flex items-center justify-center hover:opacity-70 cursor-pointer"
                                aria-label="-"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </motion.button>
                              <motion.span
                                key={quantity}
                                initial={{ scale: 1.3 }}
                                animate={{ scale: 1 }}
                                className="w-7 text-center text-xs font-mono-num font-semibold"
                              >
                                {quantity}
                              </motion.span>
                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.84 }}
                                onClick={() => onUpdateQty(product.id, 1)}
                                className="w-8 h-8 flex items-center justify-center hover:opacity-70 cursor-pointer"
                                aria-label="+"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </motion.button>
                            </div>
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.85 }}
                              onClick={() => onRemoveItem(product.id)}
                              className="w-8 h-8 flex items-center justify-center opacity-60 hover:opacity-100 cursor-pointer"
                              aria-label="Remove"
                            >
                              <Trash2 className="w-4 h-4" />
                            </motion.button>
                          </div>
                        </motion.div>
                      ))}
                    </AnimatePresence>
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
                        onClick={() => void handleApplyPromo()}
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
                    {!appliedPromo && activePromos.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {activePromos.map((promo) => (
                          <button
                            key={promo.id}
                            type="button"
                            onClick={() => void handleApplyPromo(promo.code)}
                            className="px-2.5 py-1 text-[11px] border flex items-center gap-1.5 hover:opacity-85 cursor-pointer transition-colors"
                            style={{
                              borderColor: 'var(--store-border)',
                              backgroundColor: 'var(--store-surface-alt)',
                              borderRadius: 'var(--store-radius)',
                            }}
                          >
                            <span className="font-mono-num font-bold" style={{ color: 'var(--store-accent)' }}>
                              {promo.code}
                            </span>
                            <span style={{ color: 'var(--store-muted)' }}>
                              {promo.type === 'percent' ? `-${promo.value}%` : `-${promo.value} ${currency}`}
                              {promo.minOrder > 0 ? ` · ${t.minOrderLabel} ${promo.minOrder}` : ''}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </motion.div>
              ) : (
                <motion.form
                  key="cart-step-checkout"
                  id="checkout-form"
                  initial={{ opacity: 0, x: lang === 'ar' ? -20 : 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: lang === 'ar' ? 20 : -20 }}
                  transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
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

                  {/* Fulfillment Method Toggle (Home Delivery vs Store Pickup) */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold block">{t.fulfillmentLabel}</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={!hasDeliveryZones}
                        onClick={() => setFulfillmentType('delivery')}
                        className="py-2.5 px-3 text-xs font-semibold border transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        style={{
                          borderColor: !isPickup && hasDeliveryZones ? 'var(--store-accent)' : 'var(--store-border)',
                          backgroundColor: !isPickup && hasDeliveryZones ? 'var(--store-accent)' : 'transparent',
                          color: !isPickup && hasDeliveryZones ? 'var(--store-accent-ink)' : 'var(--store-ink)',
                          borderRadius: 'var(--store-radius)',
                        }}
                      >
                        <Truck className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{t.fulfillmentDelivery}</span>
                      </button>
                      <button
                        type="button"
                        disabled={!hasPickupLocations}
                        onClick={() => setFulfillmentType('pickup')}
                        className="py-2.5 px-3 text-xs font-semibold border transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        style={{
                          borderColor: isPickup ? 'var(--store-accent)' : 'var(--store-border)',
                          backgroundColor: isPickup ? 'var(--store-accent)' : 'transparent',
                          color: isPickup ? 'var(--store-accent-ink)' : 'var(--store-ink)',
                          borderRadius: 'var(--store-radius)',
                        }}
                      >
                        <Store className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{t.fulfillmentPickup}</span>
                      </button>
                    </div>
                  </div>

                  {!hasDeliveryZones && !hasPickupLocations ? (
                    <div
                      className="p-3 text-xs border border-amber-500/40 bg-amber-500/10"
                      style={{ borderRadius: 'var(--store-radius)' }}
                    >
                      {lang === 'en'
                        ? 'No delivery zones or pickup branches are configured yet.'
                        : 'لم يتم إضافة مناطق توصيل أو أماكن استلام بعد من لوحة التحكم.'}
                    </div>
                  ) : isPickup ? (
                    <div className="space-y-3">
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold block">{t.pickupLocationLabel}</label>
                        <select
                          value={selectedPickupLocation?.id || ''}
                          onChange={(e) => setPickupLocationId(e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm border outline-none"
                          style={{
                            backgroundColor: 'var(--store-surface)',
                            color: 'var(--store-ink)',
                            borderColor: 'var(--store-border)',
                            borderRadius: 'var(--store-radius)',
                          }}
                        >
                          {pickupLocations.map((loc) => (
                            <option key={loc.id} value={loc.id}>
                              {pickText(lang, loc.name, loc.nameEn)} ({t.free})
                            </option>
                          ))}
                        </select>
                      </div>

                      {selectedPickupLocation && (
                        <div
                          className="p-3.5 border space-y-1.5 text-xs"
                          style={{
                            backgroundColor: 'var(--store-surface-alt)',
                            borderColor: 'var(--store-border)',
                            borderRadius: 'var(--store-radius)',
                          }}
                        >
                          <div className="flex items-start gap-2">
                            <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0" style={{ color: 'var(--store-accent)' }} />
                            <div>
                              <span className="font-semibold">{t.pickupAddressLabel}: </span>
                              <span style={{ color: 'var(--store-muted)' }}>
                                {pickText(lang, selectedPickupLocation.address, selectedPickupLocation.addressEn)}
                              </span>
                            </div>
                          </div>
                          {pickText(lang, selectedPickupLocation.hours, selectedPickupLocation.hoursEn) && (
                            <div className="flex items-start gap-2">
                              <Clock className="w-3.5 h-3.5 mt-0.5 shrink-0" style={{ color: 'var(--store-accent)' }} />
                              <div>
                                <span className="font-semibold">{t.pickupHoursLabel}: </span>
                                <span style={{ color: 'var(--store-muted)' }}>
                                  {pickText(lang, selectedPickupLocation.hours, selectedPickupLocation.hoursEn)}
                                </span>
                              </div>
                            </div>
                          )}
                          <p className="text-[11px] font-semibold pt-0.5" style={{ color: 'var(--store-accent)' }}>
                            {t.pickupFreeNote}
                          </p>
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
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
                    </>
                  )}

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
              </AnimatePresence>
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
                    <span style={{ color: 'var(--store-muted)' }}>
                      {isPickup ? t.pickupFeeLabel : t.deliveryFee}
                    </span>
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
                    disabled={!settings.isStoreOpen || hasOutOfStockItem}
                    onClick={() => setStep('checkout')}
                    className="w-full py-3.5 px-4 font-bold text-sm transition-transform active:scale-95 disabled:opacity-50 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--store-accent)',
                      color: 'var(--store-accent-ink)',
                      borderRadius: 'var(--store-radius)',
                      boxShadow: 'var(--store-glow-btn)',
                    }}
                  >
                    {!settings.isStoreOpen
                      ? t.closedNow
                      : hasOutOfStockItem
                        ? t.outOfStock
                        : t.proceedCheckout}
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
