import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { DEFAULT_DATABASE } from './defaultData.ts';
import {
  buildLocalZizoResponse,
  findMatchingProducts,
  isCasualChatQuery,
  isSavoryCookingQuery,
  isStoreLogisticsQuery,
  matchRecipeTemplate,
  normalizeArabic,
  selectCatalogContextForAI,
  type ZizoCartSummaryItem,
  type ZizoContextOptions,
} from '../src/utils/zizoEngine.ts';
import {
  createAdminSession,
  getAdminAuthStatus,
  hashPasscode,
  isValidHeroMedia,
  isValidHexColor,
  isValidImageSrc,
  loadDb,
  revokeAdminSession,
  sanitizeText,
  saveDb,
  verifyAdminPasscode,
  verifyAdminSession,
} from './db.ts';
import type {
  AppLang,
  FulfillmentType,
  GlowIntensity,
  LayoutMode,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  PickupLocation,
  Product,
  RadiusStyle,
  ThemePreset,
} from '../src/types/store.ts';

const VALID_LAYOUTS: LayoutMode[] = ['grid', 'bento', 'express'];
const VALID_RADII: RadiusStyle[] = ['sharp', 'modern', 'soft'];
const VALID_GLOWS: GlowIntensity[] = ['none', 'subtle', 'neon'];
const VALID_LANGS: AppLang[] = ['ar', 'en'];
const VALID_STATUSES: OrderStatus[] = ['pending', 'preparing', 'on_the_way', 'delivered', 'cancelled'];
const VALID_PAYMENTS: PaymentMethod[] = ['cash', 'instapay', 'wallet'];
const VALID_FULFILLMENTS: FulfillmentType[] = ['delivery', 'pickup'];

const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt < now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 15) return false;
  entry.count += 1;
  return true;
}

function clearRateLimit(ip: string) {
  loginAttempts.delete(ip);
}

function extractBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return undefined;
  return header.slice(7).trim();
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  if (!verifyAdminSession(token)) {
    res.status(401).json({ error: 'غير مصرح. يرجى تسجيل الدخول كمسؤول.' });
    return;
  }
  next();
}

function getActiveTheme(themes: ThemePreset[], activeId: string): ThemePreset {
  return themes.find((t) => t.id === activeId) || themes[0];
}

export const app = express();
app.set('trust proxy', true);
const jsonParser = express.json({ limit: '6mb' });
app.use((req, res, next) => {
  if (req.path === '/api/admin/upload') {
    next();
    return;
  }
  jsonParser(req, res, next);
});

const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);

// Vercel serverless request path normalizer (only runs in serverless functions, never in Vite/Express server.ts)
app.use((req, _res, next) => {
  if (!IS_SERVERLESS) {
    next();
    return;
  }
  try {
    const rawUrl = req.url || '/';
    const parsedUrl = new URL(rawUrl, 'http://localhost');
    const qPath = parsedUrl.searchParams.get('__path');

    if (qPath && qPath.startsWith('/api')) {
      parsedUrl.searchParams.delete('__path');
      const qs = parsedUrl.searchParams.toString();
      req.url = qs ? `${qPath}?${qs}` : qPath;
      if (req.query && '__path' in req.query) {
        delete req.query.__path;
      }
    } else {
      const forwardedUri = req.headers['x-forwarded-uri'] as string | undefined;
      const candidate = forwardedUri || req.originalUrl;

      if (
        candidate &&
        candidate.startsWith('/api/') &&
        (!req.url ||
          req.url === '/' ||
          req.url === '/api' ||
          req.url === '/api/index.js' ||
          req.url === '/index.js' ||
          req.url === '/index')
      ) {
        req.url = candidate;
      } else if (req.url && !req.url.startsWith('/api') && req.url !== '/' && !req.url.startsWith('/uploads')) {
        req.url = '/api' + (req.url.startsWith('/') ? req.url : '/' + req.url);
      }
    }
  } catch {
    // Keep original req.url if URL parsing fails
  }
  next();
});
const UPLOADS_DIR = IS_SERVERLESS ? path.resolve('/tmp', 'data/uploads') : path.resolve(process.cwd(), 'data/uploads');
try {
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
} catch {
  // Graceful fallback for read-only environments
}
app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '7d' }));

// --- Public Storefront APIs ---

app.get('/api/store', (_req, res) => {
  const db = loadDb();
  const activeTheme = getActiveTheme(db.themes, db.settings.activeThemeId);
  res.json({
    settings: db.settings,
    activeTheme,
    themes: db.themes,
    categories: [...db.categories].sort((a, b) => a.sortOrder - b.sortOrder),
    products: db.products,
    deliveryZones: db.deliveryZones,
    pickupLocations: db.pickupLocations,
    promoCodes: db.promoCodes.filter((p) => p.active && p.publicVisible !== false),
  });
});

app.post('/api/promo/validate', (req, res) => {
  const code = sanitizeText(req.body?.code, 40).toUpperCase();
  const subtotal = Number(req.body?.subtotal || 0);
  if (!code) {
    res.status(400).json({ error: 'يرجى إدخال كود الخصم.' });
    return;
  }
  const db = loadDb();
  const promo = db.promoCodes.find((p) => p.code.toUpperCase() === code && p.active);
  if (!promo) {
    res.status(404).json({ error: 'كود الخصم غير صالح أو منتهي الصلاحية.' });
    return;
  }
  if (subtotal < promo.minOrder) {
    res.status(400).json({
      error: `الحد الأدنى لاستخدام هذا الكود هو ${promo.minOrder} ${db.settings.currency}.`,
    });
    return;
  }
  const discount =
    promo.type === 'percent'
      ? Math.round((subtotal * promo.value) / 100)
      : Math.min(promo.value, subtotal);

  res.json({
    valid: true,
    code: promo.code,
    type: promo.type,
    value: promo.value,
    discount,
  });
});

app.post('/api/orders', (req, res) => {
  const db = loadDb();
  if (!db.settings.isStoreOpen) {
    res.status(400).json({ error: 'المتجر مغلق حالياً ولا يستقبل طلبات جديدة.' });
    return;
  }

  const customerName = sanitizeText(req.body?.customerName, 80);
  const customerPhone = sanitizeText(req.body?.customerPhone, 30);
  const fulfillmentRaw = sanitizeText(req.body?.fulfillmentType, 20) as FulfillmentType;
  const fulfillmentType: FulfillmentType = VALID_FULFILLMENTS.includes(fulfillmentRaw)
    ? fulfillmentRaw
    : 'delivery';
  const pickupLocationId = sanitizeText(req.body?.pickupLocationId, 60);
  const zoneId = sanitizeText(req.body?.zoneId, 60);
  const rawAddress = sanitizeText(req.body?.address, 250);
  const notes = sanitizeText(req.body?.notes, 300);
  const paymentMethodRaw = sanitizeText(req.body?.paymentMethod, 20) as PaymentMethod;
  const promoInput = sanitizeText(req.body?.promoCode, 40).toUpperCase();
  const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];

  if (!customerName || !customerPhone) {
    res.status(400).json({ error: 'يرجى إدخال الاسم ورقم الهاتف.' });
    return;
  }
  if (rawItems.length === 0) {
    res.status(400).json({ error: 'سلة التسوق فارغة.' });
    return;
  }

  let selectedZoneId = '';
  let selectedZoneName = '';
  let finalAddress = rawAddress;
  let selectedPickupId: string | undefined;
  let selectedPickupName: string | undefined;
  let baseZoneFee = 0;

  if (fulfillmentType === 'pickup') {
    const pickupLoc =
      db.pickupLocations.find((p) => p.id === pickupLocationId) || db.pickupLocations[0];
    if (!pickupLoc) {
      res.status(400).json({ error: 'لا توجد أماكن استلام متاحة حالياً.' });
      return;
    }
    selectedPickupId = pickupLoc.id;
    selectedPickupName = pickupLoc.name;
    selectedZoneId = pickupLoc.id;
    selectedZoneName = pickupLoc.name;
    finalAddress = rawAddress || pickupLoc.address;
    baseZoneFee = 0;
  } else {
    if (!rawAddress) {
      res.status(400).json({ error: 'يرجى إدخال العنوان بالتفصيل.' });
      return;
    }
    const zone = db.deliveryZones.find((z) => z.id === zoneId) || db.deliveryZones[0];
    if (!zone) {
      res.status(400).json({ error: 'منطقة التوصيل غير صالحة.' });
      return;
    }
    selectedZoneId = zone.id;
    selectedZoneName = zone.name;
    baseZoneFee = zone.fee;
  }

  const paymentMethod: PaymentMethod = VALID_PAYMENTS.includes(paymentMethodRaw)
    ? paymentMethodRaw
    : 'cash';

  const orderItems: OrderItem[] = [];
  let subtotal = 0;

  for (const entry of rawItems) {
    const productId = sanitizeText(entry?.productId, 80);
    const qty = Math.floor(Number(entry?.quantity));
    if (!productId || !Number.isFinite(qty) || qty < 1 || qty > 99) {
      res.status(400).json({ error: 'بيانات المنتجات في السلة غير صالحة.' });
      return;
    }
    const product = db.products.find((p) => p.id === productId);
    if (!product || !product.inStock) {
      res.status(400).json({ error: `المنتج "${product?.name || productId}" غير متوفر حالياً.` });
      return;
    }
    orderItems.push({
      productId: product.id,
      name: product.name,
      unit: product.unit,
      price: product.price,
      quantity: qty,
    });
    subtotal += product.price * qty;
  }

  const freeThreshold = db.settings.freeDeliveryThreshold;
  const deliveryFee =
    fulfillmentType === 'pickup'
      ? 0
      : freeThreshold > 0 && subtotal >= freeThreshold
        ? 0
        : baseZoneFee;

  let discount = 0;
  let appliedPromo: string | undefined;
  if (promoInput) {
    const promo = db.promoCodes.find((p) => p.code.toUpperCase() === promoInput && p.active);
    if (promo && subtotal >= promo.minOrder) {
      discount =
        promo.type === 'percent'
          ? Math.round((subtotal * promo.value) / 100)
          : Math.min(promo.value, subtotal);
      appliedPromo = promo.code;
    }
  }

  const total = Math.max(0, subtotal - discount + deliveryFee);
  const nextCounter = db.orderCounter + 1;
  const newOrder: Order = {
    id: `ord-${crypto.randomUUID().slice(0, 8)}`,
    orderNumber: `ORD-${nextCounter}`,
    customerName,
    customerPhone,
    fulfillmentType,
    ...(selectedPickupId ? { pickupLocationId: selectedPickupId, pickupLocationName: selectedPickupName } : {}),
    zoneId: selectedZoneId,
    zoneName: selectedZoneName,
    address: finalAddress,
    notes,
    paymentMethod,
    items: orderItems,
    subtotal,
    deliveryFee,
    discount,
    promoCode: appliedPromo,
    total,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };

  saveDb({
    ...db,
    orderCounter: nextCounter,
    orders: [newOrder, ...db.orders],
  });

  res.status(201).json({ order: newOrder });
});

