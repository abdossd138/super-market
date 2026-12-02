import { useState, useRef, useEffect, useMemo } from 'react';
import { motion, AnimatePresence, useScroll, useSpring, useTransform } from 'motion/react';
import { X, Send, Sparkles, ShoppingBag, Check, RotateCcw } from 'lucide-react';
import type { AppLang, DeliveryZone, PickupLocation, Product, StoreSettings } from '../types/store';
import type { CartEntry } from './CartDrawer';
import { getStoreCopy, pickText } from '../utils/i18n';
import { buildLocalZizoResponse, type ZizoContextOptions } from '../utils/zizoEngine';
import { ProductVisual } from './ProductVisual';

interface AiAssistantWidgetProps {
  products: Product[];
  currency: string;
  settings?: StoreSettings;
  lang?: AppLang;
  cart?: CartEntry[];
  deliveryZones?: DeliveryZone[];
  pickupLocations?: PickupLocation[];
  onAddToCart: (product: Product, quantity?: number) => void;
  onQuickViewProduct?: (product: Product) => void;
  cartItemCount?: number;
  overlayOpen?: boolean;
  contextView?: string;
}

interface Message {
  id: string;
  sender: 'ai' | 'user';
  text: string;
  products?: Product[];
}

function ZizoFace({
  isTalking,
  isThinking,
  scrollDir,
  size = 'md',
}: {
  isTalking: boolean;
  isThinking: boolean;
  scrollDir: 'up' | 'down' | 'idle';
  size?: 'md' | 'sm';
}) {
  const eyeShiftY = scrollDir === 'down' ? 2.2 : scrollDir === 'up' ? -2.2 : 0;
  const isSmall = size === 'sm';

  return (
    <div
      className={`relative z-10 flex flex-col items-center justify-center bg-slate-950 rounded-full border border-emerald-400/85 shadow-inner overflow-hidden ${
        isSmall ? 'w-9 h-9' : 'w-8 h-8 sm:w-10 sm:h-10'
      }`}
    >
      {/* Subtle face visor glow */}
      <span
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-b from-emerald-400/10 via-transparent to-cyan-400/10 pointer-events-none"
      />

      {/* Expressive blinking eyes tracking scroll direction */}
      <motion.div
        animate={{
          y: eyeShiftY,
          scaleY: isThinking ? [1, 0.35, 1] : [1, 1, 1, 0.14, 1],
        }}
        transition={{
          y: { type: 'spring', stiffness: 280, damping: 20 },
          scaleY: isThinking
            ? { duration: 0.9, repeat: Infinity, ease: 'easeInOut' }
            : { duration: 3.6, repeat: Infinity, times: [0, 0.85, 0.9, 0.94, 1] },
        }}
        className={`relative z-10 flex ${isSmall ? 'gap-1.5 mb-0.5' : 'gap-1.5 sm:gap-2 mb-0.5'}`}
      >
        <div
          className={`bg-emerald-400 rounded-full shadow-[0_0_6px_rgba(52,211,153,0.85)] ${
            isSmall ? 'w-1.5 h-2' : 'w-1.5 h-2 sm:w-2 sm:h-2.5'
          }`}
        />
        <div
          className={`bg-emerald-400 rounded-full shadow-[0_0_6px_rgba(52,211,153,0.85)] ${
            isSmall ? 'w-1.5 h-2' : 'w-1.5 h-2 sm:w-2 sm:h-2.5'
          }`}
        />
      </motion.div>

      {/* Lively talking / smiling mouth */}
      <motion.div
        animate={
          isTalking
            ? {
                scaleY: [0.45, 1.45, 0.6, 1.55, 0.5, 1.3],
                scaleX: [1, 0.85, 1.12, 0.88, 1.08, 0.95],
                borderRadius: ['999px', '6px', '999px', '6px', '999px', '999px'],
              }
            : isThinking
              ? {
                  scaleX: [0.65, 1.15, 0.65],
                  scaleY: [0.9, 1.2, 0.9],
                }
              : scrollDir !== 'idle'
                ? { scaleX: 1.22, scaleY: 1.3 }
                : { scaleX: 1, scaleY: 1 }
        }
        transition={
          isTalking
            ? { duration: 0.68, repeat: Infinity, ease: 'easeInOut' }
            : isThinking
              ? { duration: 0.8, repeat: Infinity, ease: 'easeInOut' }
              : { duration: 0.25 }
        }
        className={`relative z-10 bg-emerald-400 rounded-full shadow-[0_0_6px_rgba(52,211,153,0.7)] ${
          isSmall ? 'w-3 h-1' : 'w-3 sm:w-3.5 h-1 sm:h-1.5'
        }`}
      />
    </div>
  );
}

