import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  onSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { signInWithPopup, signOut } from 'firebase/auth';
import { BUILTIN_THEMES, DEFAULT_DATABASE } from '../../server/defaultData';
import { auth, db, googleProvider, handleFirestoreError, OperationType, stripUndefined } from '../lib/firebase';
import type {
  AdminDashboardPayload,
  AppLang,
  Category,
  DeliveryZone,
  FulfillmentType,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  PickupLocation,
  Product,
  PromoCode,
  PublicStorePayload,
  StoreSettings,
  ThemePreset,
} from '../types/store';
import { pickText } from '../utils/i18n';

const SETTINGS_ALLOWED_KEYS = [
  'storeName',
  'storeNameEn',
  'storeLogo',
  'defaultLang',
  'announcementText',
  'announcementTextEn',
  'showAnnouncement',
  'heroKicker',
  'heroKickerEn',
  'heroHeadline',
  'heroHeadlineEn',
  'heroSubheadline',
  'heroSubheadlineEn',
  'heroCtaLabel',
  'heroCtaLabelEn',
  'heroImage',
  'whatsappNumber',
  'currency',
  'currencyEn',
  'deliveryTimeEstimate',
  'deliveryTimeEstimateEn',
  'freeDeliveryThreshold',
  'isStoreOpen',
  'instagramHandle',
  'tiktokHandle',
  'footerNote',
  'footerNoteEn',
  'activeThemeId',
  'catalogVersion',
  'updatedAt',
  'catalogCleared',
  'deletedProductIds',
  'zonesConfigured',
  'pickupConfigured',
  'promosConfigured',
  'uiTextAr',
  'uiTextEn',
] as const;

function sanitizeSettings(settings: StoreSettings): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const key of SETTINGS_ALLOWED_KEYS) {
    const val = settings[key];
    if (val !== undefined) {
      clean[key] = val;
    }
  }
  return clean;
}

function sanitizeTheme(theme: ThemePreset): Record<string, unknown> {
  return stripUndefined({
    id: theme.id,
    name: theme.name,
    nameEn: theme.nameEn,
    subtitle: theme.subtitle,
    isBuiltIn: theme.isBuiltIn,
    layoutMode: theme.layoutMode,
    radiusStyle: theme.radiusStyle,
    glowIntensity: theme.glowIntensity,
    tokens: theme.tokens,
  });
}

function sanitizeCategory(cat: Category): Record<string, unknown> {
  return {
    id: cat.id,
    name: cat.name,
    nameEn: cat.nameEn,
    sortOrder: Number(cat.sortOrder) || 0,
  };
}

function sanitizeProduct(product: Product): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    id: product.id,
    name: product.name.slice(0, 100),
    nameEn: (product.nameEn || product.name).slice(0, 100),
    categoryId: product.categoryId,
    price: Number(product.price),
    unit: product.unit.slice(0, 40),
    unitEn: (product.unitEn || product.unit).slice(0, 40),
    stock: Number(product.stock) || 0,
    description: (product.description || '').slice(0, 400),
    descriptionEn: (product.descriptionEn || product.description || '').slice(0, 400),
    image: product.image,
    featured: Boolean(product.featured),
    inStock: Boolean(product.inStock),
    createdAt: product.createdAt || new Date().toISOString(),
    updatedAt: typeof product.updatedAt === 'number' ? product.updatedAt : Date.now(),
  };
  if (product.brand && product.brand.trim()) {
    payload.brand = product.brand.trim().slice(0, 50);
  }
  if (product.brandEn && product.brandEn.trim()) {
    payload.brandEn = product.brandEn.trim().slice(0, 50);
  }
  if (typeof product.oldPrice === 'number' && product.oldPrice > 0) {
    payload.oldPrice = product.oldPrice;
  }
  if (product.badge && product.badge.trim()) {
    payload.badge = product.badge.trim().slice(0, 30);
  }
  if (product.badgeEn && product.badgeEn.trim()) {
    payload.badgeEn = product.badgeEn.trim().slice(0, 30);
  }
  return payload;
}

function sanitizeZone(zone: DeliveryZone): Record<string, unknown> {
  return stripUndefined({
    id: zone.id,
    name: zone.name,
    nameEn: zone.nameEn || zone.name,
    fee: Number(zone.fee) || 0,
    eta: zone.eta || '30 دقيقة',
    etaEn: zone.etaEn || zone.eta || '30 mins',
  });
}

function sanitizePickupLocation(loc: PickupLocation): Record<string, unknown> {
  return stripUndefined({
    id: loc.id,
    name: loc.name.slice(0, 80),
    nameEn: (loc.nameEn || loc.name).slice(0, 80),
    address: loc.address.slice(0, 200),
    addressEn: (loc.addressEn || loc.address).slice(0, 200),
    hours: (loc.hours || 'يومياً 9 ص - 12 م').slice(0, 60),
    hoursEn: (loc.hoursEn || loc.hours || 'Daily 9 AM - 12 AM').slice(0, 60),
  });
}

function sanitizePromo(promo: PromoCode): Record<string, unknown> {
  return {
    id: promo.id,
    code: promo.code.toUpperCase(),
    type: promo.type,
    value: Number(promo.value),
    minOrder: Number(promo.minOrder) || 0,
    active: Boolean(promo.active),
    publicVisible: promo.publicVisible !== false,
  };
}

function isPublicPromo(promo: PromoCode): boolean {
  return Boolean(promo.active && promo.publicVisible !== false);
}

function buildBaselinePayload(): PublicStorePayload {
  const settings = DEFAULT_DATABASE.settings;
  const themes = BUILTIN_THEMES;
  const activeTheme = themes.find((t) => t.id === settings.activeThemeId) || themes[0];
  return {
    settings,
    activeTheme,
    themes,
    categories: DEFAULT_DATABASE.categories,
    products: DEFAULT_DATABASE.products,
    deliveryZones: DEFAULT_DATABASE.deliveryZones,
    pickupLocations: DEFAULT_DATABASE.pickupLocations,
    promoCodes: DEFAULT_DATABASE.promoCodes.filter(isPublicPromo),
  };
}

function parseFirestoreOrder(raw: Record<string, unknown>, id: string): Order {
  const createdRaw = raw.createdAt;
  let createdAt = new Date().toISOString();
  if (createdRaw instanceof Timestamp) {
    createdAt = createdRaw.toDate().toISOString();
  } else if (typeof createdRaw === 'string') {
    createdAt = createdRaw;
  }
  return {
    id: (raw.id as string) || id,
    orderNumber: String(raw.orderNumber || 'ORD-0000'),
    customerName: String(raw.customerName || ''),
    customerPhone: String(raw.customerPhone || ''),
    fulfillmentType: raw.fulfillmentType === 'pickup' ? 'pickup' : 'delivery',
    pickupLocationId: typeof raw.pickupLocationId === 'string' ? raw.pickupLocationId : undefined,
    pickupLocationName: typeof raw.pickupLocationName === 'string' ? raw.pickupLocationName : undefined,
    zoneId: String(raw.zoneId || ''),
    zoneName: String(raw.zoneName || ''),
    address: String(raw.address || ''),
    notes: String(raw.notes || ''),
    paymentMethod: (raw.paymentMethod as PaymentMethod) || 'cash',
    items: Array.isArray(raw.items) ? (raw.items as OrderItem[]) : [],
    subtotal: Number(raw.subtotal) || 0,
    deliveryFee: Number(raw.deliveryFee) || 0,
    discount: Number(raw.discount) || 0,
    promoCode: typeof raw.promoCode === 'string' ? raw.promoCode : undefined,
    total: Number(raw.total) || 0,
    status: (raw.status as OrderStatus) || 'pending',
    createdAt,
  };
}

