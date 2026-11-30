import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  onSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { BUILTIN_THEMES, DEFAULT_DATABASE } from '../../server/defaultData';
import { db, handleFirestoreError, OperationType, stripUndefined } from '../lib/firebase';
import type {
  AppLang,
  Category,
  DeliveryZone,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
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

function sanitizePromo(promo: PromoCode): Record<string, unknown> {
  return {
    id: promo.id,
    code: promo.code.toUpperCase(),
    type: promo.type,
    value: Number(promo.value),
    minOrder: Number(promo.minOrder) || 0,
    active: Boolean(promo.active),
  };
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
  const settings = delta.settings ? { ...base.settings, ...delta.settings } : base.settings;
  const themes = delta.themes && delta.themes.length > 0 ? delta.themes : base.themes;
  const categories =
    delta.categories && delta.categories.length > 0
      ? [...delta.categories].sort((a, b) => a.sortOrder - b.sortOrder)
      : base.categories;
  const deliveryZones =
    delta.deliveryZones && delta.deliveryZones.length > 0 ? delta.deliveryZones : base.deliveryZones;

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
  };
}

export function persistLocalStoreDelta(next: PublicStorePayload, productAction?: {
  upsert?: Product;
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
    } else if (productAction?.upsert) {
      const target = productAction.upsert;
      deletedProductIds = deletedProductIds.filter((id) => id !== target.id);
      const idx = upsertedProducts.findIndex((p) => p.id === target.id);
      if (idx >= 0) {
        upsertedProducts[idx] = target;
      } else {
        upsertedProducts = [target, ...upsertedProducts].slice(0, 60);
      }
    }

    const delta: LocalStoreDelta = {
      updatedAt: Math.max(Date.now(), next.settings.updatedAt || 0),
      settings: next.settings,
      themes: next.themes,
      categories: next.categories,
      deliveryZones: next.deliveryZones,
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
    });
  };

  // 1. Immediate 0ms render from baseline + saved local delta
  const initial = readHydratedInitialStore();
  settings = initial.settings;
  themes = initial.themes;
  categories = initial.categories;
  products = initial.products;
  deliveryZones = initial.deliveryZones;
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
          settings = {
            ...DEFAULT_DATABASE.settings,
            ...cloudCfg,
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

    unsubFirestore = () => {
      unsubSettings();
      unsubThemes();
      unsubCategories();
      unsubProducts();
      unsubZones();
    };
  };

  // 2. Primary live store fetch from backend API (fast, skips heavy 4305-doc Firestore listeners)
  void fetch('/api/store')
    .then((r) => (r.ok ? r.json() : null))
    .then((json: PublicStorePayload | null) => {
      if (!active) return;
      if (json && json.settings) {
        const localDelta = readLocalDelta();
        const serverUpdatedAt = json.settings.updatedAt || 0;
        const localUpdatedAt = localDelta?.updatedAt || 0;

        if (localDelta && localUpdatedAt > serverUpdatedAt) {
          const merged = applyDeltaToStorePayload(json, localDelta);
          settings = merged.settings;
          themes = merged.themes;
          categories = merged.categories;
          products = merged.products;
          deliveryZones = merged.deliveryZones;
        } else {
          settings = json.settings;
          themes = json.themes?.length ? json.themes : BUILTIN_THEMES;
          categories = json.categories?.length ? json.categories : DEFAULT_DATABASE.categories;
          products = json.products || DEFAULT_DATABASE.products;
          deliveryZones = json.deliveryZones?.length ? json.deliveryZones : DEFAULT_DATABASE.deliveryZones;
          if (localDelta && serverUpdatedAt >= localUpdatedAt) {
            try {
              window.localStorage.removeItem(LOCAL_DELTA_KEY);
            } catch {
              // Ignore
            }
          }
        }
        emit();
      } else {
        startFirestoreFallback();
      }
    })
    .catch(() => {
      startFirestoreFallback();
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

// --- Admin Cloud Write Operations ---

export async function saveSettingsInCloud(
  currentSettings: StoreSettings,
  patch: Partial<StoreSettings>
): Promise<void> {
  const merged: StoreSettings = { ...currentSettings, ...patch };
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
    await setDoc(doc(db, 'products', product.id), sanitizeProduct(product));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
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
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `promoCodes/${code}`);
  }

  if (promoSnap?.exists()) {
    const promo = promoSnap.data() as PromoCode;
    if (!promo.active) {
      return {
        ok: false,
        error: lang === 'en' ? 'This promo code is currently inactive.' : 'كود الخصم غير مفعل حالياً.',
      };
    }
    if (subtotal < promo.minOrder) {
      return {
        ok: false,
        error:
          lang === 'en'
            ? `Minimum order is ${promo.minOrder}`
            : `الحد الأدنى للطلب لاستخدام الكود هو ${promo.minOrder}`,
      };
    }
    const discount =
      promo.type === 'percent'
        ? Math.round((subtotal * promo.value) / 100)
        : Math.min(subtotal, promo.value);
    return { ok: true, code: promo.code, discount };
  }

  return {
    ok: false,
    error: lang === 'en' ? 'Promo code not found.' : 'كود الخصم غير موجود.',
  };
}

export async function createOrderClient(params: {
  customerName: string;
  customerPhone: string;
  zone: DeliveryZone;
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

  try {
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName,
        customerPhone,
        zoneId: zone.id,
        address,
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

  // Check if zones are seeded in Firestore; if not, fail cleanly
  let zoneExistsInCloud = false;
  try {
    const zSnap = await getDoc(doc(db, 'deliveryZones', zone.id));
    zoneExistsInCloud = zSnap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `deliveryZones/${zone.id}`);
  }

  if (!zoneExistsInCloud) {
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

  const zoneName = pickText(lang, zone.name, zone.nameEn);
  const cleanNotes = notes.trim().slice(0, 300);
  const cleanPromo = promoCode ? promoCode.trim().toUpperCase().slice(0, 30) : '';

  const payload: Record<string, unknown> = {
    id: orderId,
    orderNumber,
    customerName: customerName.trim().slice(0, 80),
    customerPhone: customerPhone.trim().slice(0, 30),
    zoneId: zone.id,
    zoneName: zoneName.slice(0, 60),
    address: address.trim().slice(0, 250),
    notes: cleanNotes,
    paymentMethod,
    items: orderItems,
    subtotal,
    deliveryFee,
    discount,
    total,
    status: 'pending',
    createdAt: serverTimestamp(),
  };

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
    zoneId: zone.id,
    zoneName,
    address: payload.address as string,
    notes: cleanNotes,
    paymentMethod,
    items: orderItems,
    subtotal,
    deliveryFee,
    discount,
    promoCode: cleanPromo || undefined,
    total,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };

  return { ok: true, order };
}