// --- Admin Auth APIs ---

app.get('/api/admin/status', (req, res) => {
  const authStatus = getAdminAuthStatus();
  const token = extractBearerToken(req);
  res.json({
    needsSetup: authStatus.needsSetup,
    envConfigured: authStatus.envConfigured,
    authenticated: verifyAdminSession(token),
  });
});

app.post('/api/admin/setup', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkRateLimit(ip)) {
    res.status(429).json({ error: 'محاولات كثيرة. يرجى الانتظار قليلاً.' });
    return;
  }
  const authStatus = getAdminAuthStatus();
  if (!authStatus.needsSetup) {
    res.status(409).json({ error: 'تم إعداد كلمة مرور الإدارة بالفعل.' });
    return;
  }
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (passcode.length < 4 || passcode.length > 64) {
    res.status(400).json({ error: 'يجب أن تتكون كلمة المرور من 4 أحرف أو أرقام على الأقل.' });
    return;
  }
  const db = loadDb();
  const credential = hashPasscode(passcode);
  saveDb({ ...db, adminCredential: credential });
  clearRateLimit(ip);
  const token = createAdminSession();
  res.json({ token });
});

app.post('/api/admin/login', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkRateLimit(ip)) {
    res.status(429).json({ error: 'محاولات دخول كثيرة خاطئة. حاول بعد 5 دقائق.' });
    return;
  }
  const authStatus = getAdminAuthStatus();
  if (authStatus.needsSetup) {
    res.status(400).json({ error: 'يرجى إعداد كلمة المرور أولاً.' });
    return;
  }
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (!passcode || !verifyAdminPasscode(passcode)) {
    res.status(401).json({ error: 'كلمة المرور غير صحيحة.' });
    return;
  }
  clearRateLimit(ip);
  const token = createAdminSession();
  res.json({ token });
});

app.post('/api/admin/logout', (req, res) => {
  revokeAdminSession(extractBearerToken(req));
  res.json({ ok: true });
});

// --- Protected Admin APIs ---

app.get('/api/admin/dashboard', requireAdmin, (req, res) => {
  const db = loadDb();
  const authStatus = getAdminAuthStatus();
  const compact = req.query.compact === '1';
  res.json({
    settings: db.settings,
    themes: db.themes,
    categories: [...db.categories].sort((a, b) => a.sortOrder - b.sortOrder),
    ...(compact ? {} : { products: db.products }),
    deliveryZones: db.deliveryZones,
    pickupLocations: db.pickupLocations,
    promoCodes: db.promoCodes,
    orders: db.orders,
    envPasscodeActive: authStatus.envConfigured,
  });
});

const UPLOAD_MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/x-m4v': 'm4v',
};