const LOCAL_DELTA_KEY = 'zest_store_delta_v1';

interface LocalStoreDelta {
  updatedAt: number;
  settings?: StoreSettings;
  themes?: ThemePreset[];
  categories?: Category[];
  deliveryZones?: DeliveryZone[];
  pickupLocations?: PickupLocation[];
  promoCodes?: PromoCode[];
  clearedAllProducts?: boolean;
  upsertedProducts?: Product[];
  deletedProductIds?: string[];
}

function readLocalDelta(): LocalStoreDelta | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(LOCAL_DELTA_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalStoreDelta;
    if (!parsed || typeof parsed.updatedAt !== 'number') return null;
    const minCatalogVersion = DEFAULT_DATABASE.settings.catalogVersion || 8;
    const legacyNames = ['تيصما عبده', 'TeSma Abdo', 'by 3bdo', 'Zest Market', 'زست ماركت'];
    if (
      (parsed.settings?.catalogVersion || 1) < minCatalogVersion ||
      (parsed.settings?.storeName && legacyNames.includes(parsed.settings.storeName))
    ) {
      window.localStorage.removeItem(LOCAL_DELTA_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function applyDeltaToStorePayload(
  base: PublicStorePayload,
  delta: LocalStoreDelta | null
): PublicStorePayload {
  if (!delta) return base;
  const rawSettings = delta.settings ? { ...base.settings, ...delta.settings } : base.settings;
  const legacyNames = ['تيصما عبده', 'TeSma Abdo', 'by 3bdo', 'زست ماركت', 'Zest Market'];
  const isLegacy =
    !rawSettings.storeName ||
    legacyNames.includes(rawSettings.storeName) ||
    (rawSettings.storeNameEn && legacyNames.includes(rawSettings.storeNameEn));
  const settings = isLegacy
    ? {
        ...rawSettings,
        storeName: DEFAULT_DATABASE.settings.storeName,
        storeNameEn: DEFAULT_DATABASE.settings.storeNameEn,
        footerNote: DEFAULT_DATABASE.settings.footerNote,
        footerNoteEn: DEFAULT_DATABASE.settings.footerNoteEn,
      }
    : rawSettings;
  const themes = delta.themes && delta.themes.length > 0 ? delta.themes : base.themes;
  const categories =
    delta.categories && delta.categories.length > 0
      ? [...delta.categories].sort((a, b) => a.sortOrder - b.sortOrder)
      : base.categories;
  const deliveryZones = Array.isArray(delta.deliveryZones) ? delta.deliveryZones : base.deliveryZones;
  const pickupLocations = Array.isArray(delta.pickupLocations) ? delta.pickupLocations : base.pickupLocations;
  const promoCodes = Array.isArray(delta.promoCodes)
    ? delta.promoCodes.filter(isPublicPromo)
    : base.promoCodes;

  let products = delta.clearedAllProducts ? [] : [...base.products];
  if (delta.deletedProductIds && delta.deletedProductIds.length > 0) {
    const delSet = new Set(delta.deletedProductIds);
    products = products.filter((p) => !delSet.has(p.id));
  }
  if (delta.upsertedProducts && delta.upsertedProducts.length > 0) {
    const upsertMap = new Map(delta.upsertedProducts.map((p) => [p.id, p]));
    const existingIds = new Set(products.map((p) => p.id));
    products = products.map((p) => upsertMap.get(p.id) || p);
    const added = delta.upsertedProducts.filter((p) => !existingIds.has(p.id));
    if (added.length > 0) {
      products = [...added, ...products];
    }
  }

  const activeTheme =
    themes.find((t) => t.id === settings.activeThemeId) || themes[0] || BUILTIN_THEMES[0];

  return {
    settings,
    activeTheme,
    themes,
    categories,
    products,
    deliveryZones,
    pickupLocations,
    promoCodes,
  };
}

function saveRemoteSnapshotToLocalDelta(
  payload: PublicStorePayload,
  modifiedCloudProducts?: Product[],
  deletedIds?: string[],
  clearedAll?: boolean
): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const prev = readLocalDelta();
    const snapshotUpdatedAt = Math.max(payload.settings.updatedAt || 0, prev?.updatedAt || 0);
    const delta: LocalStoreDelta = {
      updatedAt: snapshotUpdatedAt,
      settings: payload.settings,
      themes: payload.themes,
      categories: payload.categories,
      deliveryZones: payload.deliveryZones,
      pickupLocations: payload.pickupLocations,
      promoCodes: payload.promoCodes,
      clearedAllProducts: clearedAll ?? Boolean(payload.settings.catalogCleared),
      upsertedProducts:
        modifiedCloudProducts && modifiedCloudProducts.length > 0
          ? modifiedCloudProducts.slice(0, 250)
          : prev?.upsertedProducts || [],
      deletedProductIds:
        deletedIds ?? payload.settings.deletedProductIds ?? prev?.deletedProductIds ?? [],
    };
    window.localStorage.setItem(LOCAL_DELTA_KEY, JSON.stringify(delta));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function persistLocalStoreDelta(next: PublicStorePayload, productAction?: {
  upsert?: Product;
  bulkUpsert?: Product[];
  deleteId?: string;
  clearAll?: boolean;
  restoreAll?: boolean;
}): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const prev = readLocalDelta();
    let clearedAllProducts = prev?.clearedAllProducts || false;
    let upsertedProducts = prev?.upsertedProducts ? [...prev.upsertedProducts] : [];
    let deletedProductIds = prev?.deletedProductIds ? [...prev.deletedProductIds] : [];

    if (productAction?.restoreAll) {
      clearedAllProducts = false;
      upsertedProducts = [];
      deletedProductIds = [];
    } else if (productAction?.clearAll) {
      clearedAllProducts = true;
      upsertedProducts = [];
      deletedProductIds = [];
    } else if (productAction?.deleteId) {
      upsertedProducts = upsertedProducts.filter((p) => p.id !== productAction.deleteId);
      if (!deletedProductIds.includes(productAction.deleteId)) {
        deletedProductIds.push(productAction.deleteId);
      }
    } else if (productAction?.bulkUpsert && productAction.bulkUpsert.length > 0) {
      const incomingIds = new Set(productAction.bulkUpsert.map((p) => p.id));
      deletedProductIds = deletedProductIds.filter((id) => !incomingIds.has(id));
      const existingRemaining = upsertedProducts.filter((p) => !incomingIds.has(p.id));
      upsertedProducts = [...productAction.bulkUpsert, ...existingRemaining].slice(0, 250);
    } else if (productAction?.upsert) {
      const target = productAction.upsert;
      deletedProductIds = deletedProductIds.filter((id) => id !== target.id);
      const idx = upsertedProducts.findIndex((p) => p.id === target.id);
      if (idx >= 0) {
        upsertedProducts[idx] = target;
      } else {
        upsertedProducts = [target, ...upsertedProducts].slice(0, 250);
      }
    }

    const monotonicUpdatedAt = Math.max(
      Date.now(),
      next.settings.updatedAt || 0,
      (prev?.updatedAt || 0) + 1
    );

    const stampedSettings: StoreSettings = {
      ...next.settings,
      updatedAt: monotonicUpdatedAt,
      catalogCleared: clearedAllProducts,
      deletedProductIds: deletedProductIds.slice(-450),
    };

    const delta: LocalStoreDelta = {
      updatedAt: monotonicUpdatedAt,
      settings: stampedSettings,
      themes: next.themes,
      categories: next.categories,
      deliveryZones: next.deliveryZones,
      pickupLocations: next.pickupLocations,
      promoCodes: next.promoCodes,
      clearedAllProducts,
      upsertedProducts,
      deletedProductIds,
    };
    window.localStorage.setItem(LOCAL_DELTA_KEY, JSON.stringify(delta));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function readHydratedInitialStore(): PublicStorePayload {
  const baseline = buildBaselinePayload();
  return applyDeltaToStorePayload(baseline, readLocalDelta());
}

interface CloudOverridesResult {
  updatedAt: number;
  settings: StoreSettings;
  themes: ThemePreset[];
  categories: Category[];
  deliveryZones: DeliveryZone[];
  pickupLocations: PickupLocation[];
  promoCodes: PromoCode[];
  modifiedProducts: Product[];
}

async function fetchPublicCloudOverrides(): Promise<CloudOverridesResult | null> {
  try {
    let configSnap;
    try {
      configSnap = await getDocFromServer(doc(db, 'storeConfig', 'main'));
    } catch {
      configSnap = await getDoc(doc(db, 'storeConfig', 'main'));
    }
    if (!configSnap.exists()) return null;

    const rawCfg = configSnap.data() as Partial<StoreSettings>;
    const updatedAt = typeof rawCfg.updatedAt === 'number' ? rawCfg.updatedAt : 0;
    if (updatedAt <= 0) {
      return null;
    }

    const [themesSnap, catsSnap, zonesSnap, pickupsSnap, promosSnap, modProdsSnap] = await Promise.all([
      getDocs(collection(db, 'themes')).catch(() => null),
      getDocs(collection(db, 'categories')).catch(() => null),
      getDocs(collection(db, 'deliveryZones')).catch(() => null),
      getDocs(collection(db, 'pickupLocations')).catch(() => null),
      getDocs(query(collection(db, 'promoCodes'), where('active', '==', true))).catch(() => null),
      getDocs(query(collection(db, 'products'), where('updatedAt', '>', 0))).catch(() => null),
    ]);

    const targetCatalogVersion = DEFAULT_DATABASE.settings.catalogVersion || 8;
    const cloudCatalogOutdated = (rawCfg.catalogVersion || 1) < targetCatalogVersion;
    const legacyHero =
      !rawCfg.heroImage ||
      rawCfg.heroImage.startsWith('/src/assets/') ||
      rawCfg.heroImage.includes('SPAR_varehandel_hyller');
    const legacyNames = ['تيصما عبده', 'TeSma Abdo', 'by 3bdo', 'زست ماركت', 'Zest Market'];
    const isLegacyBrand =
      !rawCfg.storeName ||
      legacyNames.includes(rawCfg.storeName) ||
      (rawCfg.storeNameEn && legacyNames.includes(rawCfg.storeNameEn));

    const settings: StoreSettings = {
      ...DEFAULT_DATABASE.settings,
      ...rawCfg,
      ...(isLegacyBrand
        ? {
            storeName: DEFAULT_DATABASE.settings.storeName,
            storeNameEn: DEFAULT_DATABASE.settings.storeNameEn,
            footerNote: DEFAULT_DATABASE.settings.footerNote,
            footerNoteEn: DEFAULT_DATABASE.settings.footerNoteEn,
          }
        : {}),
      ...(cloudCatalogOutdated
        ? {
            heroImage: legacyHero ? DEFAULT_DATABASE.settings.heroImage : rawCfg.heroImage || '',
            announcementText: DEFAULT_DATABASE.settings.announcementText,
            announcementTextEn: DEFAULT_DATABASE.settings.announcementTextEn,
            heroHeadline: DEFAULT_DATABASE.settings.heroHeadline,
            heroHeadlineEn: DEFAULT_DATABASE.settings.heroHeadlineEn,
            heroSubheadline: DEFAULT_DATABASE.settings.heroSubheadline,
            heroSubheadlineEn: DEFAULT_DATABASE.settings.heroSubheadlineEn,
            catalogVersion: targetCatalogVersion,
          }
        : {}),
    };

    let themes: ThemePreset[] = BUILTIN_THEMES;
    if (themesSnap && !themesSnap.empty) {
      const cloudThemes = themesSnap.docs.map((d) => d.data() as ThemePreset);
      const customIds = new Set(cloudThemes.map((t) => t.id));
      themes = [...cloudThemes, ...BUILTIN_THEMES.filter((b) => !customIds.has(b.id))];
    }

    const categories: Category[] =
      !cloudCatalogOutdated && catsSnap && !catsSnap.empty
        ? catsSnap.docs.map((d) => d.data() as Category).sort((a, b) => a.sortOrder - b.sortOrder)
        : DEFAULT_DATABASE.categories;

    const deliveryZones: DeliveryZone[] =
      !cloudCatalogOutdated && zonesSnap && (!zonesSnap.empty || rawCfg.zonesConfigured)
        ? zonesSnap.docs.map((d) => d.data() as DeliveryZone)
        : DEFAULT_DATABASE.deliveryZones;

    const pickupLocations: PickupLocation[] =
      !cloudCatalogOutdated && pickupsSnap && (!pickupsSnap.empty || rawCfg.pickupConfigured)
        ? pickupsSnap.docs.map((d) => d.data() as PickupLocation)
        : DEFAULT_DATABASE.pickupLocations;

    const promoCodes: PromoCode[] =
      !cloudCatalogOutdated && promosSnap && (!promosSnap.empty || rawCfg.promosConfigured)
        ? promosSnap.docs.map((d) => d.data() as PromoCode).filter(isPublicPromo)
        : DEFAULT_DATABASE.promoCodes.filter(isPublicPromo);

    const rawModifiedProducts: Product[] = modProdsSnap
      ? modProdsSnap.docs.map((d) => d.data() as Product)
      : [];
    const defaultIds = new Set(DEFAULT_DATABASE.products.map((p) => p.id));
    const modifiedProducts: Product[] = cloudCatalogOutdated
      ? rawModifiedProducts.filter((p) => !defaultIds.has(p.id))
      : rawModifiedProducts;

    return {
      updatedAt: cloudCatalogOutdated ? Math.max(updatedAt, DEFAULT_DATABASE.settings.updatedAt || 0) : updatedAt,
      settings,
      themes,
      categories,
      deliveryZones,
      pickupLocations,
      promoCodes,
      modifiedProducts,
    };
  } catch {
    return null;
  }
}

export function subscribeToPublicStore(
  onData: (payload: PublicStorePayload) => void,
  onError: (err: Error) => void
): Unsubscribe {
  let active = true;
  let unsubFirestore: (() => void) | null = null;
  let settings: StoreSettings = DEFAULT_DATABASE.settings;
  let themes: ThemePreset[] = BUILTIN_THEMES;
  let categories: Category[] = DEFAULT_DATABASE.categories;
  let products: Product[] = DEFAULT_DATABASE.products;
  let deliveryZones: DeliveryZone[] = DEFAULT_DATABASE.deliveryZones;
  let pickupLocations: PickupLocation[] = DEFAULT_DATABASE.pickupLocations;
  let promoCodes: PromoCode[] = DEFAULT_DATABASE.promoCodes.filter(isPublicPromo);

  const emit = () => {
    if (!active) return;
    const activeTheme =
      themes.find((t) => t.id === settings.activeThemeId) || themes[0] || BUILTIN_THEMES[0];
    onData({
      settings,
      activeTheme,
      themes: themes.length > 0 ? themes : BUILTIN_THEMES,
      categories: [...categories].sort((a, b) => a.sortOrder - b.sortOrder),
      products,
      deliveryZones,
      pickupLocations,
      promoCodes,
    });
  };

  // 1. Immediate 0ms render from baseline + saved local delta
  const initial = readHydratedInitialStore();
  settings = initial.settings;
  themes = initial.themes;
  categories = initial.categories;
  products = initial.products;
  deliveryZones = initial.deliveryZones;
  pickupLocations = initial.pickupLocations;
  promoCodes = initial.promoCodes || DEFAULT_DATABASE.promoCodes.filter(isPublicPromo);
  emit();

  const startFirestoreFallback = () => {
    if (!active || unsubFirestore) return;
    let cloudSeeded = false;
    let cloudCatalogOutdated = false;
    const targetCatalogVersion = DEFAULT_DATABASE.settings.catalogVersion || 8;

    const reportError = (err: unknown, path: string) => {
      try {
        handleFirestoreError(err, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    };

    const unsubSettings = onSnapshot(
      doc(db, 'storeConfig', 'main'),
      (snap) => {
        if (snap.exists()) {
          cloudSeeded = true;
          const cloudCfg = snap.data() as Partial<StoreSettings>;
          cloudCatalogOutdated = (cloudCfg.catalogVersion || 1) < targetCatalogVersion;
          const legacyHero =
            !cloudCfg.heroImage ||
            cloudCfg.heroImage.startsWith('/src/assets/') ||
            cloudCfg.heroImage.includes('SPAR_varehandel_hyller');
          const legacyNames = ['تيصما عبده', 'TeSma Abdo', 'by 3bdo', 'زست ماركت', 'Zest Market'];
          const isLegacyBrand =
            !cloudCfg.storeName ||
            legacyNames.includes(cloudCfg.storeName) ||
            (cloudCfg.storeNameEn && legacyNames.includes(cloudCfg.storeNameEn));
          settings = {
            ...DEFAULT_DATABASE.settings,
            ...cloudCfg,
            ...(isLegacyBrand
              ? {
                  storeName: DEFAULT_DATABASE.settings.storeName,
                  storeNameEn: DEFAULT_DATABASE.settings.storeNameEn,
                  footerNote: DEFAULT_DATABASE.settings.footerNote,
                  footerNoteEn: DEFAULT_DATABASE.settings.footerNoteEn,
                }
              : {}),
            ...(cloudCatalogOutdated
              ? {
                  heroImage: legacyHero ? DEFAULT_DATABASE.settings.heroImage : cloudCfg.heroImage || '',
                  announcementText: DEFAULT_DATABASE.settings.announcementText,
                  announcementTextEn: DEFAULT_DATABASE.settings.announcementTextEn,
                  heroHeadline: DEFAULT_DATABASE.settings.heroHeadline,
                  heroHeadlineEn: DEFAULT_DATABASE.settings.heroHeadlineEn,
                  heroSubheadline: DEFAULT_DATABASE.settings.heroSubheadline,
                  heroSubheadlineEn: DEFAULT_DATABASE.settings.heroSubheadlineEn,
                  catalogVersion: targetCatalogVersion,
                }
              : {}),
          };
          if (cloudCatalogOutdated) {
            products = DEFAULT_DATABASE.products;
          }
          emit();
        }
      },
      (err) => reportError(err, 'storeConfig/main')
    );

    const unsubThemes = onSnapshot(
      collection(db, 'themes'),
      (snap) => {
        if (!snap.empty || cloudSeeded) {
          const list = snap.docs.map((d) => d.data() as ThemePreset);
          if (list.length > 0) {
            const existingIds = new Set(list.map((t) => t.id));
            themes = [...list, ...BUILTIN_THEMES.filter((b) => !existingIds.has(b.id))];
            emit();
          }
        }
      },
      (err) => reportError(err, 'themes')
    );

    const unsubCategories = onSnapshot(
      collection(db, 'categories'),
      (snap) => {
        if (!snap.empty || cloudSeeded) {
          categories = snap.docs.map((d) => d.data() as Category);
          emit();
        }
      },
      (err) => reportError(err, 'categories')
    );

    const unsubProducts = onSnapshot(
      collection(db, 'products'),
      (snap) => {
        if (!snap.empty || cloudSeeded) {
          const cloudProds = snap.docs.map((d) => d.data() as Product);
          if (cloudCatalogOutdated) {
            const defaultIds = new Set(DEFAULT_DATABASE.products.map((p) => p.id));
            const customAdminProds = cloudProds.filter((p) => !defaultIds.has(p.id));
            products = [...customAdminProds, ...DEFAULT_DATABASE.products];
          } else {
            products = cloudProds;
          }
          emit();
        }
      },
      (err) => reportError(err, 'products')
    );

    const unsubZones = onSnapshot(
      collection(db, 'deliveryZones'),
      (snap) => {
        if (!snap.empty || cloudSeeded) {
          deliveryZones = snap.docs.map((d) => d.data() as DeliveryZone);
          emit();
        }
      },
      (err) => reportError(err, 'deliveryZones')
    );

    const unsubPickups = onSnapshot(
      collection(db, 'pickupLocations'),
      (snap) => {
        if (!snap.empty || cloudSeeded) {
          pickupLocations = snap.docs.map((d) => d.data() as PickupLocation);
          emit();
        }
      },
      (err) => reportError(err, 'pickupLocations')
    );

    const unsubPromos = onSnapshot(
      query(collection(db, 'promoCodes'), where('active', '==', true)),
      (snap) => {
        if (!snap.empty || cloudSeeded) {
          promoCodes = snap.docs.map((d) => d.data() as PromoCode).filter(isPublicPromo);
          emit();
        }
      },
      (err) => reportError(err, 'promoCodes')
    );

    unsubFirestore = () => {
      unsubSettings();
      unsubThemes();
      unsubCategories();
      unsubProducts();
      unsubZones();
      unsubPickups();
      unsubPromos();
    };
  };

  // 2. Fetch live store from backend API AND lightweight Firestore Cloud config in parallel
  const apiPromise = fetch('/api/store')
    .then((r) => (r.ok ? (r.json() as Promise<PublicStorePayload>) : null))
    .catch(() => null);
  const cloudPromise = fetchPublicCloudOverrides().catch(() => null);

  void Promise.all([apiPromise, cloudPromise]).then(([json, cloud]) => {
    if (!active) return;

    if (!json && !cloud) {
      startFirestoreFallback();
      return;
    }

    const localDelta = readLocalDelta();
    const serverUpdatedAt = json?.settings?.updatedAt || 0;
    const cloudUpdatedAt = cloud?.updatedAt || 0;
    const localUpdatedAt = localDelta?.updatedAt || 0;

    const legacyNames = ['تيصما عبده', 'TeSma Abdo', 'by 3bdo', 'زست ماركت', 'Zest Market'];
    const jsonSettings = json?.settings;
    const isLegacyServer =
      jsonSettings &&
      (!jsonSettings.storeName ||
        legacyNames.includes(jsonSettings.storeName) ||
        (jsonSettings.storeNameEn && legacyNames.includes(jsonSettings.storeNameEn)));

    const sanitizedJsonSettings: StoreSettings | undefined = jsonSettings
      ? isLegacyServer
        ? {
            ...jsonSettings,
            storeName: DEFAULT_DATABASE.settings.storeName,
            storeNameEn: DEFAULT_DATABASE.settings.storeNameEn,
            footerNote: DEFAULT_DATABASE.settings.footerNote,
            footerNoteEn: DEFAULT_DATABASE.settings.footerNoteEn,
          }
        : jsonSettings
      : undefined;

    const basePayload: PublicStorePayload =
      json && sanitizedJsonSettings
        ? {
            settings: sanitizedJsonSettings,
            activeTheme:
              json.activeTheme ||
              (json.themes || BUILTIN_THEMES).find((t) => t.id === sanitizedJsonSettings.activeThemeId) ||
              BUILTIN_THEMES[0],
            themes: json.themes?.length ? json.themes : BUILTIN_THEMES,
            categories: json.categories?.length ? json.categories : DEFAULT_DATABASE.categories,
            products: json.products || DEFAULT_DATABASE.products,
            deliveryZones: Array.isArray(json.deliveryZones)
              ? json.deliveryZones
              : DEFAULT_DATABASE.deliveryZones,
            pickupLocations: Array.isArray(json.pickupLocations)
              ? json.pickupLocations
              : DEFAULT_DATABASE.pickupLocations,
            promoCodes: Array.isArray(json.promoCodes)
              ? json.promoCodes.filter(isPublicPromo)
              : DEFAULT_DATABASE.promoCodes.filter(isPublicPromo),
          }
        : buildBaselinePayload();

    if (cloud && cloudUpdatedAt >= serverUpdatedAt && cloudUpdatedAt >= localUpdatedAt) {
      const mergedFromCloud = applyDeltaToStorePayload(basePayload, {
        updatedAt: cloudUpdatedAt,
        settings: cloud.settings,
        themes: cloud.themes,
        categories: cloud.categories,
        deliveryZones: cloud.deliveryZones,
        pickupLocations: cloud.pickupLocations,
        promoCodes: cloud.promoCodes,
        clearedAllProducts: Boolean(cloud.settings.catalogCleared),
        upsertedProducts: cloud.modifiedProducts,
        deletedProductIds: cloud.settings.deletedProductIds || [],
      });
      settings = mergedFromCloud.settings;
      themes = mergedFromCloud.themes;
      categories = mergedFromCloud.categories;
      products = mergedFromCloud.products;
      deliveryZones = mergedFromCloud.deliveryZones;
      pickupLocations = mergedFromCloud.pickupLocations;
      promoCodes = mergedFromCloud.promoCodes || [];
      saveRemoteSnapshotToLocalDelta(
        mergedFromCloud,
        cloud.modifiedProducts,
        cloud.settings.deletedProductIds || [],
        Boolean(cloud.settings.catalogCleared)
      );
      emit();
      return;
    }

    if (localDelta && localUpdatedAt > serverUpdatedAt && localUpdatedAt > cloudUpdatedAt) {
      const merged = applyDeltaToStorePayload(basePayload, localDelta);
      settings = merged.settings;
      themes = merged.themes;
      categories = merged.categories;
      products = merged.products;
      deliveryZones = merged.deliveryZones;
      pickupLocations = merged.pickupLocations;
      promoCodes = merged.promoCodes || [];
      emit();
      return;
    }

    // Server payload is newest
    settings = basePayload.settings;
    themes = basePayload.themes;
    categories = basePayload.categories;
    products = basePayload.products;
    deliveryZones = basePayload.deliveryZones;
    pickupLocations = basePayload.pickupLocations;
    promoCodes = basePayload.promoCodes || [];
    if (serverUpdatedAt > localUpdatedAt) {
      saveRemoteSnapshotToLocalDelta(basePayload);
    }
    emit();
  });

  return () => {
    active = false;
    if (unsubFirestore) unsubFirestore();
  };
}

async function commitBatchInChunks(
  ops: Array<(batch: ReturnType<typeof writeBatch>) => void>,
  errorPath: string
): Promise<void> {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    const slice = ops.slice(i, i + CHUNK_SIZE);
    for (const apply of slice) {
      apply(batch);
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, errorPath);
    }
  }
}

export async function deleteAllProductsInCloud(): Promise<void> {
  let snap;
  try {
    snap = await getDocs(collection(db, 'products'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'products');
  }
  if (snap.empty) return;
  const ops = snap.docs.map((d) => (b: ReturnType<typeof writeBatch>) => b.delete(d.ref));
  await commitBatchInChunks(ops, 'products');
}

export async function restoreRealCatalogInCloud(): Promise<void> {
  const configRef = doc(db, 'storeConfig', 'main');
  let configData: Partial<StoreSettings> | null = null;
  try {
    const configSnap = await getDoc(configRef);
    if (configSnap.exists()) {
      configData = configSnap.data() as Partial<StoreSettings>;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'storeConfig/main');
  }

  let existingProdsSnap;
  let existingCatsSnap;
  try {
    [existingProdsSnap, existingCatsSnap] = await Promise.all([
      getDocs(collection(db, 'products')),
      getDocs(collection(db, 'categories')),
    ]);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'products');
  }

  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  const newProdIds = new Set(DEFAULT_DATABASE.products.map((p) => p.id));
  const newCatIds = new Set(DEFAULT_DATABASE.categories.map((c) => c.id));

  for (const d of existingProdsSnap.docs) {
    if (!newProdIds.has(d.id)) {
      ops.push((b) => b.delete(d.ref));
    }
  }
  for (const d of existingCatsSnap.docs) {
    if (!newCatIds.has(d.id)) {
      ops.push((b) => b.delete(d.ref));
    }
  }

  for (const cat of DEFAULT_DATABASE.categories) {
    ops.push((b) => b.set(doc(db, 'categories', cat.id), sanitizeCategory(cat)));
  }
  for (const prod of DEFAULT_DATABASE.products) {
    ops.push((b) => b.set(doc(db, 'products', prod.id), sanitizeProduct(prod)));
  }

  const baseSettings = DEFAULT_DATABASE.settings;
  const legacyHero =
    typeof configData?.heroImage !== 'string' ||
    configData.heroImage.startsWith('/src/assets/') ||
    configData.heroImage.includes('SPAR_varehandel_hyller');
  const keepHeroImage = legacyHero ? baseSettings.heroImage : (configData?.heroImage ?? baseSettings.heroImage);

  const mergedSettings: StoreSettings = {
    ...baseSettings,
    ...(configData || {}),
    heroImage: keepHeroImage,
    announcementText:
      (configData?.catalogVersion || 1) < (baseSettings.catalogVersion || 6)
        ? baseSettings.announcementText
        : configData?.announcementText ?? baseSettings.announcementText,
    announcementTextEn:
      (configData?.catalogVersion || 1) < (baseSettings.catalogVersion || 6)
        ? baseSettings.announcementTextEn
        : configData?.announcementTextEn ?? baseSettings.announcementTextEn,
    heroHeadline:
      (configData?.catalogVersion || 1) < (baseSettings.catalogVersion || 6)
        ? baseSettings.heroHeadline
        : configData?.heroHeadline || baseSettings.heroHeadline,
    heroHeadlineEn:
      (configData?.catalogVersion || 1) < (baseSettings.catalogVersion || 6)
        ? baseSettings.heroHeadlineEn
        : configData?.heroHeadlineEn || baseSettings.heroHeadlineEn,
    heroSubheadline:
      (configData?.catalogVersion || 1) < (baseSettings.catalogVersion || 6)
        ? baseSettings.heroSubheadline
        : configData?.heroSubheadline || baseSettings.heroSubheadline,
    heroSubheadlineEn:
      (configData?.catalogVersion || 1) < (baseSettings.catalogVersion || 6)
        ? baseSettings.heroSubheadlineEn
        : configData?.heroSubheadlineEn || baseSettings.heroSubheadlineEn,
    catalogVersion: baseSettings.catalogVersion,
  };

  ops.push((b) => b.set(configRef, sanitizeSettings(mergedSettings)));
  await commitBatchInChunks(ops, 'products');
}

export async function seedFirestoreIfEmpty(): Promise<boolean> {
  const configRef = doc(db, 'storeConfig', 'main');
  let configSnap;
  try {
    configSnap = await getDoc(configRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'storeConfig/main');
  }

  if (configSnap.exists()) {
    const existingCfg = configSnap.data() as Partial<StoreSettings>;
    const targetVersion = DEFAULT_DATABASE.settings.catalogVersion || 3;
    if ((existingCfg.catalogVersion || 1) < targetVersion) {
      await restoreRealCatalogInCloud();
      return true;
    }
    return false;
  }

  const base = buildBaselinePayload();
  const promos = DEFAULT_DATABASE.promoCodes;

  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  ops.push((b) => b.set(configRef, sanitizeSettings(base.settings)));

  for (const theme of base.themes) {
    ops.push((b) => b.set(doc(db, 'themes', theme.id), sanitizeTheme(theme)));
  }
  for (const cat of base.categories) {
    ops.push((b) => b.set(doc(db, 'categories', cat.id), sanitizeCategory(cat)));
  }
  for (const prod of base.products) {
    ops.push((b) => b.set(doc(db, 'products', prod.id), sanitizeProduct(prod)));
  }
  for (const zone of base.deliveryZones) {
    ops.push((b) => b.set(doc(db, 'deliveryZones', zone.id), sanitizeZone(zone)));
  }
  for (const loc of base.pickupLocations) {
    ops.push((b) => b.set(doc(db, 'pickupLocations', loc.id), sanitizePickupLocation(loc)));
  }
  for (const promo of promos) {
    const codeId = promo.code.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    ops.push((b) => b.set(doc(db, 'promoCodes', codeId), sanitizePromo({ ...promo, id: codeId, code: codeId })));
  }

  await commitBatchInChunks(ops, 'storeConfig/main');

  // Seed initial sample orders if orders collection is empty (after deliveryZones exist)
  try {
    const existingOrders = await getDocs(collection(db, 'orders'));
    if (existingOrders.empty) {
      const batch2 = writeBatch(db);
      for (const ord of DEFAULT_DATABASE.orders) {
        const orderPayload: Record<string, unknown> = {
          id: ord.id,
          orderNumber: ord.orderNumber,
          customerName: ord.customerName,
          customerPhone: ord.customerPhone,
          zoneId: ord.zoneId,
          zoneName: ord.zoneName,
          address: ord.address,
          notes: ord.notes || '',
          paymentMethod: ord.paymentMethod,
          items: ord.items,
          subtotal: ord.subtotal,
          deliveryFee: ord.deliveryFee,
          discount: ord.discount,
          total: ord.total,
          status: 'pending',
          createdAt: serverTimestamp(),
        };
        if (ord.promoCode) {
          orderPayload.promoCode = ord.promoCode;
        }
        batch2.set(doc(db, 'orders', ord.id), orderPayload);
      }
      await batch2.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'orders');
  }

  return true;
}

export function subscribeToAdminCollections(
  onOrders: (orders: Order[]) => void,
  onPromos: (promos: PromoCode[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const reportError = (err: unknown, path: string) => {
    try {
      handleFirestoreError(err, OperationType.LIST, path);
    } catch (wrapped) {
      onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
    }
  };

  const unsubOrders = onSnapshot(
    query(collection(db, 'orders'), orderBy('createdAt', 'desc')),
    (snap) => {
      const list = snap.docs.map((d) =>
        parseFirestoreOrder(d.data() as Record<string, unknown>, d.id)
      );
      onOrders(list);
    },
    (err) => reportError(err, 'orders')
  );

  const unsubPromos = onSnapshot(
    collection(db, 'promoCodes'),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as PromoCode);
      onPromos(list);
    },
    (err) => reportError(err, 'promoCodes')
  );

  return () => {
    unsubOrders();
    unsubPromos();
  };
}

// --- Admin Cloud Auth & Full Sync Helpers ---

export function isCloudSyncReady(): boolean {
  return Boolean(auth.currentUser && auth.currentUser.emailVerified);
}

export async function signInCloudAdmin(): Promise<{ ok: true; email: string } | { ok: false; error: string }> {
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    const email = cred.user.email || '';
    if (!cred.user.emailVerified) {
      return { ok: false, error: 'يرجى تأكيد البريد الإلكتروني للحساب.' };
    }
    return { ok: true, email };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('popup-closed-by-user')) {
      return { ok: false, error: 'تم إغلاق نافذة تسجيل الدخول.' };
    }
    return { ok: false, error: 'تعذر تسجيل الدخول السحابي عبر Google.' };
  }
}

export async function signOutCloudAdmin(): Promise<void> {
  await signOut(auth);
}

export async function syncDashboardToCloud(payload: AdminDashboardPayload): Promise<void> {
  if (!isCloudSyncReady()) return;

  const [existingZonesSnap, existingPickupsSnap, existingCatsSnap, existingThemesSnap, existingPromosSnap] =
    await Promise.all([
      getDocs(collection(db, 'deliveryZones')).catch(() => null),
      getDocs(collection(db, 'pickupLocations')).catch(() => null),
      getDocs(collection(db, 'categories')).catch(() => null),
      getDocs(collection(db, 'themes')).catch(() => null),
      getDocs(collection(db, 'promoCodes')).catch(() => null),
    ]);

  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  const zoneIds = new Set(payload.deliveryZones.map((z) => z.id));
  if (existingZonesSnap) {
    for (const d of existingZonesSnap.docs) {
      if (!zoneIds.has(d.id)) {
        ops.push((b) => b.delete(d.ref));
      }
    }
  }
  for (const zone of payload.deliveryZones) {
    ops.push((b) => b.set(doc(db, 'deliveryZones', zone.id), sanitizeZone(zone)));
  }

  const pickupIds = new Set(payload.pickupLocations.map((p) => p.id));
  if (existingPickupsSnap) {
    for (const d of existingPickupsSnap.docs) {
      if (!pickupIds.has(d.id)) {
        ops.push((b) => b.delete(d.ref));
      }
    }
  }
  for (const loc of payload.pickupLocations) {
    ops.push((b) => b.set(doc(db, 'pickupLocations', loc.id), sanitizePickupLocation(loc)));
  }

  const catIds = new Set(payload.categories.map((c) => c.id));
  if (existingCatsSnap) {
    for (const d of existingCatsSnap.docs) {
      if (!catIds.has(d.id)) {
        ops.push((b) => b.delete(d.ref));
      }
    }
  }
  for (const cat of payload.categories) {
    ops.push((b) => b.set(doc(db, 'categories', cat.id), sanitizeCategory(cat)));
  }

  const themeIds = new Set(payload.themes.map((t) => t.id));
  if (existingThemesSnap) {
    for (const d of existingThemesSnap.docs) {
      if (!themeIds.has(d.id)) {
        ops.push((b) => b.delete(d.ref));
      }
    }
  }
  for (const theme of payload.themes) {
    ops.push((b) => b.set(doc(db, 'themes', theme.id), sanitizeTheme(theme)));
  }

  const promoIds = new Set(payload.promoCodes.map((p) => p.code.toUpperCase()));
  if (existingPromosSnap) {
    for (const d of existingPromosSnap.docs) {
      if (!promoIds.has(d.id)) {
        ops.push((b) => b.delete(d.ref));
      }
    }
  }
  for (const promo of payload.promoCodes) {
    const cleanCode = promo.code.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (cleanCode.length >= 2) {
      ops.push((b) =>
        b.set(doc(db, 'promoCodes', cleanCode), sanitizePromo({ ...promo, id: cleanCode, code: cleanCode }))
      );
    }
  }

  // Sync admin-modified or custom products without uploading all 4305 default catalog items
  const localDelta = readLocalDelta();
  const modifiedMap = new Map<string, Product>();
  for (const p of payload.products) {
    if (typeof p.updatedAt === 'number' && p.updatedAt > 0) {
      modifiedMap.set(p.id, p);
    }
  }
  for (const p of localDelta?.upsertedProducts || []) {
    modifiedMap.set(p.id, { ...p, updatedAt: p.updatedAt || Date.now() });
  }
  for (const p of modifiedMap.values()) {
    ops.push((b) => b.set(doc(db, 'products', p.id), sanitizeProduct(p)));
  }

  const stampedSettings: StoreSettings = {
    ...payload.settings,
    zonesConfigured: true,
    pickupConfigured: true,
    promosConfigured: true,
    updatedAt: Math.max(Date.now(), payload.settings.updatedAt || 0),
    catalogCleared: payload.products.length === 0 || Boolean(payload.settings.catalogCleared),
    deletedProductIds: payload.settings.deletedProductIds || localDelta?.deletedProductIds || [],
  };

  ops.push((b) => b.set(doc(db, 'storeConfig', 'main'), sanitizeSettings(stampedSettings)));

  await commitBatchInChunks(ops, 'storeConfig/main');
}

// --- Admin Cloud Write Operations ---

export async function saveSettingsInCloud(
  currentSettings: StoreSettings,
  patch: Partial<StoreSettings>
): Promise<void> {
  const merged: StoreSettings = {
    ...currentSettings,
    ...patch,
    updatedAt: Math.max(Date.now(), currentSettings.updatedAt || 0, patch.updatedAt || 0),
  };
  try {
    await setDoc(doc(db, 'storeConfig', 'main'), sanitizeSettings(merged), { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'storeConfig/main');
  }
}

export async function saveThemeInCloud(theme: ThemePreset): Promise<void> {
  const path = `themes/${theme.id}`;
  try {
    await setDoc(doc(db, 'themes', theme.id), sanitizeTheme(theme));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteThemeInCloud(themeId: string): Promise<void> {
  const path = `themes/${themeId}`;
  try {
    await deleteDoc(doc(db, 'themes', themeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveProductInCloud(product: Product): Promise<void> {
  const path = `products/${product.id}`;
  try {
    await setDoc(
      doc(db, 'products', product.id),
      sanitizeProduct({ ...product, updatedAt: product.updatedAt || Date.now() })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveProductsBatchInCloud(products: Product[]): Promise<void> {
  if (products.length === 0) return;
  const now = Date.now();
  const ops = products.map((product) => (b: ReturnType<typeof writeBatch>) =>
    b.set(doc(db, 'products', product.id), sanitizeProduct({ ...product, updatedAt: product.updatedAt || now }))
  );
  await commitBatchInChunks(ops, 'products');
}

export async function deleteProductInCloud(productId: string): Promise<void> {
  const path = `products/${productId}`;
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveCategoryInCloud(category: Category): Promise<void> {
  const path = `categories/${category.id}`;
  try {
    await setDoc(doc(db, 'categories', category.id), sanitizeCategory(category));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCategoryInCloud(categoryId: string): Promise<void> {
  const path = `categories/${categoryId}`;
  try {
    await deleteDoc(doc(db, 'categories', categoryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveZoneInCloud(zone: DeliveryZone): Promise<void> {
  const path = `deliveryZones/${zone.id}`;
  try {
    await setDoc(doc(db, 'deliveryZones', zone.id), sanitizeZone(zone));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteZoneInCloud(zoneId: string): Promise<void> {
  const path = `deliveryZones/${zoneId}`;
  try {
    await deleteDoc(doc(db, 'deliveryZones', zoneId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function savePickupLocationInCloud(location: PickupLocation): Promise<void> {
  const path = `pickupLocations/${location.id}`;
  try {
    await setDoc(doc(db, 'pickupLocations', location.id), sanitizePickupLocation(location));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deletePickupLocationInCloud(locationId: string): Promise<void> {
  const path = `pickupLocations/${locationId}`;
  try {
    await deleteDoc(doc(db, 'pickupLocations', locationId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function savePromoInCloud(promo: PromoCode): Promise<void> {
  const cleanCode = promo.code.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const path = `promoCodes/${cleanCode}`;
  try {
    await setDoc(
      doc(db, 'promoCodes', cleanCode),
      sanitizePromo({ ...promo, id: cleanCode, code: cleanCode })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deletePromoInCloud(promoId: string): Promise<void> {
  const path = `promoCodes/${promoId}`;
  try {
    await deleteDoc(doc(db, 'promoCodes', promoId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function updateOrderStatusInCloud(orderId: string, status: OrderStatus): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'orders', orderId), { status });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteOrderInCloud(orderId: string): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    await deleteDoc(doc(db, 'orders', orderId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Customer Public Operations (Promo Lookup & Order Creation) ---

export async function validatePromoCodeClient(
  rawCode: string,
  subtotal: number,
  lang: AppLang
): Promise<{ ok: true; code: string; discount: number } | { ok: false; error: string }> {
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!code || code.length < 2) {
    return {
      ok: false,
      error: lang === 'en' ? 'Invalid promo code.' : 'كود الخصم غير صحيح.',
    };
  }

  try {
    const res = await fetch('/api/promo/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, subtotal }),
    });
    const json = await res.json();
    if (res.ok && json.valid) {
      return { ok: true, code: json.code, discount: json.discount };
    }
    if (res.status !== 404 && json.error) {
      return { ok: false, error: json.error };
    }
  } catch {
    // Fallback to Firestore if backend unreachable
  }

  let promoSnap;
  try {
    promoSnap = await getDoc(doc(db, 'promoCodes', code));
  } catch {
    promoSnap = undefined;
  }

  const matchedPromo: PromoCode | undefined = promoSnap?.exists()
    ? (promoSnap.data() as PromoCode)
    : readLocalDelta()?.promoCodes?.find((p) => p.code.toUpperCase() === code);

  if (matchedPromo) {
    if (!matchedPromo.active) {
      return {
        ok: false,
        error: lang === 'en' ? 'This promo code is currently inactive.' : 'كود الخصم غير مفعل حالياً.',
      };
    }
    if (subtotal < matchedPromo.minOrder) {
      return {
        ok: false,
        error:
          lang === 'en'
            ? `Minimum order is ${matchedPromo.minOrder}`
            : `الحد الأدنى للطلب لاستخدام الكود هو ${matchedPromo.minOrder}`,
      };
    }
    const discount =
      matchedPromo.type === 'percent'
        ? Math.round((subtotal * matchedPromo.value) / 100)
        : Math.min(subtotal, matchedPromo.value);
    return { ok: true, code: matchedPromo.code, discount };
  }

  return {
    ok: false,
    error: lang === 'en' ? 'Promo code not found.' : 'كود الخصم غير موجود.',
  };
}

export async function createOrderClient(params: {
  customerName: string;
  customerPhone: string;
  fulfillmentType?: FulfillmentType;
  pickupLocation?: PickupLocation;
  zone?: DeliveryZone;
  address: string;
  notes: string;
  paymentMethod: PaymentMethod;
  promoCode?: string;
  discount: number;
  deliveryFee: number;
  subtotal: number;
  total: number;
  items: { product: Product; quantity: number }[];
  lang: AppLang;
}): Promise<{ ok: true; order: Order } | { ok: false; error: string }> {
  const {
    customerName,
    customerPhone,
    fulfillmentType = 'delivery',
    pickupLocation,
    zone,
    address,
    notes,
    paymentMethod,
    promoCode,
    discount,
    deliveryFee,
    subtotal,
    total,
    items,
    lang,
  } = params;

  const isPickup = fulfillmentType === 'pickup';
  const effectiveFee = isPickup ? 0 : deliveryFee;
  const effectiveTotal = isPickup ? Math.max(0, subtotal - discount) : total;

  try {
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName,
        customerPhone,
        fulfillmentType,
        pickupLocationId: isPickup ? pickupLocation?.id || '' : undefined,
        zoneId: !isPickup ? zone?.id || '' : undefined,
        address: isPickup ? address || pickupLocation?.address || '' : address,
        notes,
        paymentMethod,
        promoCode: promoCode || '',
        items: items.map((i) => ({ productId: i.product.id, quantity: i.quantity })),
      }),
    });
    const data = await res.json();
    if (res.ok && data.order) {
      return { ok: true, order: data.order as Order };
    }
    if (!res.ok && data.error) {
      return { ok: false, error: data.error };
    }
  } catch {
    // Fallback to Firestore if backend unreachable
  }

  // Check if chosen zone / pickup location exists in Firestore
  let targetExistsInCloud = false;
  if (isPickup && pickupLocation) {
    try {
      const pSnap = await getDoc(doc(db, 'pickupLocations', pickupLocation.id));
      targetExistsInCloud = pSnap.exists();
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `pickupLocations/${pickupLocation.id}`);
    }
  } else if (!isPickup && zone) {
    try {
      const zSnap = await getDoc(doc(db, 'deliveryZones', zone.id));
      targetExistsInCloud = zSnap.exists();
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `deliveryZones/${zone.id}`);
    }
  }

  if (!targetExistsInCloud) {
    return { ok: false, error: lang === 'en' ? 'Could not submit order.' : 'تعذر تسجيل الطلب حالياً.' };
  }

  const orderId = `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const orderNumber = `ORD-${Math.floor(1000 + Math.random() * 9000)}`;
  const orderItems: OrderItem[] = items.map(({ product, quantity }) => ({
    productId: product.id,
    name: pickText(lang, product.name, product.nameEn),
    unit: pickText(lang, product.unit, product.unitEn),
    price: product.price,
    quantity,
  }));

  const targetName = isPickup && pickupLocation
    ? pickText(lang, pickupLocation.name, pickupLocation.nameEn)
    : zone
      ? pickText(lang, zone.name, zone.nameEn)
      : '';
  const targetAddress = isPickup && pickupLocation
    ? (address.trim() || pickText(lang, pickupLocation.address, pickupLocation.addressEn))
    : address.trim();
  const cleanNotes = notes.trim().slice(0, 300);
  const cleanPromo = promoCode ? promoCode.trim().toUpperCase().slice(0, 30) : '';

  const payload: Record<string, unknown> = {
    id: orderId,
    orderNumber,
    customerName: customerName.trim().slice(0, 80),
    customerPhone: customerPhone.trim().slice(0, 30),
    fulfillmentType,
    zoneId: isPickup && pickupLocation ? pickupLocation.id : zone!.id,
    zoneName: targetName.slice(0, 80),
    address: targetAddress.slice(0, 250),
    notes: cleanNotes,
    paymentMethod,
    items: orderItems,
    subtotal,
    deliveryFee: effectiveFee,
    discount,
    total: effectiveTotal,
    status: 'pending',
    createdAt: serverTimestamp(),
  };

  if (isPickup && pickupLocation) {
    payload.pickupLocationId = pickupLocation.id;
    payload.pickupLocationName = targetName.slice(0, 80);
  }
  if (cleanPromo) {
    payload.promoCode = cleanPromo;
  }

  try {
    await setDoc(doc(db, 'orders', orderId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `orders/${orderId}`);
  }

  const order: Order = {
    id: orderId,
    orderNumber,
    customerName: payload.customerName as string,
    customerPhone: payload.customerPhone as string,
    fulfillmentType,
    ...(isPickup && pickupLocation
      ? { pickupLocationId: pickupLocation.id, pickupLocationName: targetName }
      : {}),
    zoneId: payload.zoneId as string,
    zoneName: targetName,
    address: payload.address as string,
    notes: cleanNotes,
    paymentMethod,
    items: orderItems,
    subtotal,
    deliveryFee: effectiveFee,
    discount,
    promoCode: cleanPromo || undefined,
    total: effectiveTotal,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };

  return { ok: true, order };
}
