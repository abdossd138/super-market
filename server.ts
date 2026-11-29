import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { GoogleGenAI, Type } from '@google/genai';
import { DEFAULT_DATABASE } from './server/defaultData.ts';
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
} from './server/db.ts';
import type {
  AppLang,
  GlowIntensity,
  LayoutMode,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  Product,
  RadiusStyle,
  ThemePreset,
} from './src/types/store.ts';

const PORT = 3000;
const VALID_LAYOUTS: LayoutMode[] = ['grid', 'bento', 'express'];
const VALID_RADII: RadiusStyle[] = ['sharp', 'modern', 'soft'];
const VALID_GLOWS: GlowIntensity[] = ['none', 'subtle', 'neon'];
const VALID_LANGS: AppLang[] = ['ar', 'en'];
const VALID_STATUSES: OrderStatus[] = ['pending', 'preparing', 'on_the_way', 'delivered', 'cancelled'];
const VALID_PAYMENTS: PaymentMethod[] = ['cash', 'instapay', 'wallet'];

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

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '6mb' }));

  const UPLOADS_DIR = path.resolve(process.cwd(), 'data/uploads');
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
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
    const zoneId = sanitizeText(req.body?.zoneId, 60);
    const address = sanitizeText(req.body?.address, 250);
    const notes = sanitizeText(req.body?.notes, 300);
    const paymentMethodRaw = sanitizeText(req.body?.paymentMethod, 20) as PaymentMethod;
    const promoInput = sanitizeText(req.body?.promoCode, 40).toUpperCase();
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];

    if (!customerName || !customerPhone || !address) {
      res.status(400).json({ error: 'يرجى إدخال الاسم ورقم الهاتف والعنوان بالتفصيل.' });
      return;
    }
    if (rawItems.length === 0) {
      res.status(400).json({ error: 'سلة التسوق فارغة.' });
      return;
    }

    const zone = db.deliveryZones.find((z) => z.id === zoneId) || db.deliveryZones[0];
    if (!zone) {
      res.status(400).json({ error: 'منطقة التوصيل غير صالحة.' });
      return;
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
    const deliveryFee = freeThreshold > 0 && subtotal >= freeThreshold ? 0 : zone.fee;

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
      zoneId: zone.id,
      zoneName: zone.name,
      address,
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

  app.get('/api/admin/dashboard', requireAdmin, (_req, res) => {
    const db = loadDb();
    const authStatus = getAdminAuthStatus();
    res.json({
      settings: db.settings,
      themes: db.themes,
      categories: [...db.categories].sort((a, b) => a.sortOrder - b.sortOrder),
      products: db.products,
      deliveryZones: db.deliveryZones,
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

    const nextSettings = {
      storeName: sanitizeText(body.storeName, 60) || db.settings.storeName,
      storeNameEn: sanitizeText(body.storeNameEn, 60) || db.settings.storeNameEn,
      storeLogo: nextLogo,
      defaultLang,
      announcementText: body.announcementText !== undefined ? sanitizeText(body.announcementText, 160) : db.settings.announcementText,
      announcementTextEn: body.announcementTextEn !== undefined ? sanitizeText(body.announcementTextEn, 160) : db.settings.announcementTextEn,
      showAnnouncement: typeof body.showAnnouncement === 'boolean' ? body.showAnnouncement : db.settings.showAnnouncement,
      heroKicker: sanitizeText(body.heroKicker, 80) || db.settings.heroKicker,
      heroKickerEn: sanitizeText(body.heroKickerEn, 80) || db.settings.heroKickerEn,
      heroHeadline: sanitizeText(body.heroHeadline, 140) || db.settings.heroHeadline,
      heroHeadlineEn: sanitizeText(body.heroHeadlineEn, 140) || db.settings.heroHeadlineEn,
      heroSubheadline: sanitizeText(body.heroSubheadline, 300) || db.settings.heroSubheadline,
      heroSubheadlineEn: sanitizeText(body.heroSubheadlineEn, 300) || db.settings.heroSubheadlineEn,
      heroCtaLabel: sanitizeText(body.heroCtaLabel, 40) || db.settings.heroCtaLabel,
      heroCtaLabelEn: sanitizeText(body.heroCtaLabelEn, 40) || db.settings.heroCtaLabelEn,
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
      footerNote: body.footerNote !== undefined ? sanitizeText(body.footerNote, 200) : db.settings.footerNote,
      footerNoteEn: body.footerNoteEn !== undefined ? sanitizeText(body.footerNoteEn, 200) : db.settings.footerNoteEn,
      activeThemeId: themeExists ? activeThemeId : db.settings.activeThemeId,
      catalogVersion: db.settings.catalogVersion,
    };

    saveDb({ ...db, settings: nextSettings });
    res.json({ settings: nextSettings });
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
      settings: activate ? { ...db.settings, activeThemeId: newTheme.id } : db.settings,
    };
    saveDb(nextDb);
    res.status(201).json({ theme: newTheme, themes: nextDb.themes, settings: nextDb.settings });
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
    const nextSettings = body.activate ? { ...db.settings, activeThemeId: updated.id } : db.settings;

    saveDb({ ...db, themes: nextThemes, settings: nextSettings });
    res.json({ theme: updated, themes: nextThemes, settings: nextSettings });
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
    const nextSettings =
      db.settings.activeThemeId === id
        ? { ...db.settings, activeThemeId: nextThemes[0]?.id || 'neon-acid-obsidian' }
        : db.settings;

    saveDb({ ...db, themes: nextThemes, settings: nextSettings });
    res.json({ themes: nextThemes, settings: nextSettings });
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
    };

    const nextProducts = [product, ...db.products];
    saveDb({ ...db, products: nextProducts });
    res.status(201).json({ product, products: nextProducts });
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
      typeof body.image === 'string' && body.image.trim().length > 0
        ? isValidImageSrc(body.image)
          ? body.image.trim()
          : existing.image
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
    };

    const nextProducts = [...db.products];
    nextProducts[idx] = updated;
    saveDb({ ...db, products: nextProducts });
    res.json({ product: updated, products: nextProducts });
  });

  app.delete('/api/admin/products', requireAdmin, (_req, res) => {
    const db = loadDb();
    saveDb({ ...db, products: [] });
    res.json({ products: [] });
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
        catalogVersion: DEFAULT_DATABASE.settings.catalogVersion,
      },
    });
    res.json({ categories: clonedCategories, products: clonedProducts });
  });

  app.delete('/api/admin/products/:id', requireAdmin, (req, res) => {
    const db = loadDb();
    const id = sanitizeText(req.params.id, 60);
    const nextProducts = db.products.filter((p) => p.id !== id);
    saveDb({ ...db, products: nextProducts });
    res.json({ products: nextProducts });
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
    saveDb({ ...db, categories: nextCategories });
    res.status(201).json({ categories: nextCategories });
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
    saveDb({ ...db, categories: nextCategories, products: nextProducts });
    res.json({ categories: nextCategories, products: nextProducts });
  });

  // Delivery Zones CRUD
  app.post('/api/admin/zones', requireAdmin, (req, res) => {
    const db = loadDb();
    const name = sanitizeText(req.body?.name, 60);
    const nameEn = sanitizeText(req.body?.nameEn, 60) || name;
    const fee = Math.max(0, Number(req.body?.fee ?? 0));
    const eta = sanitizeText(req.body?.eta, 40) || '30 دقيقة';
    const etaEn = sanitizeText(req.body?.etaEn, 40) || '30 mins';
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
    saveDb({ ...db, deliveryZones: nextZones });
    res.status(201).json({ deliveryZones: nextZones });
  });

  app.delete('/api/admin/zones/:id', requireAdmin, (req, res) => {
    const db = loadDb();
    const id = sanitizeText(req.params.id, 60);
    if (db.deliveryZones.length <= 1) {
      res.status(400).json({ error: 'يجب الإبقاء على منطقة توصيل واحدة على الأقل.' });
      return;
    }
    const nextZones = db.deliveryZones.filter((z) => z.id !== id);
    saveDb({ ...db, deliveryZones: nextZones });
    res.json({ deliveryZones: nextZones });
  });

  // Promo Codes CRUD
  app.post('/api/admin/promos', requireAdmin, (req, res) => {
    const db = loadDb();
    const code = sanitizeText(req.body?.code, 30).toUpperCase();
    const type = req.body?.type === 'fixed' ? 'fixed' : 'percent';
    const value = Number(req.body?.value);
    const minOrder = Math.max(0, Number(req.body?.minOrder ?? 0));

    if (!code || !Number.isFinite(value) || value <= 0) {
      res.status(400).json({ error: 'يرجى إدخال كود خصم وقيمة صحيحة.' });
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
      id: `promo-${crypto.randomUUID().slice(0, 6)}`,
      code,
      type: type as 'fixed' | 'percent',
      value: Math.round(value),
      minOrder: Math.round(minOrder),
      active: true,
    };
    const nextPromos = [...db.promoCodes, promo];
    saveDb({ ...db, promoCodes: nextPromos });
    res.status(201).json({ promoCodes: nextPromos });
  });

  app.patch('/api/admin/promos/:id', requireAdmin, (req, res) => {
    const db = loadDb();
    const id = sanitizeText(req.params.id, 60);
    const nextPromos = db.promoCodes.map((p) =>
      p.id === id ? { ...p, active: typeof req.body?.active === 'boolean' ? req.body.active : !p.active } : p
    );
    saveDb({ ...db, promoCodes: nextPromos });
    res.json({ promoCodes: nextPromos });
  });

  app.delete('/api/admin/promos/:id', requireAdmin, (req, res) => {
    const db = loadDb();
    const id = sanitizeText(req.params.id, 60);
    const nextPromos = db.promoCodes.filter((p) => p.id !== id);
    saveDb({ ...db, promoCodes: nextPromos });
    res.json({ promoCodes: nextPromos });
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
  app.post('/api/ai/assistant', async (req, res) => {
    try {
      const prompt = sanitizeText(req.body?.prompt, 500);
      if (!prompt) {
        res.status(400).json({ error: 'يرجى كتابة رسالة.' });
        return;
      }
      const db = loadDb();

      if (!process.env.GEMINI_API_KEY) {
        const lower = prompt.toLowerCase();
        let reply = 'أهلاً يا غالي! دي المنتجات المطابقة في السوبر ماركت:';
        const matched = [];

        if (lower.includes('محشي') || lower.includes('محشى')) {
          reply = `يا خطير! أحلى حلة محشي مشكل على أصله 🫓🌶️:\n` +
                  `المقادير والخطوات بالتفصيل:\n` +
                  `1. أرز مصري مغسول ومصفى (حوالي 1 كجم أرز الضحى).\n` +
                  `2. صلصة طماطم مركزة (صلصة هارفست أو طماطم فريش).\n` +
                  `3. زيت ذرة أو عباد (زيت عافية أو كريستال) وسمنة.\n` +
                  `4. بهارات محشي، فلفل أسود، وكمون وزرع خضرة.\n` +
                  `كل الطلبات دي متوفرة عندنا في السوبر ماركت تحت، اضغط إضافة لتجهيز أكلتك فوراً!`;
          for (const p of db.products) {
            const t = `${p.name} ${p.brand || ''}`.toLowerCase();
            if (/ارز|أرز/.test(t) || /صلصة/.test(t) || /زيت/.test(t) || /بهارات|فلفل/.test(t)) {
              matched.push(p);
              if (matched.length >= 6) break;
            }
          }
        } else if (lower.includes('بشاميل')) {
          reply = `صينية المكرونة بالبشاميل الخطيرة 🍝:\n` +
                  `المقادير والخطوات بالتفصيل:\n` +
                  `1. مكرونة قلم فرن الملكة أو الضحى.\n` +
                  `2. لحم مفروم عصاج.\n` +
                  `3. حليب كامل الدسم ولبن جهينة.\n` +
                  `4. سمن كريستال ودقيق للبشاميل وجبنة موتزاريلا بريزيدن على الوش.\n` +
                  `اختر المنتجات التالية للإضافة الفورية للعربة:`;
          for (const p of db.products) {
            const t = `${p.name} ${p.brand || ''}`.toLowerCase();
            if (/مكرونة/.test(t) || /لحم/.test(t) || /حليب|لبن/.test(t) || /سمن/.test(t)) {
              matched.push(p);
              if (matched.length >= 6) break;
            }
          }
        } else {
          for (const p of db.products) {
            const pText = `${p.name} ${p.brand || ''}`.toLowerCase();
            const words = lower.split(/\s+/).filter((w) => w.length > 2);
            if (words.some((w) => pText.includes(w))) {
              matched.push(p);
              if (matched.length >= 6) break;
            }
          }
        }

        res.json({
          reply: matched.length > 0 ? reply : 'أهلاً بيك! أنا زيزو. تصفح أقسام السوبر ماركت أو اكتب لي اسم الوصفة أو المنتج اللي تحتاجه.',
          suggestedProductIds: matched.map((m) => m.id),
          autoAdd: false,
        });
        return;
      }

      const productCatalogSummary = db.products.slice(0, 1500).map((p) => ({
        id: p.id,
        name: p.name,
        price: p.price,
        unit: p.unit,
      }));

      const ai = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `User message: "${prompt}"\n\nAvailable supermarket product catalog sample:\n${JSON.stringify(productCatalogSummary)}\n\nInstructions: You are Zizo (زيزو), Zest Market's friendly Egyptian AI shopping assistant. Reply in warm, energetic Egyptian Arabic. If the user asks for a recipe, break it down into steps/ingredients and match them with exact product IDs from the provided catalog sample. If the user asks for specific items, find their product IDs. Return JSON matching the schema.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: { type: Type.STRING, description: 'Friendly Egyptian Arabic response from Zizo' },
              suggestedProductIds: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Array of product IDs from the catalog matching the request',
              },
              autoAdd: { type: Type.BOOLEAN, description: 'Whether to automatically add these items to cart' },
            },
            required: ['reply', 'suggestedProductIds', 'autoAdd'],
          },
        },
      });

      const result = JSON.parse(response.text || '{}');
      res.json(result);
    } catch (err) {
      console.error('AI assistant error:', err);
      // Fallback keyword search on error
      try {
        const db = loadDb();
        const prompt = sanitizeText(req.body?.prompt, 500).toLowerCase();
        const matched = db.products.filter((p) => `${p.name} ${p.brand || ''}`.toLowerCase().includes(prompt.slice(0, 15))).slice(0, 5);
        res.json({
          reply: 'يا هلا بيك! دي بعض المنتجات القريبة لطلبك من السوبر ماركت:',
          suggestedProductIds: matched.map((m) => m.id),
          autoAdd: false,
        });
      } catch {
        res.status(500).json({
          reply: 'يا هلا بيك! قول لي تحب أساعدك في إيه تاني من السوبر ماركت؟ 🛒',
          suggestedProductIds: [],
          autoAdd: false,
        });
      }
    }
  });

  // --- Vite / Static Serving ---
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  loadDb();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