app.post(
  '/api/admin/upload',
  requireAdmin,
  express.json({ limit: '50mb' }),
  (req, res) => {
    try {
      const mimeTypeRaw = typeof req.body?.mimeType === 'string' ? req.body.mimeType.toLowerCase().trim() : '';
      const base64Raw = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64.trim() : '';
      const ext = UPLOAD_MIME_EXT[mimeTypeRaw];
      if (!ext || !base64Raw) {
        res.status(400).json({ error: 'صيغة الملف غير مدعومة. الصيغ المدعومة: صور أو فيديو MP4 / WebM / MOV.' });
        return;
      }
      const cleanB64 = base64Raw.includes(',') ? base64Raw.split(',')[1] : base64Raw;
      const buf = Buffer.from(cleanB64, 'base64');
      if (buf.length === 0 || buf.length > 35 * 1024 * 1024) {
        res.status(400).json({ error: 'حجم الملف يجب أن يكون أقل من 35 ميجابايت.' });
        return;
      }
      if (!fs.existsSync(UPLOADS_DIR)) {
        fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      }
      const fileName = `media-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
      fs.writeFileSync(path.resolve(UPLOADS_DIR, fileName), buf);
      res.status(201).json({ url: `/uploads/${fileName}` });
    } catch {
      res.status(500).json({ error: 'تعذر حفظ الملف المرفوع.' });
    }
  }
);

app.put('/api/admin/settings', requireAdmin, (req, res) => {
  const db = loadDb();
  const body = req.body || {};

  const nextHeroImage =
    typeof body.heroImage === 'string' && isValidHeroMedia(body.heroImage)
      ? body.heroImage.trim()
      : db.settings.heroImage;

  const nextLogo =
    typeof body.storeLogo === 'string' && isValidImageSrc(body.storeLogo)
      ? body.storeLogo.trim()
      : db.settings.storeLogo;

  const whatsappDigits = sanitizeText(body.whatsappNumber, 25).replace(/[^\d]/g, '');
  const activeThemeId = sanitizeText(body.activeThemeId, 60);
  const themeExists = db.themes.some((t) => t.id === activeThemeId);
  const defaultLang = VALID_LANGS.includes(body.defaultLang) ? body.defaultLang : db.settings.defaultLang;

  const sanitizeUiTextMap = (
    raw: unknown,
    fallback?: Record<string, string>
  ): Record<string, string> | undefined => {
    if (raw === undefined) return fallback;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Record<string, string> = {};
    let count = 0;
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (count >= 120) break;
      const cleanKey = sanitizeText(k, 50).replace(/[^a-zA-Z0-9_]/g, '');
      if (!cleanKey || typeof v !== 'string') continue;
      const cleanVal = sanitizeText(v, 300);
      if (cleanVal) {
        out[cleanKey] = cleanVal;
        count += 1;
      }
    }
    return out;
  };

  const nextSettings = {
    storeName: sanitizeText(body.storeName, 60) || db.settings.storeName,
    storeNameEn: sanitizeText(body.storeNameEn, 60) || db.settings.storeNameEn,
    storeLogo: nextLogo,
    defaultLang,
    announcementText: body.announcementText !== undefined ? sanitizeText(body.announcementText, 180) : db.settings.announcementText,
    announcementTextEn: body.announcementTextEn !== undefined ? sanitizeText(body.announcementTextEn, 180) : db.settings.announcementTextEn,
    showAnnouncement: typeof body.showAnnouncement === 'boolean' ? body.showAnnouncement : db.settings.showAnnouncement,
    heroKicker: body.heroKicker !== undefined ? sanitizeText(body.heroKicker, 120) : db.settings.heroKicker,
    heroKickerEn: body.heroKickerEn !== undefined ? sanitizeText(body.heroKickerEn, 120) : db.settings.heroKickerEn,
    heroHeadline: body.heroHeadline !== undefined ? sanitizeText(body.heroHeadline, 200) : db.settings.heroHeadline,
    heroHeadlineEn: body.heroHeadlineEn !== undefined ? sanitizeText(body.heroHeadlineEn, 200) : db.settings.heroHeadlineEn,
    heroSubheadline: body.heroSubheadline !== undefined ? sanitizeText(body.heroSubheadline, 360) : db.settings.heroSubheadline,
    heroSubheadlineEn: body.heroSubheadlineEn !== undefined ? sanitizeText(body.heroSubheadlineEn, 360) : db.settings.heroSubheadlineEn,
    heroCtaLabel: body.heroCtaLabel !== undefined ? sanitizeText(body.heroCtaLabel, 50) : db.settings.heroCtaLabel,
    heroCtaLabelEn: body.heroCtaLabelEn !== undefined ? sanitizeText(body.heroCtaLabelEn, 50) : db.settings.heroCtaLabelEn,
    heroImage: nextHeroImage,
    whatsappNumber: whatsappDigits || db.settings.whatsappNumber,
    currency: sanitizeText(body.currency, 12) || db.settings.currency,
    currencyEn: sanitizeText(body.currencyEn, 12) || db.settings.currencyEn,
    deliveryTimeEstimate: sanitizeText(body.deliveryTimeEstimate, 40) || db.settings.deliveryTimeEstimate,
    deliveryTimeEstimateEn: sanitizeText(body.deliveryTimeEstimateEn, 40) || db.settings.deliveryTimeEstimateEn,
    freeDeliveryThreshold: Math.max(0, Number(body.freeDeliveryThreshold ?? db.settings.freeDeliveryThreshold) || 0),
    isStoreOpen: typeof body.isStoreOpen === 'boolean' ? body.isStoreOpen : db.settings.isStoreOpen,
    instagramHandle: body.instagramHandle !== undefined ? sanitizeText(body.instagramHandle, 50) : db.settings.instagramHandle,
    tiktokHandle: body.tiktokHandle !== undefined ? sanitizeText(body.tiktokHandle, 50) : db.settings.tiktokHandle,
    footerNote: body.footerNote !== undefined ? sanitizeText(body.footerNote, 240) : db.settings.footerNote,
    footerNoteEn: body.footerNoteEn !== undefined ? sanitizeText(body.footerNoteEn, 240) : db.settings.footerNoteEn,
    activeThemeId: themeExists ? activeThemeId : db.settings.activeThemeId,
    catalogVersion: db.settings.catalogVersion,
    updatedAt: Date.now(),
    ...(db.settings.catalogCleared !== undefined ? { catalogCleared: db.settings.catalogCleared } : {}),
    ...(db.settings.deletedProductIds ? { deletedProductIds: db.settings.deletedProductIds } : {}),
    ...(db.settings.zonesConfigured !== undefined ? { zonesConfigured: db.settings.zonesConfigured } : {}),
    ...(db.settings.pickupConfigured !== undefined ? { pickupConfigured: db.settings.pickupConfigured } : {}),
    ...(db.settings.promosConfigured !== undefined ? { promosConfigured: db.settings.promosConfigured } : {}),
    uiTextAr: sanitizeUiTextMap(body.uiTextAr, db.settings.uiTextAr),
    uiTextEn: sanitizeUiTextMap(body.uiTextEn, db.settings.uiTextEn),
  };

  saveDb({ ...db, settings: nextSettings });
  res.json({ settings: loadDb().settings });
});

app.post('/api/admin/themes', requireAdmin, (req, res) => {
  const db = loadDb();
  const body = req.body || {};
  const name = sanitizeText(body.name, 50);
  const nameEn = sanitizeText(body.nameEn, 50) || name;
  const subtitle = sanitizeText(body.subtitle, 100) || 'تصميم مخصص';
  const layoutMode = VALID_LAYOUTS.includes(body.layoutMode) ? body.layoutMode : 'grid';
  const radiusStyle = VALID_RADII.includes(body.radiusStyle) ? body.radiusStyle : 'modern';
  const glowIntensity = VALID_GLOWS.includes(body.glowIntensity) ? body.glowIntensity : 'neon';
  const t = body.tokens || {};

  if (!name) {
    res.status(400).json({ error: 'يرجى كتابة اسم للتصميم.' });
    return;
  }

  const colorKeys = ['bg', 'surface', 'surfaceAlt', 'ink', 'muted', 'accent', 'accentSecondary', 'accentInk', 'border'] as const;
  for (const k of colorKeys) {
    if (!isValidHexColor(t[k])) {
      res.status(400).json({ error: `قيمة اللون ${k} غير صالحة.` });
      return;
    }
  }

  const newTheme: ThemePreset = {
    id: `custom-${crypto.randomUUID().slice(0, 8)}`,
    name,
    nameEn,
    subtitle,
    isBuiltIn: false,
    layoutMode,
    radiusStyle,
    glowIntensity,
    tokens: {
      bg: t.bg.trim(),
      surface: t.surface.trim(),
      surfaceAlt: t.surfaceAlt.trim(),
      ink: t.ink.trim(),
      muted: t.muted.trim(),
      accent: t.accent.trim(),
      accentSecondary: t.accentSecondary.trim(),
      accentInk: t.accentInk.trim(),
      border: t.border.trim(),
      isDark: Boolean(t.isDark),
    },
  };

  const activate = body.activate !== false;
  const nextDb = {
    ...db,
    themes: [...db.themes, newTheme],
    settings: {
      ...db.settings,
      ...(activate ? { activeThemeId: newTheme.id } : {}),
      updatedAt: Date.now(),
    },
  };
  saveDb(nextDb);
  res.status(201).json({ theme: newTheme, themes: nextDb.themes, settings: loadDb().settings });
});

app.put('/api/admin/themes/:id', requireAdmin, (req, res) => {
  const db = loadDb();
  const id = sanitizeText(req.params.id, 60);
  const idx = db.themes.findIndex((t) => t.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'التصميم غير موجود.' });
    return;
  }
  const existing = db.themes[idx];
  const body = req.body || {};
  const layoutMode = VALID_LAYOUTS.includes(body.layoutMode) ? body.layoutMode : existing.layoutMode;
  const radiusStyle = VALID_RADII.includes(body.radiusStyle) ? body.radiusStyle : existing.radiusStyle;
  const glowIntensity = VALID_GLOWS.includes(body.glowIntensity) ? body.glowIntensity : existing.glowIntensity;
  const t = body.tokens || {};

  const mergedTokens = {
    bg: isValidHexColor(t.bg) ? t.bg.trim() : existing.tokens.bg,
    surface: isValidHexColor(t.surface) ? t.surface.trim() : existing.tokens.surface,
    surfaceAlt: isValidHexColor(t.surfaceAlt) ? t.surfaceAlt.trim() : existing.tokens.surfaceAlt,
    ink: isValidHexColor(t.ink) ? t.ink.trim() : existing.tokens.ink,
    muted: isValidHexColor(t.muted) ? t.muted.trim() : existing.tokens.muted,
    accent: isValidHexColor(t.accent) ? t.accent.trim() : existing.tokens.accent,
    accentSecondary: isValidHexColor(t.accentSecondary)
      ? t.accentSecondary.trim()
      : existing.tokens.accentSecondary,
    accentInk: isValidHexColor(t.accentInk) ? t.accentInk.trim() : existing.tokens.accentInk,
    border: isValidHexColor(t.border) ? t.border.trim() : existing.tokens.border,
    isDark: typeof t.isDark === 'boolean' ? t.isDark : existing.tokens.isDark,
  };

  const updated: ThemePreset = {
    ...existing,
    name: existing.isBuiltIn ? existing.name : sanitizeText(body.name, 50) || existing.name,
    nameEn: existing.isBuiltIn ? existing.nameEn : sanitizeText(body.nameEn, 50) || existing.nameEn,
    subtitle: existing.isBuiltIn ? existing.subtitle : sanitizeText(body.subtitle, 100) || existing.subtitle,
    layoutMode,
    radiusStyle,
    glowIntensity,
    tokens: mergedTokens,
  };

  const nextThemes = [...db.themes];
  nextThemes[idx] = updated;
  const nextSettings = {
    ...db.settings,
    ...(body.activate ? { activeThemeId: updated.id } : {}),
    updatedAt: Date.now(),
  };

  saveDb({ ...db, themes: nextThemes, settings: nextSettings });
  res.json({ theme: updated, themes: nextThemes, settings: loadDb().settings });
});

app.delete('/api/admin/themes/:id', requireAdmin, (req, res) => {
  const db = loadDb();
  const id = sanitizeText(req.params.id, 60);
  const target = db.themes.find((t) => t.id === id);
  if (!target) {
    res.status(404).json({ error: 'التصميم غير موجود.' });
    return;
  }
  if (target.isBuiltIn) {
    res.status(400).json({ error: 'لا يمكن حذف التصميمات الأساسية.' });
    return;
  }
  const nextThemes = db.themes.filter((t) => t.id !== id);
  const nextSettings = {
    ...db.settings,
    ...(db.settings.activeThemeId === id
      ? { activeThemeId: nextThemes[0]?.id || 'neon-acid-obsidian' }
      : {}),
    updatedAt: Date.now(),
  };

  saveDb({ ...db, themes: nextThemes, settings: nextSettings });
  res.json({ themes: nextThemes, settings: loadDb().settings });
});

// Products CRUD
app.post('/api/admin/products', requireAdmin, (req, res) => {
  const db = loadDb();
  const body = req.body || {};
  const name = sanitizeText(body.name, 100);
  const nameEn = sanitizeText(body.nameEn, 100) || name;
  const brand = sanitizeText(body.brand, 50) || undefined;
  const brandEn = sanitizeText(body.brandEn, 50) || brand;
  const categoryId = sanitizeText(body.categoryId, 60);
  const price = Number(body.price);
  const oldPrice = body.oldPrice !== undefined && body.oldPrice !== '' && body.oldPrice !== null ? Number(body.oldPrice) : undefined;
  const unit = sanitizeText(body.unit, 40) || 'قطعة';
  const unitEn = sanitizeText(body.unitEn, 40) || unit;
  const stock = Math.max(0, Math.floor(Number(body.stock ?? 20)));
  const badge = sanitizeText(body.badge, 30) || undefined;
  const badgeEn = sanitizeText(body.badgeEn, 30) || badge;
  const description = sanitizeText(body.description, 400);
  const descriptionEn = sanitizeText(body.descriptionEn, 400) || description;
  const image = typeof body.image === 'string' && isValidImageSrc(body.image)
    ? body.image.trim()
    : DEFAULT_DATABASE.products[0].image;

  if (!name || !Number.isFinite(price) || price <= 0) {
    res.status(400).json({ error: 'يرجى إدخال اسم المنتج وسعر صحيح أكبر من صفر.' });
    return;
  }

  const product: Product = {
    id: `prod-${crypto.randomUUID().slice(0, 8)}`,
    name,
    nameEn,
    brand,
    brandEn,
    categoryId: db.categories.some((c) => c.id === categoryId) ? categoryId : db.categories[0]?.id || 'cat-chips',
    price: Math.round(price * 100) / 100,
    oldPrice: oldPrice && Number.isFinite(oldPrice) && oldPrice > price ? Math.round(oldPrice * 100) / 100 : undefined,
    unit,
    unitEn,
    stock,
    badge,
    badgeEn,
    description,
    descriptionEn,
    image,
    featured: Boolean(body.featured),
    inStock: body.inStock !== false,
    createdAt: new Date().toISOString(),
    updatedAt: Date.now(),
  };

  const nextProducts = [product, ...db.products];
  const nextDeletedIds = (db.settings.deletedProductIds || []).filter((pid) => pid !== product.id);
  saveDb({
    ...db,
    products: nextProducts,
    settings: {
      ...db.settings,
      catalogCleared: false,
      deletedProductIds: nextDeletedIds,
      updatedAt: Date.now(),
    },
  });
  res.status(201).json({ product, settings: loadDb().settings });
});

app.put('/api/admin/products/:id', requireAdmin, (req, res) => {
  const db = loadDb();
  const id = sanitizeText(req.params.id, 60);
  const idx = db.products.findIndex((p) => p.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'المنتج غير موجود.' });
    return;
  }
  const existing = db.products[idx];
  const body = req.body || {};
  const price = body.price !== undefined ? Number(body.price) : existing.price;
  if (!Number.isFinite(price) || price <= 0) {
    res.status(400).json({ error: 'السعر غير صالح.' });
    return;
  }

  const oldPriceRaw = body.oldPrice;
  let oldPrice: number | undefined = existing.oldPrice;
  if (oldPriceRaw === '' || oldPriceRaw === null) {
    oldPrice = undefined;
  } else if (oldPriceRaw !== undefined) {
    const parsed = Number(oldPriceRaw);
    oldPrice = Number.isFinite(parsed) && parsed > price ? Math.round(parsed * 100) / 100 : undefined;
  }

  const nextImage =
    typeof body.image === 'string' && body.image.trim().length > 0 && isValidImageSrc(body.image)
      ? body.image.trim()
      : existing.image;

  const updated: Product = {
    ...existing,
    name: body.name !== undefined ? sanitizeText(body.name, 100) || existing.name : existing.name,
    nameEn: body.nameEn !== undefined ? sanitizeText(body.nameEn, 100) || existing.nameEn : existing.nameEn,
    brand: body.brand !== undefined ? sanitizeText(body.brand, 50) || undefined : existing.brand,
    brandEn: body.brandEn !== undefined ? sanitizeText(body.brandEn, 50) || undefined : existing.brandEn,
    categoryId:
      body.categoryId && db.categories.some((c) => c.id === body.categoryId)
        ? body.categoryId
        : existing.categoryId,
    price: Math.round(price * 100) / 100,
    oldPrice,
    unit: body.unit !== undefined ? sanitizeText(body.unit, 40) || existing.unit : existing.unit,
    unitEn: body.unitEn !== undefined ? sanitizeText(body.unitEn, 40) || existing.unitEn : existing.unitEn,
    stock: body.stock !== undefined ? Math.max(0, Math.floor(Number(body.stock) || 0)) : existing.stock,
    badge: body.badge !== undefined ? sanitizeText(body.badge, 30) || undefined : existing.badge,
    badgeEn: body.badgeEn !== undefined ? sanitizeText(body.badgeEn, 30) || undefined : existing.badgeEn,
    description: body.description !== undefined ? sanitizeText(body.description, 400) : existing.description,
    descriptionEn: body.descriptionEn !== undefined ? sanitizeText(body.descriptionEn, 400) : existing.descriptionEn,
    image: nextImage,
    featured: typeof body.featured === 'boolean' ? body.featured : existing.featured,
    inStock: typeof body.inStock === 'boolean' ? body.inStock : existing.inStock,
    updatedAt: Date.now(),
  };

  const nextProducts = [...db.products];
  nextProducts[idx] = updated;
  saveDb({
    ...db,
    products: nextProducts,
    settings: { ...db.settings, updatedAt: Date.now() },
  });
  res.json({ product: updated, settings: loadDb().settings });
});

app.delete('/api/admin/products', requireAdmin, (_req, res) => {
  const db = loadDb();
  saveDb({
    ...db,
    products: [],
    settings: { ...db.settings, catalogCleared: true, deletedProductIds: [], updatedAt: Date.now() },
  });
  res.json({ products: [], settings: loadDb().settings });
});

app.post('/api/admin/catalog/restore', requireAdmin, (_req, res) => {
  const db = loadDb();
  const clonedCategories = JSON.parse(JSON.stringify(DEFAULT_DATABASE.categories));
  const clonedProducts = JSON.parse(JSON.stringify(DEFAULT_DATABASE.products));
  saveDb({
    ...db,
    categories: clonedCategories,
    products: clonedProducts,
    settings: {
      ...db.settings,
      catalogCleared: false,
      deletedProductIds: [],
      catalogVersion: DEFAULT_DATABASE.settings.catalogVersion,
      updatedAt: Date.now(),
    },
  });
  res.json({ categories: clonedCategories, products: clonedProducts, settings: loadDb().settings });
});

app.post('/api/admin/products/bulk-discount', requireAdmin, (req, res) => {
  const db = loadDb();
  const categoryId = sanitizeText(req.body?.categoryId || 'all', 60);
  const clear = Boolean(req.body?.clear);
  const discountPercent = Number(req.body?.discountPercent);
  const badge = sanitizeText(req.body?.badge, 30);
  const badgeEn = sanitizeText(req.body?.badgeEn, 30) || badge;

  if (!clear && (!Number.isFinite(discountPercent) || discountPercent < 1 || discountPercent > 90)) {
    res.status(400).json({ error: 'يرجى تحديد نسبة خصم صحيحة بين 1% و 90%.' });
    return;
  }

  const now = Date.now();
  const updatedProducts: Product[] = [];
  const nextProducts = db.products.map((p) => {
    if (categoryId !== 'all' && p.categoryId !== categoryId) return p;

    if (clear) {
      if (!p.oldPrice && !p.badge) return p;
      const restoredPrice = p.oldPrice && p.oldPrice > p.price ? p.oldPrice : p.price;
      const cleanBadge =
        p.badge && (p.badge.includes('خصم') || p.badge === 'عرض خاص') ? undefined : p.badge;
      const cleanBadgeEn =
        p.badgeEn && (p.badgeEn.toLowerCase().includes('off') || p.badgeEn === 'Special Offer')
          ? undefined
          : p.badgeEn;
      const nextProd: Product = {
        ...p,
        price: Math.round(restoredPrice * 100) / 100,
        oldPrice: undefined,
        badge: cleanBadge,
        badgeEn: cleanBadgeEn,
        updatedAt: now,
      };
      updatedProducts.push(nextProd);
      return nextProd;
    }

    const basePrice = p.oldPrice && p.oldPrice > p.price ? p.oldPrice : p.price;
    const rawNewPrice = Math.round(basePrice * (1 - discountPercent / 100) * 100) / 100;
    const nextPrice = rawNewPrice >= basePrice ? Math.max(1, basePrice - 1) : Math.max(1, rawNewPrice);
    const nextProd: Product = {
      ...p,
      price: nextPrice,
      oldPrice: Math.round(basePrice * 100) / 100,
      ...(badge ? { badge, badgeEn } : {}),
      updatedAt: now,
    };
    updatedProducts.push(nextProd);
    return nextProd;
  });

  const nextSettings = { ...db.settings, updatedAt: now };
  saveDb({
    ...db,
    products: nextProducts,
    settings: nextSettings,
  });

  res.json({
    updatedCount: updatedProducts.length,
    updatedProducts,
    products: nextProducts,
    settings: nextSettings,
  });
});

app.delete('/api/admin/products/:id', requireAdmin, (req, res) => {
  const db = loadDb();
  const id = sanitizeText(req.params.id, 60);
  const nextProducts = db.products.filter((p) => p.id !== id);
  const prevDeleted = db.settings.deletedProductIds || [];
  const nextDeleted = prevDeleted.includes(id) ? prevDeleted : [...prevDeleted, id].slice(-450);
  saveDb({
    ...db,
    products: nextProducts,
    settings: { ...db.settings, deletedProductIds: nextDeleted, updatedAt: Date.now() },
  });
  res.json({ deletedId: id, settings: loadDb().settings });
});

// Categories CRUD
app.post('/api/admin/categories', requireAdmin, (req, res) => {
  const db = loadDb();
  const name = sanitizeText(req.body?.name, 40);
  const nameEn = sanitizeText(req.body?.nameEn, 40) || name;
  if (!name) {
    res.status(400).json({ error: 'يرجى إدخال اسم القسم.' });
    return;
  }
  const newCat = {
    id: `cat-${crypto.randomUUID().slice(0, 6)}`,
    name,
    nameEn,
    sortOrder: db.categories.length + 1,
  };
  const nextCategories = [...db.categories, newCat];
  saveDb({
    ...db,
    categories: nextCategories,
    settings: { ...db.settings, updatedAt: Date.now() },
  });
  res.status(201).json({ category: newCat, categories: nextCategories, settings: loadDb().settings });
});

app.put('/api/admin/categories/:id', requireAdmin, (req, res) => {
  const db = loadDb();
  const id = sanitizeText(req.params.id, 60);
  const idx = db.categories.findIndex((c) => c.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'القسم غير موجود.' });
    return;
  }
  const existing = db.categories[idx];
  const name = req.body?.name !== undefined ? sanitizeText(req.body.name, 50) : existing.name;
  const nameEn = req.body?.nameEn !== undefined ? sanitizeText(req.body.nameEn, 50) : existing.nameEn;
  if (!name) {
    res.status(400).json({ error: 'يرجى إدخال اسم القسم.' });
    return;
  }
  const updated = {
    ...existing,
    name,
    nameEn: nameEn || name,
    sortOrder: req.body?.sortOrder !== undefined ? Number(req.body.sortOrder) || existing.sortOrder : existing.sortOrder,
  };
  const nextCategories = [...db.categories];
  nextCategories[idx] = updated;
  saveDb({
    ...db,
    categories: nextCategories,
    settings: { ...db.settings, updatedAt: Date.now() },
  });
  res.json({ category: updated, categories: nextCategories, settings: loadDb().settings });
});

app.delete('/api/admin/categories/:id', requireAdmin, (req, res) => {
  const db = loadDb();
  const id = sanitizeText(req.params.id, 60);
  if (db.categories.length <= 1) {
    res.status(400).json({ error: 'يجب الإبقاء على قسم واحد على الأقل.' });
    return;
  }
  const nextCategories = db.categories.filter((c) => c.id !== id);
  const fallbackId = nextCategories[0].id;
  const nextProducts = db.products.map((p) => (p.categoryId === id ? { ...p, categoryId: fallbackId } : p));
  saveDb({
    ...db,
    categories: nextCategories,
    products: nextProducts,
    settings: { ...db.settings, updatedAt: Date.now() },
  });
  res.json({ categories: nextCategories, reassignedFromId: id, fallbackCategoryId: fallbackId, settings: loadDb().settings });
});

// Delivery Zones CRUD
app.post('/api/admin/zones', requireAdmin, (req, res) => {
  const db = loadDb();
  const name = sanitizeText(req.body?.name, 60);
  const nameEn = sanitizeText(req.body?.nameEn, 60) || name;
  const fee = Math.max(0, Number(req.body?.fee ?? 0));
  const eta = sanitizeText(req.body?.eta, 40) || '30 دقيقة';
  const etaEn = sanitizeText(req.body?.etaEn, 40) || eta;
  if (!name || !Number.isFinite(fee)) {
    res.status(400).json({ error: 'يرجى إدخال اسم المنطقة وسعر التوصيل.' });
    return;
  }
  const zone = {
    id: `zone-${crypto.randomUUID().slice(0, 6)}`,
    name,
    nameEn,
    fee: Math.round(fee),
    eta,
    etaEn,
  };
  const nextZones = [...db.deliveryZones, zone];
  saveDb({
    ...db,
    deliveryZones: nextZones,
    settings: { ...db.settings, zonesConfigured: true, updatedAt: Date.now() },
  });
  res.status(201).json({ zone, deliveryZones: nextZones, settings: loadDb().settings });
});

app.put('/api/admin/zones/:id', requireAdmin, (req, res) => {
  const db = loadDb();
  const id = sanitizeText(req.params.id, 60);
  const idx = db.deliveryZones.findIndex((z) => z.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'منطقة التوصيل غير موجودة.' });
    return;
  }
  const existing = db.deliveryZones[idx];
  const name = req.body?.name !== undefined ? sanitizeText(req.body.name, 60) : existing.name;
  const nameEn = req.body?.nameEn !== undefined ? sanitizeText(req.body.nameEn, 60) : existing.nameEn;
  const fee = req.body?.fee !== undefined ? Number(req.body.fee) : existing.fee;
  const eta = req.body?.eta !== undefined ? sanitizeText(req.body.eta, 40) : existing.eta;
  const etaEn = req.body?.etaEn !== undefined ? sanitizeText(req.body.etaEn, 40) : existing.etaEn;

  if (!name || !Number.isFinite(fee) || fee < 0) {
    res.status(400).json({ error: 'يرجى إدخال اسم المنطقة وسعر توصيل صحيح.' });
    return;
  }

  const updated = {
    ...existing,
    name,
    nameEn: nameEn || name,
    fee: Math.round(fee),
    eta: eta || existing.eta,
    etaEn: etaEn || eta || existing.etaEn,
  };
  const nextZones = [...db.deliveryZones];
  nextZones[idx] = updated;
  saveDb({
    ...db,
    deliveryZones: nextZones,
    settings: { ...db.settings, zonesConfigured: true, updatedAt: Date.now() },
  });
  res.json({ zone: updated, deliveryZones: nextZones, settings: loadDb().settings });
});

app.delete('/api/admin/zones/:id', requireAdmin, (req, res) => {
  const db = loadDb();
  const id = sanitizeText(req.params.id, 60);
  const nextZones = db.deliveryZones.filter((z) => z.id !== id);
  saveDb({
    ...db,
    deliveryZones: nextZones,
    settings: { ...db.settings, zonesConfigured: true, updatedAt: Date.now() },
  });
  res.json({ deliveryZones: nextZones, settings: loadDb().settings });
});

// Pickup Locations CRUD
app.post('/api/admin/pickup-locations', requireAdmin, (req, res) => {
  const db = loadDb();
  const name = sanitizeText(req.body?.name, 80);
  const nameEn = sanitizeText(req.body?.nameEn, 80) || name;
  const address = sanitizeText(req.body?.address, 200);
  const addressEn = sanitizeText(req.body?.addressEn, 200) || address;
  const hours = sanitizeText(req.body?.hours, 60) || 'يومياً 9 ص - 12 م';
  const hoursEn = sanitizeText(req.body?.hoursEn, 60) || hours;

  if (!name || !address) {
    res.status(400).json({ error: 'يرجى إدخال اسم مكان الاستلام وعنوانه.' });
    return;
  }

  const location: PickupLocation = {
    id: `pickup-${crypto.randomUUID().slice(0, 6)}`,
    name,
    nameEn,
    address,
    addressEn,
    hours,
    hoursEn,
  };
  const nextLocations = [...db.pickupLocations, location];
  saveDb({
    ...db,
    pickupLocations: nextLocations,
    settings: { ...db.settings, pickupConfigured: true, updatedAt: Date.now() },
  });
  res.status(201).json({ location, pickupLocations: nextLocations, settings: loadDb().settings });
});

app.put('/api/admin/pickup-locations/:id', requireAdmin, (req, res) => {
  const db = loadDb();
  const id = sanitizeText(req.params.id, 60);
  const idx = db.pickupLocations.findIndex((p) => p.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'مكان الاستلام غير موجود.' });
    return;
  }
  const existing = db.pickupLocations[idx];
  const name = req.body?.name !== undefined ? sanitizeText(req.body.name, 80) : existing.name;
  const nameEn = req.body?.nameEn !== undefined ? sanitizeText(req.body.nameEn, 80) : existing.nameEn;
  const address = req.body?.address !== undefined ? sanitizeText(req.body.address, 200) : existing.address;
  const addressEn = req.body?.addressEn !== undefined ? sanitizeText(req.body.addressEn, 200) : existing.addressEn;
  const hours = req.body?.hours !== undefined ? sanitizeText(req.body.hours, 60) : existing.hours;
  const hoursEn = req.body?.hoursEn !== undefined ? sanitizeText(req.body.hoursEn, 60) : existing.hoursEn;

  if (!name || !address) {
    res.status(400).json({ error: 'يرجى إدخال اسم مكان الاستلام وعنوانه.' });
    return;
  }

  const updated: PickupLocation = {
    ...existing,
    name,
    nameEn: nameEn || name,
    address,
    addressEn: addressEn || address,
    hours: hours || existing.hours,
    hoursEn: hoursEn || hours || existing.hoursEn,
  };
  const nextLocations = [...db.pickupLocations];
  nextLocations[idx] = updated;
  saveDb({
    ...db,
    pickupLocations: nextLocations,
    settings: { ...db.settings, pickupConfigured: true, updatedAt: Date.now() },
  });
  res.json({ location: updated, pickupLocations: nextLocations, settings: loadDb().settings });
});

app.delete('/api/admin/pickup-locations/:id', requireAdmin, (req, res) => {
  const db = loadDb();
  const id = sanitizeText(req.params.id, 60);
  const nextLocations = db.pickupLocations.filter((p) => p.id !== id);
  saveDb({
    ...db,
    pickupLocations: nextLocations,
    settings: { ...db.settings, pickupConfigured: true, updatedAt: Date.now() },
  });
  res.json({ pickupLocations: nextLocations, settings: loadDb().settings });
});

// Promo Codes CRUD
app.post('/api/admin/promos', requireAdmin, (req, res) => {
  const db = loadDb();
  const code = sanitizeText(req.body?.code, 30)
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
  const type = req.body?.type === 'fixed' ? 'fixed' : 'percent';
  const value = Number(req.body?.value);
  const minOrder = Math.max(0, Number(req.body?.minOrder ?? 0));

  if (code.length < 2 || !Number.isFinite(value) || value <= 0) {
    res.status(400).json({ error: 'يرجى إدخال كود خصم صحيح (حرفان إنجليزيان أو أرقام على الأقل) وقيمة صحيحة.' });
    return;
  }
  if (type === 'percent' && value > 90) {
    res.status(400).json({ error: 'نسبة الخصم لا يمكن أن تتجاوز 90%.' });
    return;
  }
  if (db.promoCodes.some((p) => p.code.toUpperCase() === code)) {
    res.status(409).json({ error: 'هذا الكود موجود بالفعل.' });
    return;
  }
  const promo = {
    id: code,
    code,
    type: type as 'fixed' | 'percent',
    value: Math.round(value),
    minOrder: Math.round(minOrder),
    active: req.body?.active !== false,
    publicVisible: req.body?.publicVisible !== false,
  };
  const nextPromos = [...db.promoCodes, promo];
  const nextSettings = { ...db.settings, promosConfigured: true, updatedAt: Date.now() };
  saveDb({ ...db, promoCodes: nextPromos, settings: nextSettings });
  res.status(201).json({ promo, promoCodes: nextPromos, settings: nextSettings });
});

app.put('/api/admin/promos/:id', requireAdmin, (req, res) => {
  const db = loadDb();
  const id = sanitizeText(req.params.id, 60);
  const idUpper = id.toUpperCase();
  const idx = db.promoCodes.findIndex((p) => p.id === id || p.code.toUpperCase() === idUpper);
  if (idx === -1) {
    res.status(404).json({ error: 'كود الخصم غير موجود.' });
    return;
  }
  const existing = db.promoCodes[idx];
  const rawCode =
    req.body?.code !== undefined
      ? sanitizeText(req.body.code, 30)
          .toUpperCase()
          .replace(/[^A-Z0-9_-]/g, '')
      : existing.code;
  const type = req.body?.type === 'fixed' ? 'fixed' : req.body?.type === 'percent' ? 'percent' : existing.type;
  const value = req.body?.value !== undefined ? Number(req.body.value) : existing.value;
  const minOrder = req.body?.minOrder !== undefined ? Math.max(0, Number(req.body.minOrder) || 0) : existing.minOrder;
  const active = typeof req.body?.active === 'boolean' ? req.body.active : existing.active;
  const publicVisible = typeof req.body?.publicVisible === 'boolean' ? req.body.publicVisible : (existing.publicVisible !== false);

  if (rawCode.length < 2 || !Number.isFinite(value) || value <= 0) {
    res.status(400).json({ error: 'يرجى إدخال كود خصم صحيح وقيمة أكبر من صفر.' });
    return;
  }
  if (type === 'percent' && value > 90) {
    res.status(400).json({ error: 'نسبة الخصم لا يمكن أن تتجاوز 90%.' });
    return;
  }
  if (db.promoCodes.some((p, i) => i !== idx && p.code.toUpperCase() === rawCode)) {
    res.status(409).json({ error: 'هذا الكود مستخدم بالفعل في كوبون آخر.' });
    return;
  }

  const updated = {
    id: rawCode,
    code: rawCode,
    type: type as 'fixed' | 'percent',
    value: Math.round(value),
    minOrder: Math.round(minOrder),
    active,
    publicVisible,
  };
  const nextPromos = [...db.promoCodes];
  nextPromos[idx] = updated;
  const nextSettings = { ...db.settings, promosConfigured: true, updatedAt: Date.now() };
  saveDb({ ...db, promoCodes: nextPromos, settings: nextSettings });
  res.json({ promo: updated, oldId: existing.id, promoCodes: nextPromos, settings: nextSettings });
});

app.patch('/api/admin/promos/:id', requireAdmin, (req, res) => {
  const db = loadDb();
  const id = sanitizeText(req.params.id, 60);
  const idUpper = id.toUpperCase();
  const nextPromos = db.promoCodes.map((p) => {
    if (p.id === id || p.code.toUpperCase() === idUpper) {
      return {
        ...p,
        active: typeof req.body?.active === 'boolean' ? req.body.active : p.active,
        publicVisible:
          typeof req.body?.publicVisible === 'boolean'
            ? req.body.publicVisible
            : req.body?.toggleVisible
              ? !(p.publicVisible !== false)
              : p.publicVisible,
      };
    }
    return p;
  });
  const nextSettings = { ...db.settings, promosConfigured: true, updatedAt: Date.now() };
  saveDb({ ...db, promoCodes: nextPromos, settings: nextSettings });
  res.json({ promoCodes: nextPromos, settings: nextSettings });
});

app.delete('/api/admin/promos/:id', requireAdmin, (req, res) => {
  const db = loadDb();
  const id = sanitizeText(req.params.id, 60);
  const idUpper = id.toUpperCase();
  const nextPromos = db.promoCodes.filter((p) => p.id !== id && p.code.toUpperCase() !== idUpper);
  const nextSettings = { ...db.settings, promosConfigured: true, updatedAt: Date.now() };
  saveDb({ ...db, promoCodes: nextPromos, settings: nextSettings });
  res.json({ promoCodes: nextPromos, settings: nextSettings });
});

// Orders Management
app.patch('/api/admin/orders/:id', requireAdmin, (req, res) => {
  const db = loadDb();
  const id = sanitizeText(req.params.id, 60);
  const status = req.body?.status as OrderStatus;
  if (!VALID_STATUSES.includes(status)) {
    res.status(400).json({ error: 'حالة الطلب غير صالحة.' });
    return;
  }
  const nextOrders = db.orders.map((o) => (o.id === id ? { ...o, status } : o));
  saveDb({ ...db, orders: nextOrders });
  res.json({ orders: nextOrders });
});

app.delete('/api/admin/orders/:id', requireAdmin, (req, res) => {
  const db = loadDb();
  const id = sanitizeText(req.params.id, 60);
  const nextOrders = db.orders.filter((o) => o.id !== id);
  saveDb({ ...db, orders: nextOrders });
  res.json({ orders: nextOrders });
});

// Change Admin Passcode
app.put('/api/admin/security/passcode', requireAdmin, (req, res) => {
  const authStatus = getAdminAuthStatus();
  if (authStatus.envConfigured) {
    res.status(400).json({
      error: 'كلمة المرور مضبوطة حالياً عبر متغير البيئة ADMIN_PASSCODE في الإعدادات.',
    });
    return;
  }
  const currentPasscode = typeof req.body?.currentPasscode === 'string' ? req.body.currentPasscode.trim() : '';
  const newPasscode = typeof req.body?.newPasscode === 'string' ? req.body.newPasscode.trim() : '';

  if (!verifyAdminPasscode(currentPasscode)) {
    res.status(401).json({ error: 'كلمة المرور الحالية غير صحيحة.' });
    return;
  }
  if (newPasscode.length < 4 || newPasscode.length > 64) {
    res.status(400).json({ error: 'كلمة المرور الجديدة يجب أن تكون 4 أحرف أو أرقام على الأقل.' });
    return;
  }
  const db = loadDb();
  saveDb({ ...db, adminCredential: hashPasscode(newPasscode) });
  res.json({ ok: true });
});

// --- AI Assistant Endpoint ---
async function callOpenAICompatibleProvider(params: {
  url: string;
  apiKey: string;
  model: string;
  systemInstruction: string;
  history: Array<{ role: 'user' | 'model'; text: string }>;
  userPrompt: string;
}): Promise<string> {
  const messages = [
    { role: 'system', content: params.systemInstruction },
    ...params.history.map((h) => ({
      role: h.role === 'model' ? 'assistant' : 'user',
      content: h.text,
    })),
    { role: 'user', content: params.userPrompt },
  ];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14000);
  try {
    const resp = await fetch(params.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify({
        model: params.model,
        messages,
        response_format: { type: 'json_object' },
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new Error(`Provider HTTP ${resp.status}`);
    }
    const json = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return json.choices?.[0]?.message?.content || '{}';
  } finally {
    clearTimeout(timer);
  }
}

app.post('/api/ai/assistant', async (req, res) => {
  const prompt = sanitizeText(req.body?.prompt ?? req.body?.message, 600);
  if (!prompt) {
    res.status(400).json({ error: 'يرجى كتابة رسالة.' });
    return;
  }

  const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
  const normalizedHistory: Array<{ role: 'user' | 'model'; text: string }> = [];
  for (const entry of rawHistory.slice(-8)) {
    const role: 'user' | 'model' = entry?.sender === 'user' ? 'user' : 'model';
    const text = sanitizeText(entry?.text, 350);
    if (!text) continue;
    if (normalizedHistory.length === 0 && role !== 'user') continue;
    const prev = normalizedHistory[normalizedHistory.length - 1];
    if (prev && prev.role === role) {
      prev.text = `${prev.text}\n${text}`.slice(0, 450);
    } else {
      normalizedHistory.push({ role, text });
    }
  }
  while (normalizedHistory.length > 0 && normalizedHistory[normalizedHistory.length - 1].role === 'user') {
    normalizedHistory.pop();
  }
  const history = normalizedHistory.slice(-6);

  const db = loadDb();
  const reqLang: AppLang | undefined =
    req.body?.lang === 'en' ? 'en' : req.body?.lang === 'ar' ? 'ar' : undefined;
  const promptLooksEnglish = /[a-zA-Z]{2,}/.test(prompt) && !/[\u0600-\u06FF]/.test(prompt);
  const promptLooksArabic = /[\u0600-\u06FF]/.test(prompt);
  const effectiveLang: AppLang = promptLooksArabic
    ? 'ar'
    : promptLooksEnglish
      ? 'en'
      : reqLang || 'ar';

  const rawCart = Array.isArray(req.body?.cart) ? req.body.cart : [];
  const cleanCart: ZizoCartSummaryItem[] = rawCart
    .slice(0, 25)
    .map((item: Record<string, unknown>) => ({
      productId: sanitizeText(item?.productId, 80),
      name: sanitizeText(item?.name, 100),
      price: Math.max(0, Number(item?.price) || 0),
      quantity: Math.max(1, Math.min(99, Math.floor(Number(item?.quantity) || 1))),
    }))
    .filter((item: ZizoCartSummaryItem) => Boolean(item.name));

  const rawStoreCtx =
    req.body?.storeContext && typeof req.body.storeContext === 'object' ? req.body.storeContext : {};
  const rawZones = Array.isArray(rawStoreCtx.deliveryZones) ? rawStoreCtx.deliveryZones : null;
  const zones = rawZones
    ? rawZones.slice(0, 20).map((z: Record<string, unknown>) => ({
        id: sanitizeText(z?.id, 60),
        name: sanitizeText(z?.name, 60),
        nameEn: sanitizeText(z?.nameEn, 60) || sanitizeText(z?.name, 60),
        fee: Math.max(0, Number(z?.fee) || 0),
        eta: sanitizeText(z?.eta, 40) || '30 دقيقة',
        etaEn: sanitizeText(z?.etaEn, 40) || sanitizeText(z?.eta, 40) || '30 mins',
      }))
    : db.deliveryZones;

  const rawPickups = Array.isArray(rawStoreCtx.pickupLocations) ? rawStoreCtx.pickupLocations : null;
  const pickupLocations: PickupLocation[] = rawPickups
    ? rawPickups.slice(0, 20).map((p: Record<string, unknown>) => ({
        id: sanitizeText(p?.id, 60),
        name: sanitizeText(p?.name, 80),
        nameEn: sanitizeText(p?.nameEn, 80) || sanitizeText(p?.name, 80),
        address: sanitizeText(p?.address, 200),
        addressEn: sanitizeText(p?.addressEn, 200) || sanitizeText(p?.address, 200),
        hours: sanitizeText(p?.hours, 60) || 'يومياً 9 ص - 12 م',
        hoursEn: sanitizeText(p?.hoursEn, 60) || sanitizeText(p?.hours, 60) || 'Daily 9 AM - 12 AM',
      }))
    : db.pickupLocations;

  const freeThreshold =
    typeof rawStoreCtx.freeDeliveryThreshold === 'number'
      ? Math.max(0, rawStoreCtx.freeDeliveryThreshold)
      : db.settings.freeDeliveryThreshold;
  const currency =
    sanitizeText(rawStoreCtx.currency, 16) ||
    (effectiveLang === 'en' ? db.settings.currencyEn : db.settings.currency);
  const storeName =
    sanitizeText(rawStoreCtx.storeName, 60) ||
    (effectiveLang === 'en' ? db.settings.storeNameEn : db.settings.storeName);
  const isStoreOpen =
    typeof rawStoreCtx.isStoreOpen === 'boolean' ? rawStoreCtx.isStoreOpen : db.settings.isStoreOpen;

  const zizoCtx: ZizoContextOptions = {
    lang: effectiveLang,
    cart: cleanCart,
    deliveryZones: zones,
    pickupLocations,
    freeDeliveryThreshold: freeThreshold,
    currency,
    storeName,
    isStoreOpen,
  };

  const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
  const hasGroq = Boolean(process.env.GROQ_API_KEY?.trim());
  const hasOpenAI = Boolean(process.env.OPENAI_API_KEY?.trim());
  const hasOpenRouter = Boolean(process.env.OPENROUTER_API_KEY?.trim());

  if (!hasGemini && !hasGroq && !hasOpenAI && !hasOpenRouter) {
    res.json({ ...buildLocalZizoResponse(prompt, db.products, zizoCtx), engine: 'smart-local' });
    return;
  }

  try {
    const logisticsQuery = isStoreLogisticsQuery(prompt);
    const casualChat = isCasualChatQuery(prompt, db.products) && !logisticsQuery;
    const productCatalogSummary = casualChat
      ? []
      : selectCatalogContextForAI(prompt, db.products, 85, db.categories);
    const productById = new Map(db.products.map((p) => [p.id, p]));
    const matchedTpl = matchRecipeTemplate(prompt);
    const savoryCooking = isSavoryCookingQuery(prompt);
    const excludedCats = new Set<string>(
      matchedTpl?.excludedCategoryIds ||
        (savoryCooking ? ['cat-chips', 'cat-biscuits', 'cat-care', 'cat-drinks', 'cat-bakery'] : [])
    );

    const compactCatalogText =
      productCatalogSummary.length > 0
        ? productCatalogSummary
            .map((item) => `${item.id}|${item.name}|${item.price} ${currency}|${item.unit}`)
            .join('\n')
        : 'لا يلزم ترشيح منتجات لهذه الرسالة إلا لو طلب العميل منتجاً.';

    const cartSubtotal = cleanCart.reduce((sum, i) => sum + i.price * i.quantity, 0);
    const remainingFree = freeThreshold > 0 ? Math.max(0, freeThreshold - cartSubtotal) : 0;
    const cartSummaryText =
      cleanCart.length > 0
        ? `محتويات سلة العميل الحالية (${cleanCart.reduce((s, i) => s + i.quantity, 0)} قطعة، الإجمالي الفرعي: ${cartSubtotal} ${currency}، متبقي للشحن المجاني: ${remainingFree} ${currency}):\n` +
          cleanCart.map((i) => `- ${i.name} ×${i.quantity} (${i.price * i.quantity} ${currency})`).join('\n')
        : 'السلة الحالية للعميل: فارغة.';

    const zonesText = zones
      .map((z: { name: string; nameEn: string; fee: number; eta: string; etaEn?: string }) =>
        effectiveLang === 'en'
          ? `${z.nameEn || z.name} (${z.fee} ${currency}, ${z.etaEn || z.eta})`
          : `${z.name} (${z.fee} ${currency}، ${z.eta})`
      )
      .join(' | ');

    const pickupsText = pickupLocations
      .map((p) =>
        effectiveLang === 'en'
          ? `${p.nameEn || p.name} (${p.addressEn || p.address}, ${p.hoursEn || p.hours})`
          : `${p.name} (${p.address}، ${p.hours})`
      )
      .join(' | ');

    const languageDirective =
      effectiveLang === 'en'
        ? 'STRICT LANGUAGE RULE: The customer is using English. You MUST write "reply" 100% in natural, friendly English. Do NOT reply in Arabic.'
        : 'STRICT LANGUAGE RULE: اكتب حقل "reply" باللهجة المصرية الودودة وخفيفة الظل.';

    const systemInstruction =
      `You are "Zizo" (زيزو), the smart, accurate Egyptian culinary & grocery assistant for "${storeName}" (currency: ${currency}).\n` +
      `${languageDirective}\n` +
      `Store status right now: ${isStoreOpen ? 'Open and taking orders' : 'Temporarily closed'}.\n` +
      `Delivery zones: ${zonesText || 'None configured'} — Free shipping from ${freeThreshold} ${currency}.\n` +
      `Free Store Pickup Locations (0 delivery fee): ${pickupsText || 'None configured'}.\n` +
      `Payment: Cash / InstaPay / Wallet with WhatsApp confirmation.\n` +
      `${cartSummaryText}\n\n` +
      `Always respond with JSON matching schema: { "reply": string, "suggestedProductIds": string[], "autoAdd": boolean }.\n` +
      `Core Rules:\n` +
      `1. Natural conversation: If chatting or joking, respond warmly without pushing unrelated products, and set suggestedProductIds = []. Also set suggestedProductIds = [] for delivery/payment/cart status questions.\n` +
      `2. COMPLETE & AUTHENTIC RECIPE INGREDIENTS (CRITICAL): Never forget essential ingredients! For example:\n` +
      `   - Koshari (كشري): MUST include Egyptian white rice, brown lentils (عدس بجبة), vermicelli (شعرية), spaghetti, small pasta (مرمرية/خواتم), chickpeas (حمص), red/white onions (بصل أحمر/أبيض — NEVER green onions!), fresh garlic (ثوم), fresh tomatoes + tomato paste, white vinegar (خل أبيض), cumin (كمون), chili powder (شطة), cooking oil (NEVER butter/زبدة!), and salt.\n` +
      `   - Mahshi (محشي): Egyptian rice, fresh herbs (خضرة محشي), stuffed veggies (باذنجان/كوسة/فلفل/كرنب/ورق عنب), onions, garlic, tomatoes + paste, cumin, bouillon, oil/ghee.\n` +
      `   - Bechamel (بشاميل): Penne pasta, minced beef, full-cream milk, flour or Bechamel mix, onions, tomato paste, ghee/butter, mozzarella, black pepper, eggs.\n` +
      `3. Budget vs. Deluxe tips: Give both 🔥 Deluxe option and 💰 Budget-saver swaps using real catalog names & prices.\n` +
      `4. Store logistics: Answer bag, delivery areas/fees, pickup branches, and payment accurately from context above.\n` +
      `5. Product selection: In "suggestedProductIds", include ALL relevant matching in-stock product IDs from the provided list (up to 15 items for full recipes so nothing is missing!). NEVER recommend chips, biscuits, Molto, butter for Koshari, or instant noodles for regular vermicelli.\n` +
      `6. NEVER include internal product IDs (like "prod-1374") inside the "reply" text! Put IDs strictly in "suggestedProductIds".\n` +
      `7. Set autoAdd = true ONLY if the user explicitly asked to add items to the cart right now.`;

    const userPromptText = casualChat
      ? `${effectiveLang === 'en' ? '[Reply in English]\n' : ''}Customer message: "${prompt}"`
      : `${effectiveLang === 'en' ? '[Reply in English]\n' : ''}Customer message: "${prompt}"\n\nAvailable catalog items (id|name|price|unit):\n${compactCatalogText}`;

    let rawJsonText = '{}';
    let usedEngine = 'gemini';

    if (hasGemini) {
      const ai = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const contents = [
        ...history.map((h) => ({
          role: h.role as 'user' | 'model',
          parts: [{ text: h.text }],
        })),
        {
          role: 'user' as const,
          parts: [{ text: userPromptText }],
        },
      ];

      const jsonSchema = {
        type: Type.OBJECT,
        properties: {
          reply: { type: Type.STRING, description: 'Complete, natural reply strictly matching user language, with NO raw prod-xxxx IDs' },
          suggestedProductIds: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Up to 15 exact product IDs from the provided catalog list covering all recipe ingredients, or empty array for casual/logistics chat',
          },
          autoAdd: { type: Type.BOOLEAN, description: 'True only if user explicitly asked to add items now' },
        },
        required: ['reply', 'suggestedProductIds', 'autoAdd'],
      };

      const withTimeout = <T,>(promise: Promise<T>, ms: number, label: string): Promise<T> =>
        new Promise<T>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
          promise.then(
            (val) => {
              clearTimeout(timer);
              resolve(val);
            },
            (err) => {
              clearTimeout(timer);
              reject(err);
            }
          );
        });

      const callGeminiModel = async (model: string, withThinkingLow: boolean, timeoutMs: number) => {
        return withTimeout(
          ai.models.generateContent({
            model,
            contents,
            config: {
              systemInstruction,
              ...(withThinkingLow ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
              responseMimeType: 'application/json',
              responseSchema: jsonSchema,
            },
          }),
          timeoutMs,
          model
        );
      };

      let response;
      try {
        response = await callGeminiModel('gemini-4-hydrogen', true, 9500);
      } catch (primaryErr) {
        console.warn('gemini-4-hydrogen busy/failed, falling back to gemini-3.1-flash-lite:', primaryErr);
        response = await callGeminiModel('gemini-3.1-flash-lite', false, 6000);
      }
      rawJsonText = response.text || '{}';
      usedEngine = 'gemini';
    } else if (hasGroq) {
      rawJsonText = await callOpenAICompatibleProvider({
        url: 'https://api.groq.com/openai/v1/chat/completions',
        apiKey: process.env.GROQ_API_KEY!.trim(),
        model: 'llama-3.3-70b-versatile',
        systemInstruction,
        history,
        userPrompt: userPromptText,
      });
      usedEngine = 'groq';
    } else if (hasOpenAI) {
      rawJsonText = await callOpenAICompatibleProvider({
        url: 'https://api.openai.com/v1/chat/completions',
        apiKey: process.env.OPENAI_API_KEY!.trim(),
        model: 'gpt-4o-mini',
        systemInstruction,
        history,
        userPrompt: userPromptText,
      });
      usedEngine = 'openai';
    } else if (hasOpenRouter) {
      rawJsonText = await callOpenAICompatibleProvider({
        url: 'https://openrouter.ai/api/v1/chat/completions',
        apiKey: process.env.OPENROUTER_API_KEY!.trim(),
        model: 'google/gemini-2.0-flash-exp:free',
        systemInstruction,
        history,
        userPrompt: userPromptText,
      });
      usedEngine = 'openrouter';
    }

    const cleanedJson = rawJsonText
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    const parsed = JSON.parse(cleanedJson || '{}');

    const validSuggested: string[] = Array.isArray(parsed.suggestedProductIds)
      ? parsed.suggestedProductIds.filter((id: unknown): id is string => {
          if (typeof id !== 'string') return false;
          const prod = productById.get(id);
          if (!prod || !prod.inStock) return false;
          if (excludedCats.has(prod.categoryId)) return false;
          if (savoryCooking && normalizeArabic(prod.name).includes('مولتو')) return false;
          if (matchedTpl?.id === 'koshari') {
            const normName = normalizeArabic(prod.name);
            if (normName.includes('زبده') || normName.includes('بصل اخضر') || normName.includes('اندومي')) {
              return false;
            }
          }
          return true;
        })
      : [];

    const fallbackLocal = buildLocalZizoResponse(prompt, db.products, zizoCtx);
    const directMatches =
      casualChat || logisticsQuery
        ? []
        : findMatchingProducts(prompt, db.products, 8, {
            excludedCategoryIds: excludedCats.size > 0 ? Array.from(excludedCats) : undefined,
          }).map((p) => p.id);

    let finalSuggested: string[];
    if (matchedTpl) {
      // Combine AI suggestions with any essential recipe ingredients from the curated dish list so zero staples are missed
      finalSuggested = Array.from(new Set([...validSuggested, ...fallbackLocal.suggestedProductIds])).slice(0, 15);
    } else if (validSuggested.length > 0) {
      finalSuggested = Array.from(new Set(validSuggested)).slice(0, 12);
    } else {
      finalSuggested = directMatches;
    }

    const cleanReplyText =
      typeof parsed.reply === 'string' && parsed.reply.trim()
        ? parsed.reply
            .replace(/\s*\(\s*prod-[a-z0-9_-]+\s*\)/gi, '')
            .replace(/\s*\[\s*prod-[a-z0-9_-]+\s*\]/gi, '')
            .replace(/\bprod-[a-z0-9_-]+\b/gi, '')
            .replace(/\s{2,}/g, ' ')
            .trim()
        : fallbackLocal.reply;

    res.json({
      reply: cleanReplyText || fallbackLocal.reply,
      suggestedProductIds: finalSuggested,
      autoAdd: Boolean(parsed.autoAdd),
      engine: usedEngine,
    });
  } catch (err) {
    console.error('AI assistant error:', err);
    res.json({ ...buildLocalZizoResponse(prompt, db.products, zizoCtx), engine: 'smart-local' });
  }
});

export default app;