export function AiAssistantWidget({
  products,
  currency,
  settings,
  lang = 'ar',
  cart = [],
  deliveryZones = [],
  pickupLocations = [],
  onAddToCart,
  onQuickViewProduct,
  cartItemCount = 0,
  overlayOpen = false,
}: AiAssistantWidgetProps) {
  const t = getStoreCopy(lang, settings);
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [isTalking, setIsTalking] = useState(false);
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set());
  const [recentCartAlert, setRecentCartAlert] = useState<string | null>(null);

  // Automatic scroll-coupled motion & form-focus auto-dodge state
  const [scrollWaveY, setScrollWaveY] = useState(0);
  const [scrollTilt, setScrollTilt] = useState(0);
  const [scrollDir, setScrollDir] = useState<'up' | 'down' | 'idle'>('idle');
  const [inputFocused, setInputFocused] = useState(false);

  const { scrollYProgress } = useScroll();
  const smoothScrollProgress = useSpring(scrollYProgress, {
    stiffness: 110,
    damping: 22,
    mass: 0.65,
  });
  // Smooth automatic glide up/down along the left edge as the user scrolls the page
  const autoScrollTrackY = useTransform(smoothScrollProgress, [0, 0.5, 1], [0, -28, -56]);

  const [messages, setMessages] = useState<Message[]>(() => [
    {
      id: 'msg-1',
      sender: 'ai',
      text: t.aiWelcome,
    },
  ]);

  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id === 'msg-1' && prev[0].text !== t.aiWelcome) {
        return [{ ...prev[0], text: t.aiWelcome }];
      }
      return prev;
    });
  }, [t.aiWelcome]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const prevCartCountRef = useRef(cartItemCount);
  const prevScrollYRef = useRef(typeof window !== 'undefined' ? window.scrollY : 0);
  const scrollIdleTimerRef = useRef<number | null>(null);
  const talkingTimerRef = useRef<number | null>(null);

  const triggerTalkingBurst = (durationMs = 3600) => {
    setIsTalking(true);
    if (talkingTimerRef.current) window.clearTimeout(talkingTimerRef.current);
    talkingTimerRef.current = window.setTimeout(() => {
      setIsTalking(false);
    }, durationMs);
  };

  useEffect(() => {
    return () => {
      if (talkingTimerRef.current) window.clearTimeout(talkingTimerRef.current);
    };
  }, []);

  // Automatic smooth scroll-reactive wave, lean & eye tracking (never jumps sides!)
  useEffect(() => {
    const handleScroll = () => {
      const y = window.scrollY;
      const delta = y - prevScrollYRef.current;
      prevScrollYRef.current = y;

      setScrollWaveY(Math.sin(y * 0.015) * 10);

      if (Math.abs(delta) > 1.2) {
        setScrollDir(delta > 0 ? 'down' : 'up');
        const clampedTilt = Math.max(-10, Math.min(10, delta * 0.35));
        setScrollTilt(clampedTilt);
      }

      if (scrollIdleTimerRef.current) {
        window.clearTimeout(scrollIdleTimerRef.current);
      }
      scrollIdleTimerRef.current = window.setTimeout(() => {
        setScrollDir('idle');
        setScrollTilt(0);
      }, 240);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (scrollIdleTimerRef.current) window.clearTimeout(scrollIdleTimerRef.current);
    };
  }, []);

  // Automatically tuck out of the way whenever a form input/select/textarea (e.g. delivery/payment) is focused
  useEffect(() => {
    const isFormField = (el: EventTarget | null): el is HTMLElement => {
      if (!(el instanceof HTMLElement)) return false;
      if (el.closest('[data-zizo-widget="true"]')) return false;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
    };

    const onFocusIn = (e: FocusEvent) => {
      if (isFormField(e.target)) setInputFocused(true);
    };
    const onFocusOut = () => {
      window.setTimeout(() => {
        if (!isFormField(document.activeElement)) {
          setInputFocused(false);
        }
      }, 80);
    };

    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);

  useEffect(() => {
    const prev = prevCartCountRef.current;
    prevCartCountRef.current = cartItemCount;
    if (cartItemCount > prev) {
      setRecentCartAlert(`🛒 ${t.aiCartAddedToast}`);
      triggerTalkingBurst(3400);
      const timer = setTimeout(() => setRecentCartAlert(null), 3500);
      return () => clearTimeout(timer);
    }
  }, [cartItemCount, t.aiCartAddedToast]);

  useEffect(() => {
    if (!isOpen) return;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, messages]);

  const zizoContext = useMemo<ZizoContextOptions>(
    () => ({
      lang,
      currency,
      storeName: settings ? pickText(lang, settings.storeName, settings.storeNameEn) : undefined,
      freeDeliveryThreshold: settings?.freeDeliveryThreshold,
      isStoreOpen: settings?.isStoreOpen,
      deliveryZones,
      pickupLocations,
      cart: cart.map((entry) => ({
        productId: entry.product.id,
        name: pickText(lang, entry.product.name, entry.product.nameEn),
        price: entry.product.price,
        quantity: entry.quantity,
      })),
    }),
    [lang, currency, settings, deliveryZones, pickupLocations, cart]
  );

  const quickChips = useMemo(
    () =>
      lang === 'en'
        ? [
            { label: '🍲 Complete Koshari', prompt: 'I want to cook authentic Egyptian Koshari' },
            { label: '💰 Bechamel: Luxury vs Budget', prompt: 'How to make pasta bechamel deluxe or budget-friendly?' },
            { label: '🫓 Mahshi Feast', prompt: 'I want to cook Egyptian Mahshi' },
            { label: '🚚 Delivery & Branches', prompt: 'What are your delivery zones and free delivery threshold?' },
          ]
        : [
            { label: '🍲 مكونات الكشري كاملة', prompt: 'عايز أعمل كشري مصري بكل مكوناته' },
            { label: '💰 بشاميل موفر vs جامد', prompt: 'عايز أعمل مكرونة بشاميل جامدة أو على قد الإيد' },
            { label: '🫓 محشي مشكل', prompt: 'عاوز أعمل محشي مشكل' },
            { label: '🚚 التوصيل والاستلام', prompt: 'ايه مناطق التوصيل وأماكن الاستلام؟' },
          ],
    [lang]
  );

  const handleResetChat = () => {
    setMessages([
      {
        id: `msg-${Date.now()}`,
        sender: 'ai',
        text: t.aiWelcome,
      },
    ]);
    setAddedIds(new Set());
  };

  const handleSendMessage = async (textToSend?: string) => {
    const query = (textToSend !== undefined ? textToSend : input).trim();
    if (!query || loading) return;

    if (textToSend === undefined) {
      setInput('');
    }

    const recentHistory = messages.slice(-6).map((m) => ({ sender: m.sender, text: m.text }));
    const userMsg: Message = {
      id: `msg-${Date.now()}`,
      sender: 'user',
      text: query,
    };

    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 16000);

      let data: { reply?: string; suggestedProductIds?: string[]; autoAdd?: boolean } | null = null;
      try {
        const res = await fetch('/api/ai/assistant', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: query,
            history: recentHistory,
            lang,
            cart: zizoContext.cart,
            storeContext: {
              deliveryZones: zizoContext.deliveryZones,
              pickupLocations: zizoContext.pickupLocations,
              freeDeliveryThreshold: zizoContext.freeDeliveryThreshold,
              currency: zizoContext.currency,
              storeName: zizoContext.storeName,
              isStoreOpen: zizoContext.isStoreOpen,
            },
          }),
          signal: controller.signal,
        });
        if (res.ok) {
          data = await res.json();
        }
      } finally {
        clearTimeout(timer);
      }

      if (!data || !data.reply) {
        data = buildLocalZizoResponse(query, products, zizoContext);
      }

      const replyText = data.reply || t.aiWelcome;
      const suggestedIds: string[] = Array.isArray(data.suggestedProductIds) ? data.suggestedProductIds : [];
      const matchedProducts = suggestedIds
        .map((id) => products.find((p) => p.id === id))
        .filter((p): p is Product => Boolean(p));

      const aiMsg: Message = {
        id: `msg-${Date.now() + 1}`,
        sender: 'ai',
        text: replyText,
        products: matchedProducts,
      };

      setMessages((prev) => [...prev, aiMsg]);
      triggerTalkingBurst(3800);

      if (data.autoAdd && matchedProducts.length > 0) {
        for (const prod of matchedProducts) {
          onAddToCart(prod, 1);
        }
        setAddedIds((prev) => {
          const next = new Set(prev);
          for (const prod of matchedProducts) next.add(prod.id);
          return next;
        });
      }
    } catch {
      const localData = buildLocalZizoResponse(query, products, zizoContext);
      const matchedProducts = localData.suggestedProductIds
        .map((id) => products.find((p) => p.id === id))
        .filter((p): p is Product => Boolean(p));
      setMessages((prev) => [
        ...prev,
        {
          id: `msg-${Date.now() + 1}`,
          sender: 'ai',
          text: localData.reply,
          products: matchedProducts,
        },
      ]);
      triggerTalkingBurst(3800);
    } finally {
      setLoading(false);
    }
  };

  const handleAddProduct = (prod: Product) => {
    onAddToCart(prod, 1);
    setAddedIds((prev) => new Set(prev).add(prod.id));
  };

  const handleAddAllProducts = (matchedProducts: Product[]) => {
    for (const prod of matchedProducts) {
      onAddToCart(prod, 1);
      setAddedIds((prev) => new Set(prev).add(prod.id));
    }
  };

  const handleQuickPrompt = (promptText: string) => {
    setInput(promptText);
    void handleSendMessage(promptText);
  };

  // Smoothly tuck off-screen when checkout/cart/delivery/payment/side-nav overlay is open or any page input is active
  const shouldStepAside = (overlayOpen || inputFocused) && !isOpen;
  const activeTalking = isTalking || loading || Boolean(recentCartAlert);

  return (
    <>
      {/* Fixed Left-Side Companion with Smooth Automatic Scroll Glide & Talking Mascot Animation */}
      <motion.div
        data-zizo-widget="true"
        style={{ y: autoScrollTrackY }}
        className={`fixed bottom-[74px] sm:bottom-6 left-3 sm:left-6 ${
          isOpen ? 'z-[60]' : 'z-[45]'
        } ${shouldStepAside ? 'pointer-events-none' : ''}`}
      >
        <motion.div
          animate={
            shouldStepAside
              ? {
                  x: -115,
                  y: 16,
                  scale: 0.45,
                  opacity: 0,
                  rotate: -18,
                }
              : {
                  x: 0,
                  y: scrollWaveY,
                  scale: scrollDir !== 'idle' ? 1.05 : 1,
                  opacity: 1,
                  rotate: scrollTilt,
                }
          }
          transition={{ type: 'spring', stiffness: 220, damping: 20 }}
          className="flex items-center gap-2.5 flex-row"
        >
          {/* Floating Mascot Button */}
          <motion.button
            type="button"
            animate={{
              y: scrollDir === 'idle' ? [0, -6, 0] : scrollDir === 'down' ? 4 : -4,
            }}
            transition={
              scrollDir === 'idle'
                ? { duration: 2.7, repeat: Infinity, ease: 'easeInOut' }
                : { type: 'spring', stiffness: 300, damping: 18 }
            }
            whileHover={{ scale: 1.1, rotate: 5 }}
            whileTap={{ scale: 0.92 }}
            onClick={() => setIsOpen(!isOpen)}
            className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-gradient-to-tr from-emerald-600 via-teal-500 to-emerald-400 text-white shadow-[0_10px_28px_-4px_rgba(16,185,129,0.55)] flex items-center justify-center border sm:border-2 border-white/70 focus:outline-none cursor-pointer"
            aria-label={t.aiName}
          >
            {/* Outer Orbital Glow Ring */}
            <motion.span
              aria-hidden="true"
              animate={{
                rotate: 360,
                scale: activeTalking ? [1, 1.16, 1] : [1, 1.08, 1],
              }}
              transition={{
                rotate: { duration: scrollDir !== 'idle' ? 2 : 7, repeat: Infinity, ease: 'linear' },
                scale: { duration: activeTalking ? 0.75 : 2.5, repeat: Infinity, ease: 'easeInOut' },
              }}
              className="absolute -inset-1.5 rounded-full border border-dashed border-emerald-300/75 pointer-events-none"
            />

            {/* Tiny orbiting sparkle dot */}
            <motion.span
              aria-hidden="true"
              animate={{ rotate: 360 }}
              transition={{ duration: 4.5, repeat: Infinity, ease: 'linear' }}
              className="absolute inset-0 pointer-events-none"
            >
              <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-lime-300 shadow-[0_0_8px_#bef264]" />
            </motion.span>

            {/* Expressive Talking & Blinking Face */}
            <ZizoFace isTalking={activeTalking} isThinking={loading} scrollDir={scrollDir} size="md" />

            {/* Live Talking Voice-Wave Indicator beside Mascot */}
            <AnimatePresence>
              {activeTalking && (
                <motion.span
                  initial={{ opacity: 0, scale: 0.7 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.7 }}
                  aria-hidden="true"
                  className="absolute -top-1.5 -right-1.5 flex items-end gap-0.5 bg-slate-950/90 border border-emerald-400/80 px-1.5 py-1 rounded-full shadow-md pointer-events-none"
                >
                  {[0, 0.14, 0.28].map((delay, idx) => (
                    <motion.span
                      key={idx}
                      animate={{ height: ['4px', '10px', '4px'] }}
                      transition={{ duration: 0.52, repeat: Infinity, delay, ease: 'easeInOut' }}
                      className="w-0.5 rounded-full bg-emerald-400"
                    />
                  ))}
                </motion.span>
              )}
            </AnimatePresence>
          </motion.button>

          {/* Desktop Speech Prompt Bubble (Visible when idle or talking, never jumps around) */}
          <AnimatePresence>
            {!isOpen && !shouldStepAside && (
              <motion.button
                type="button"
                initial={{ opacity: 0, x: -12, scale: 0.9 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: -12, scale: 0.9 }}
                transition={{ duration: 0.2 }}
                onClick={() => setIsOpen(true)}
                className="hidden sm:flex items-center gap-2 bg-slate-900/95 dark:bg-slate-950/95 text-white px-4 py-2.5 rounded-2xl shadow-2xl border border-emerald-500/40 backdrop-blur-md cursor-pointer hover:border-emerald-400 transition-colors"
              >
                <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="text-xs font-bold whitespace-nowrap">{t.aiBubble}</span>
              </motion.button>
            )}
          </AnimatePresence>

          {/* Recent Cart Activity Speech Bubble */}
          <AnimatePresence>
            {recentCartAlert && !isOpen && !shouldStepAside && (
              <motion.div
                initial={{ opacity: 0, y: 10, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.9 }}
                className="absolute bottom-14 sm:bottom-16 left-0 bg-emerald-600 text-white text-[11px] sm:text-xs px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-2xl shadow-xl border border-emerald-400 whitespace-nowrap font-bold pointer-events-none"
              >
                {recentCartAlert}
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </motion.div>

      {/* AI Chat Drawer / Modal */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            data-zizo-widget="true"
            initial={{ opacity: 0, y: 30, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 30, scale: 0.95 }}
            className="fixed bottom-[74px] left-3 right-3 sm:bottom-24 sm:left-6 sm:right-auto sm:w-[420px] max-h-[640px] h-[76vh] sm:h-[82vh] bg-slate-900/98 dark:bg-slate-950/98 text-slate-100 rounded-3xl shadow-2xl border border-emerald-500/40 backdrop-blur-xl z-[60] flex flex-col overflow-hidden"
          >
            {/* Header with Live Talking Avatar */}
            <div className="p-4 bg-gradient-to-r from-emerald-900/85 to-slate-900 border-b border-emerald-500/20 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="relative flex items-center justify-center">
                  <ZizoFace isTalking={activeTalking} isThinking={loading} scrollDir={scrollDir} size="sm" />
                  {activeTalking && (
                    <span className="absolute -bottom-1 -right-1 flex items-end gap-0.5 bg-slate-950 border border-emerald-400/70 px-1 py-0.5 rounded-full">
                      {[0, 0.15, 0.3].map((d, i) => (
                        <motion.span
                          key={i}
                          animate={{ height: ['3px', '8px', '3px'] }}
                          transition={{ duration: 0.5, repeat: Infinity, delay: d }}
                          className="w-0.5 bg-emerald-400 rounded-full"
                        />
                      ))}
                    </span>
                  )}
                </div>
                <div>
                  <h3 className="font-bold text-sm text-white">{t.aiName}</h3>
                  <p className="text-[11px] text-emerald-300/85">{t.aiSubtitle}</p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {messages.length > 1 && (
                  <button
                    type="button"
                    onClick={handleResetChat}
                    title={t.aiReset}
                    aria-label={t.aiReset}
                    className="p-2 rounded-xl bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-700 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Close"
                  className="p-2 rounded-xl bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-700 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Quick Suggestions Chips */}
            <div className="px-4 py-2.5 bg-slate-950/70 border-b border-slate-800 flex gap-2 overflow-x-auto no-scrollbar text-xs">
              {quickChips.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => handleQuickPrompt(chip.prompt)}
                  className="whitespace-nowrap px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20 transition-colors cursor-pointer"
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {/* Messages Area */}
            <div className="flex-1 p-4 overflow-y-auto space-y-4 text-sm">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] p-3.5 rounded-2xl leading-relaxed whitespace-pre-wrap ${
                      msg.sender === 'user'
                        ? 'bg-emerald-600 text-white rounded-br-none shadow-md'
                        : 'bg-slate-800/95 text-slate-200 border border-slate-700/70 rounded-bl-none shadow-xl'
                    }`}
                  >
                    {msg.text}
                  </div>

                  {/* Product recommendations inside chat with bundle add-all feature */}
                  {msg.products && msg.products.length > 0 && (
                    <div className="mt-3 w-full space-y-2.5">
                      <div className="flex items-center justify-between px-1 gap-2">
                        <p className="text-xs text-emerald-400 font-bold">{t.aiIngredientsLabel}</p>
                        <button
                          type="button"
                          onClick={() => handleAddAllProducts(msg.products!)}
                          className="text-[11px] font-bold text-emerald-300 hover:underline bg-emerald-500/20 px-2.5 py-1 rounded-lg border border-emerald-500/40 cursor-pointer shrink-0"
                        >
                          🛒 {t.aiAddAll}
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-2">
                        {msg.products.map((prod) => {
                          const isAdded = addedIds.has(prod.id);
                          const displayName = pickText(lang, prod.name, prod.nameEn);
                          const displayUnit = pickText(lang, prod.unit, prod.unitEn);
                          return (
                            <div
                              key={prod.id}
                              className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-800/90 border border-slate-700/80 hover:border-emerald-500/40 transition-all"
                            >
                              <button
                                type="button"
                                onClick={() => onQuickViewProduct?.(prod)}
                                className="flex items-center gap-3 overflow-hidden text-start cursor-pointer"
                              >
                                <div className="w-12 h-12 rounded-lg overflow-hidden bg-slate-900 shrink-0">
                                  <ProductVisual
                                    src={prod.image}
                                    alt={displayName}
                                    className="w-full h-full"
                                  />
                                </div>
                                <div className="overflow-hidden">
                                  <h4 className="font-bold text-xs truncate text-white hover:underline">
                                    {displayName}
                                  </h4>
                                  <p className="text-[11px] text-emerald-400 font-semibold mt-0.5 font-mono-num">
                                    {prod.price} {currency}{' '}
                                    <span className="text-slate-400 text-[10px]">({displayUnit})</span>
                                  </p>
                                </div>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleAddProduct(prod)}
                                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer ${
                                  isAdded
                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                    : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-md'
                                }`}
                              >
                                {isAdded ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" /> {t.aiAdded}
                                  </>
                                ) : (
                                  <>
                                    <ShoppingBag className="w-3.5 h-3.5" /> {t.aiAdd}
                                  </>
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {loading && (
                <div className="flex items-center gap-2 text-emerald-400 text-xs p-3 bg-slate-800/60 rounded-2xl w-fit">
                  <Sparkles className="w-4 h-4 animate-spin" />
                  <span>{t.aiThinking}</span>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Input Bar */}
            <div className="p-3 bg-slate-950 border-t border-slate-800 flex items-center gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void handleSendMessage()}
                placeholder={t.aiPlaceholder}
                className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-4 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition-colors"
              />

              <button
                type="button"
                onClick={() => void handleSendMessage()}
                disabled={loading || !input.trim()}
                aria-label="Send"
                className="p-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 transition-all font-bold shadow-md cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
