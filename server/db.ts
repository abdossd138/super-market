import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { BUILTIN_THEMES, DEFAULT_DATABASE, type DatabaseState } from './defaultData.ts';
import type { Category, DeliveryZone, PickupLocation, Product, ThemePreset } from '../src/types/store.ts';

const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const DATA_DIR = IS_SERVERLESS ? path.resolve('/tmp', 'data') : path.resolve(process.cwd(), 'data');
const DB_PATH = path.resolve(DATA_DIR, 'store.json');
const ROOT_SEED_PATH = path.resolve(process.cwd(), 'data/store.json');

let state: DatabaseState | null = null;

function ensureDir() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  } catch {
    // Read-only filesystem fallback
  }
}

function cloneDefault(): DatabaseState {
  return JSON.parse(JSON.stringify(DEFAULT_DATABASE)) as DatabaseState;
}

export function loadDb(): DatabaseState {
  if (state) return state;
  ensureDir();
  const fileToRead = fs.existsSync(DB_PATH) ? DB_PATH : fs.existsSync(ROOT_SEED_PATH) ? ROOT_SEED_PATH : null;
  if (fileToRead) {
    try {
      const raw = fs.readFileSync(fileToRead, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DatabaseState>;
      const fallback = cloneDefault();

      const customThemes = (parsed.themes || [])
        .filter((t) => !t.isBuiltIn)
        .map((t) => ({
          ...t,
          nameEn: t.nameEn || t.name,
          glowIntensity: t.glowIntensity || 'subtle',
          tokens: {
            ...t.tokens,
            accentSecondary: t.tokens.accentSecondary || t.tokens.accent,
          },
        }));

      const mergedThemes: ThemePreset[] = [...BUILTIN_THEMES, ...customThemes];

      const rawSettings = parsed.settings || ({} as Partial<DatabaseState['settings']>);
      const activeThemeExists = mergedThemes.some((t) => t.id === rawSettings.activeThemeId);
      const prevVersion = rawSettings.catalogVersion || 1;
      const needsCatalogUpgrade = prevVersion < (fallback.settings.catalogVersion || 3);
      const needsCopyUpgrade = !rawSettings.updatedAt && prevVersion < 6;

      // Enrich categories/products/zones on catalog upgrade while preserving admin custom items
      const fallbackCatMap = new Map(fallback.categories.map((c) => [c.id, c]));
      const categories: Category[] = (
        !needsCatalogUpgrade && Array.isArray(parsed.categories) && parsed.categories.length > 0
          ? parsed.categories
          : fallback.categories
      ).map((c) => ({
        ...c,
        nameEn: c.nameEn || fallbackCatMap.get(c.id)?.nameEn || c.name,
      }));

      const removedLegacyIds = new Set([
        'prod-2098',
        'prod-2131',
        'prod-2139',
        'prod-2156',
        'prod-2157',
        'prod-2264',
        'prod-2419',
        'prod-3655',
        'prod-3677',
      ]);

      const fallbackProdMap = new Map(fallback.products.map((p) => [p.id, p]));
      const customAdminProducts: Product[] =
        needsCatalogUpgrade && Array.isArray(parsed.products)
          ? parsed.products.filter((p) => !fallbackProdMap.has(p.id) && !removedLegacyIds.has(p.id))
          : [];
      const baseProducts: Product[] = (
        !needsCatalogUpgrade && Array.isArray(parsed.products)
          ? parsed.products
          : [...customAdminProducts, ...fallback.products]
      ).filter((p) => !removedLegacyIds.has(p.id));

      const products: Product[] = baseProducts.map((p) => {
        const fb = fallbackProdMap.get(p.id);
        return {
          ...p,
          brand: p.brand ?? fb?.brand,
          brandEn: p.brandEn ?? fb?.brandEn,
          nameEn: p.nameEn || fb?.nameEn || p.name,
          unitEn: p.unitEn || fb?.unitEn || p.unit,
          badgeEn: p.badgeEn || fb?.badgeEn || p.badge,
          descriptionEn: p.descriptionEn || fb?.descriptionEn || p.description,
        };
      });

      const fallbackZoneMap = new Map(fallback.deliveryZones.map((z) => [z.id, z]));
      const deliveryZones: DeliveryZone[] = (
        Array.isArray(parsed.deliveryZones)
          ? parsed.deliveryZones
          : fallback.deliveryZones
      ).map((z) => {
        const fb = fallbackZoneMap.get(z.id);
        return {
          ...z,
          nameEn: z.nameEn || fb?.nameEn || z.name,
          etaEn: z.etaEn || fb?.etaEn || z.eta,
        };
      });

      const fallbackPickupMap = new Map(fallback.pickupLocations.map((p) => [p.id, p]));
      const pickupLocations: PickupLocation[] = (
        Array.isArray(parsed.pickupLocations)
          ? parsed.pickupLocations
          : fallback.pickupLocations
      ).map((p) => {
        const fb = fallbackPickupMap.get(p.id);
        return {
          ...p,
          nameEn: p.nameEn || fb?.nameEn || p.name,
          addressEn: p.addressEn || fb?.addressEn || p.address,
          hours: p.hours || fb?.hours || 'يومياً 9 ص - 12 م',
          hoursEn: p.hoursEn || fb?.hoursEn || p.hours || 'Daily 9 AM - 12 AM',
        };
      });

      const legacyHero =
        !rawSettings.heroImage ||
        rawSettings.heroImage.startsWith('/src/assets/') ||
        rawSettings.heroImage.includes('SPAR_varehandel_hyller');
      const upgradedHeroImage =
        needsCopyUpgrade && legacyHero
          ? fallback.settings.heroImage
          : rawSettings.heroImage ?? fallback.settings.heroImage;

      const refreshCatalogCountCopy = needsCatalogUpgrade && (rawSettings.announcementText?.includes('4314') || !rawSettings.announcementText);
      const refreshHeroSubCopy = needsCatalogUpgrade && (rawSettings.heroSubheadline?.includes('4314') || !rawSettings.heroSubheadline);

      const isLegacyBrand =
        !rawSettings.storeName ||
        ['تيصما عبده', 'TeSma Abdo', 'by 3bdo', 'زست ماركت', 'Zest Market'].includes(rawSettings.storeName);

      state = {
        settings: {
          ...fallback.settings,
          ...rawSettings,
          ...(isLegacyBrand
            ? {
                storeName: fallback.settings.storeName,
                storeNameEn: fallback.settings.storeNameEn,
                footerNote: fallback.settings.footerNote,
                footerNoteEn: fallback.settings.footerNoteEn,
              }
            : {}),
          heroImage: upgradedHeroImage,
          announcementText: needsCopyUpgrade || refreshCatalogCountCopy ? fallback.settings.announcementText : (rawSettings.announcementText ?? fallback.settings.announcementText),
          announcementTextEn: needsCopyUpgrade || refreshCatalogCountCopy ? fallback.settings.announcementTextEn : (rawSettings.announcementTextEn ?? fallback.settings.announcementTextEn),
          heroHeadline: needsCopyUpgrade ? fallback.settings.heroHeadline : (rawSettings.heroHeadline || fallback.settings.heroHeadline),
          heroHeadlineEn: needsCopyUpgrade ? fallback.settings.heroHeadlineEn : (rawSettings.heroHeadlineEn || fallback.settings.heroHeadlineEn),
          heroSubheadline: needsCopyUpgrade || refreshHeroSubCopy ? fallback.settings.heroSubheadline : (rawSettings.heroSubheadline || fallback.settings.heroSubheadline),
          heroSubheadlineEn: needsCopyUpgrade || refreshHeroSubCopy ? fallback.settings.heroSubheadlineEn : (rawSettings.heroSubheadlineEn || fallback.settings.heroSubheadlineEn),
          catalogVersion: fallback.settings.catalogVersion,
          activeThemeId: activeThemeExists ? (rawSettings.activeThemeId as string) : fallback.settings.activeThemeId,
        },
        themes: mergedThemes,
        categories,
        products,
        deliveryZones,
        pickupLocations,
        promoCodes: Array.isArray(parsed.promoCodes) ? parsed.promoCodes : fallback.promoCodes,
        orders: Array.isArray(parsed.orders) ? parsed.orders : fallback.orders,
        adminCredential: parsed.adminCredential ?? fallback.adminCredential ?? null,
        orderCounter: typeof parsed.orderCounter === 'number' ? parsed.orderCounter : fallback.orderCounter,
      };
      if (needsCatalogUpgrade || (Array.isArray(parsed.products) && products.length !== parsed.products.length)) {
        saveDb(state);
      }
      return state;
    } catch {
      state = cloneDefault();
      saveDb(state);
      return state;
    }
  }
  state = cloneDefault();
  saveDb(state);
  return state;
}

export function saveDb(next: DatabaseState): void {
  const stamped: DatabaseState = {
    ...next,
    settings: {
      ...next.settings,
      updatedAt: Date.now(),
    },
  };
  state = stamped;
  try {
    ensureDir();
    const tmpPath = path.resolve(DATA_DIR, `store.${process.pid}.${Date.now()}.tmp`);
    fs.writeFileSync(tmpPath, JSON.stringify(stamped, null, 2), 'utf8');
    fs.renameSync(tmpPath, DB_PATH);
  } catch (err) {
    // In read-only serverless lambdas, mutations are preserved in memory
    console.warn('Filesystem write notice (state maintained in memory):', err);
  }
}

// --- Password & Session Security ---

function getSessionSecret(): string {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  // Stable HMAC seed derived from environment or repo constants so all serverless lambdas share the key
  const seed = `${process.env.ADMIN_PASSCODE || ''}:${process.env.GEMINI_API_KEY || ''}:zest-market-admin-session-salt-2025`;
  return crypto.createHash('sha256').update(seed).digest('hex');
}

export function hashPasscode(passcode: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return { salt, hash };
}

export function verifyScryptPasscode(passcode: string, cred: { salt: string; hash: string }): boolean {
  try {
    const derived = crypto.scryptSync(passcode, cred.salt, 64);
    const stored = Buffer.from(cred.hash, 'hex');
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}

export function verifyEnvPasscode(passcode: string, envPasscode: string): boolean {
  const a = crypto.createHash('sha256').update(passcode).digest();
  const b = crypto.createHash('sha256').update(envPasscode).digest();
  return crypto.timingSafeEqual(a, b);
}

export function getAdminAuthStatus(): { envConfigured: boolean; needsSetup: boolean } {
  const envPass = (process.env.ADMIN_PASSCODE || '').trim();
  if (envPass.length > 0) {
    return { envConfigured: true, needsSetup: false };
  }
  const db = loadDb();
  return {
    envConfigured: false,
    needsSetup: !db.adminCredential,
  };
}

export function verifyAdminPasscode(input: string): boolean {
  const cleanInput = (input || '').trim();
  if (!cleanInput) return false;

  // 1. Environment variable override (highest priority)
  const envPass = (process.env.ADMIN_PASSCODE || '').trim();
  if (envPass.length > 0) {
    return verifyEnvPasscode(cleanInput, envPass);
  }

  // 2. Database credential (hashed with salted scrypt)
  const db = loadDb();
  if (!db.adminCredential) return false;
  return verifyScryptPasscode(cleanInput, db.adminCredential);
}

const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

/**
 * Creates a stateless, tamper-proof admin session token.
 * Format: `${tokenId}.${expiresAt}.${signature}`
 * Can be validated by any serverless instance without shared memory.
 */
export function createAdminSession(): string {
  const tokenId = crypto.randomBytes(16).toString('hex');
  const expStr = String(Date.now() + SESSION_TTL_MS);
  const data = `${tokenId}.${expStr}`;
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(data).digest('hex');
  return `${data}.${sig}`;
}

export function verifyAdminSession(token: string | undefined): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [tokenId, expStr, sig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now()) {
    return false;
  }
  const data = `${tokenId}.${expStr}`;
  const expected = crypto.createHmac('sha256', getSessionSecret()).update(data).digest('hex');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }
  return true;
}

