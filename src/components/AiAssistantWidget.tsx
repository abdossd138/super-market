import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Send, Sparkles, ShoppingBag, Check } from 'lucide-react';
import type { AppLang, Product, StoreSettings } from '../types/store';
import { getStoreCopy } from '../utils/i18n';
import { buildLocalZizoResponse } from '../utils/zizoEngine';
import { ProductVisual } from './ProductVisual';

interface AiAssistantWidgetProps {
  products: Product[];
  currency: string;
  settings?: StoreSettings;
  lang?: AppLang;
  onAddToCart: (product: Product, quantity?: number) => void;
  cartItemCount?: number;
}

interface Message {
  id: string;
  sender: 'ai' | 'user';
  text: string;
  products?: Product[];
}

export function AiAssistantWidget({
  products,
  currency,
  settings,
  lang = 'ar',
  onAddToCart,
  cartItemCount = 0,
}: AiAssistantWidgetProps) {
  const t = getStoreCopy(lang, settings);
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set());
  const [floatOffset, setFloatOffset] = useState(0);
  const [recentCartAlert, setRecentCartAlert] = useState<string | null>(null);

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

  // Scroll floating effect
  useEffect(() => {
    const handleScroll = () => {
      const scrollY = window.scrollY;
      setFloatOffset(Math.sin(scrollY * 0.01) * 10);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Cart addition reaction
  useEffect(() => {
    const prev = prevCartCountRef.current;
    prevCartCountRef.current = cartItemCount;
    if (cartItemCount > prev) {
      setRecentCartAlert('🛒 تمت إضافة منتج جديد للعربة بنجاح!');
      const timer = setTimeout(() => setRecentCartAlert(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [cartItemCount]);

  useEffect(() => {
    if (!isOpen) return;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, messages]);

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
      const timer = setTimeout(() => controller.abort(), 18000);

      let data: { reply?: string; suggestedProductIds?: string[]; autoAdd?: boolean } | null = null;
      try {
        const res = await fetch('/api/ai/assistant', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: query, history: recentHistory }),
          signal: controller.signal,
        });
        if (res.ok) {
          data = await res.json();
        }
      } finally {
        clearTimeout(timer);
      }

      // Seamless client-side smart fallback when running on static hosting or if backend is unreachable
      if (!data || !data.reply) {
        data = buildLocalZizoResponse(query, products);
      }

      const replyText = data.reply || 'أمرك يا غالي! تفضل المنتجات المطلوبة.';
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
      const localData = buildLocalZizoResponse(query, products);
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

  return (
    <>
      {/* Floating Animated Zizo Mascot with Smiling Face Logo (No Audio) */}
      <motion.div
        animate={{ y: floatOffset }}
        transition={{ type: 'spring', stiffness: 250, damping: 18 }}
        className="fixed bottom-[74px] left-3 sm:bottom-6 sm:left-6 z-50 flex items-center gap-2.5"
      >
        <AnimatePresence>
          {!isOpen && (
            <motion.div
              initial={{ opacity: 0, x: 20, scale: 0.8 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 20, scale: 0.8 }}
              className="hidden sm:flex items-center gap-2 bg-slate-900/95 dark:bg-slate-950/95 text-white px-4 py-2.5 rounded-full shadow-2xl border border-emerald-500/40 backdrop-blur-md cursor-pointer hover:border-emerald-400 transition-all group"
              onClick={() => setIsOpen(true)}
            >
              <Sparkles className="w-4 h-4 text-emerald-400 animate-spin" />
              <span className="text-xs font-bold">{t.aiBubble}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Recent Cart Activity Speech Bubble */}
        <AnimatePresence>
          {recentCartAlert && !isOpen && (
            <motion.div
              initial={{ opacity: 0, y: 10, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.9 }}
              className="absolute bottom-12 sm:bottom-16 left-0 bg-emerald-600 text-white text-[11px] sm:text-xs px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-2xl shadow-xl border border-emerald-400 whitespace-nowrap font-bold pointer-events-none"
            >
              {recentCartAlert}
            </motion.div>
          )}
        </AnimatePresence>

        <motion.button
          whileHover={{ scale: 1.12, rotate: 6 }}
          whileTap={{ scale: 0.92 }}
          onClick={() => setIsOpen(!isOpen)}
          className="relative w-10 h-10 sm:w-14 sm:h-14 rounded-full bg-gradient-to-tr from-emerald-600 via-teal-500 to-emerald-400 text-white shadow-xl flex items-center justify-center border sm:border-2 border-white/50 focus:outline-none group cursor-pointer"
          aria-label="مساعد زيزو الذكي"
        >
          <div className="absolute inset-0 rounded-full bg-emerald-400 opacity-25 animate-ping hidden sm:block" />

          {/* Zizo Smiling Face Logo */}
          <div className="relative z-10 flex flex-col items-center justify-center w-6 h-6 sm:w-8 sm:h-8 bg-slate-950 rounded-full border border-emerald-400/80 shadow-inner">
            <div className="flex gap-1 sm:gap-1.5 mb-0.5">
              <div className="w-1 h-1 sm:w-1.5 sm:h-1.5 bg-emerald-400 rounded-full" />
              <div className="w-1 h-1 sm:w-1.5 sm:h-1.5 bg-emerald-400 rounded-full" />
            </div>
            <div className="w-2 h-0.5 sm:w-2.5 sm:h-1 bg-emerald-400 rounded-full" />
          </div>

          <span className="absolute bottom-0 right-0 w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 bg-emerald-300 border border-slate-900 rounded-full animate-pulse" />
        </motion.button>
      </motion.div>

      {/* AI Chat Drawer / Modal */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 30, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 30, scale: 0.95 }}
            className="fixed bottom-[74px] left-3 right-3 sm:bottom-24 sm:left-6 sm:right-auto sm:w-[420px] max-h-[640px] h-[78vh] sm:h-[82vh] bg-slate-900/98 dark:bg-slate-950/98 text-slate-100 rounded-3xl shadow-2xl border border-emerald-500/40 backdrop-blur-xl z-50 flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="p-4 bg-gradient-to-r from-emerald-900/85 to-slate-900 border-b border-emerald-500/20 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="relative w-11 h-11 rounded-2xl bg-slate-950 border border-emerald-400/50 flex flex-col items-center justify-center">
                  <div className="flex gap-1.5 mb-0.5">
                    <div className="w-1.5 h-1.5 bg-emerald-400 rounded-full" />
                    <div className="w-1.5 h-1.5 bg-emerald-400 rounded-full" />
                  </div>
                  <div className="w-3 h-1 bg-emerald-400 rounded-full" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-white flex items-center gap-1.5">
                    {t.aiName} <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  </h3>
                  <p className="text-[11px] text-emerald-300/85">{t.aiSubtitle}</p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setIsOpen(false)}
                  className="p-2 rounded-xl bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-700 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Quick Suggestions Chips */}
            <div className="px-4 py-2.5 bg-slate-950/70 border-b border-slate-800 flex gap-2 overflow-x-auto no-scrollbar text-xs">
              <button
                onClick={() => handleQuickPrompt('عايز أعمل مكرونة بشاميل جامدة أو على قد الإيد')}
                className="whitespace-nowrap px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20 transition-colors cursor-pointer"
              >
                💰 بشاميل موفر vs جامد
              </button>
              <button
                onClick={() => handleQuickPrompt('عاوز أعمل محشي مشكل')}
                className="whitespace-nowrap px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20 transition-colors cursor-pointer"
              >
                🫓 محشي مشكل
              </button>
              <button
                onClick={() => handleQuickPrompt('مقاضي الفطار السريع')}
                className="whitespace-nowrap px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20 transition-colors cursor-pointer"
              >
                🧀 فطار سريع
              </button>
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
                      <div className="flex items-center justify-between px-1">
                        <p className="text-xs text-emerald-400 font-bold">المقادير المتوفرة:</p>
                        <button
                          onClick={() => handleAddAllProducts(msg.products!)}
                          className="text-[11px] font-bold text-emerald-300 hover:underline bg-emerald-500/20 px-2.5 py-1 rounded-lg border border-emerald-500/40 cursor-pointer"
                        >
                          🛒 إضافة كل المقادير للعربة
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-2">
                        {msg.products.map((prod) => {
                          const isAdded = addedIds.has(prod.id);
                          return (
                            <div
                              key={prod.id}
                              className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-800/90 border border-slate-700/80 hover:border-emerald-500/40 transition-all"
                            >
                              <div className="flex items-center gap-3 overflow-hidden">
                                <div className="w-12 h-12 rounded-lg overflow-hidden bg-slate-900 shrink-0">
                                  <ProductVisual
                                    src={prod.image}
                                    alt={prod.name}
                                    className="w-full h-full"
                                  />
                                </div>
                                <div className="overflow-hidden">
                                  <h4 className="font-bold text-xs truncate text-white">{prod.name}</h4>
                                  <p className="text-[11px] text-emerald-400 font-semibold mt-0.5">
                                    {prod.price} {currency} <span className="text-slate-400 text-[10px]">({prod.unit})</span>
                                  </p>
                                </div>
                              </div>

                              <button
                                onClick={() => handleAddProduct(prod)}
                                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer ${
                                  isAdded
                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                    : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-md'
                                }`}
                              >
                                {isAdded ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" /> تمت الإضافة
                                  </>
                                ) : (
                                  <>
                                    <ShoppingBag className="w-3.5 h-3.5" /> إضافة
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
                <div className="flex items-center gap-2 text-emerald-400 text-xs p-3 bg-slate-800/60 rounded-2xl w-fit animate-pulse">
                  <Sparkles className="w-4 h-4 animate-spin" />
                  <span>زيزو بيفكر بسرعة...</span>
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