export function revokeAdminSession(_token: string | undefined): void {
  // Stateless token expires automatically via exp timestamp
}

// --- Validation & Sanitization ---

const SAFE_IMAGE_RE =
  /^(https?:\/\/[^\s"'<>]+|\/(?:src\/)?assets\/[a-zA-Z0-9_./-]+|\/uploads\/[a-zA-Z0-9_.-]+|(svg|logo):\/\/[a-zA-Z0-9-]+|data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+)$/;

const SAFE_MEDIA_RE =
  /^(https?:\/\/[^\s"'<>]+|\/(?:src\/)?assets\/[a-zA-Z0-9_./-]+|\/uploads\/[a-zA-Z0-9_.-]+|(svg|logo):\/\/[a-zA-Z0-9-]+|data:(image\/(png|jpeg|jpg|webp|gif)|video\/(mp4|webm|quicktime|ogg));base64,[A-Za-z0-9+/=]+)$/;

export function isValidImageSrc(value: string): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 2_000_000) return false;
  return SAFE_IMAGE_RE.test(trimmed);
}

export function isValidHeroMedia(value: string): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length === 0) return true;
  if (trimmed.length > 4_000_000) return false;
  return SAFE_MEDIA_RE.test(trimmed);
}

export function isValidHexColor(value: string): boolean {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

export function sanitizeText(value: unknown, maxLen = 200): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}
