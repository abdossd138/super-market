export type LayoutMode = 'grid' | 'bento' | 'express';
export type RadiusStyle = 'sharp' | 'modern' | 'soft';
export type GlowIntensity = 'none' | 'subtle' | 'neon';
export type AppLang = 'ar' | 'en';
export type OrderStatus = 'pending' | 'preparing' | 'on_the_way' | 'delivered' | 'cancelled';
export type PaymentMethod = 'cash' | 'instapay' | 'wallet';
export type FulfillmentType = 'delivery' | 'pickup';

export interface ThemeTokens {
  bg: string;
  surface: string;
  surfaceAlt: string;
  ink: string;
  muted: string;
  accent: string;
  accentSecondary: string;
  accentInk: string;
  border: string;
  isDark: boolean;
}

export interface ThemePreset {
  id: string;
  name: string;
  nameEn: string;
  subtitle: string;
  isBuiltIn: boolean;
  layoutMode: LayoutMode;
  radiusStyle: RadiusStyle;
  glowIntensity: GlowIntensity;
  tokens: ThemeTokens;
}

export interface StoreSettings {
  storeName: string;
  storeNameEn: string;
  storeLogo: string;
  defaultLang: AppLang;
  announcementText: string;
  announcementTextEn: string;
  showAnnouncement: boolean;
  heroKicker: string;
  heroKickerEn: string;
  heroHeadline: string;
  heroHeadlineEn: string;
  heroSubheadline: string;
  heroSubheadlineEn: string;
  heroCtaLabel: string;
  heroCtaLabelEn: string;
  heroImage: string;
  whatsappNumber: string;
  currency: string;
  currencyEn: string;
  deliveryTimeEstimate: string;
  deliveryTimeEstimateEn: string;
  freeDeliveryThreshold: number;
  isStoreOpen: boolean;
  instagramHandle: string;
  tiktokHandle: string;
  footerNote: string;
  footerNoteEn: string;
  activeThemeId: string;
  catalogVersion?: number;
  updatedAt?: number;
  catalogCleared?: boolean;
  deletedProductIds?: string[];
  zonesConfigured?: boolean;
  pickupConfigured?: boolean;
  promosConfigured?: boolean;
  uiTextAr?: Record<string, string>;
  uiTextEn?: Record<string, string>;
}

export interface Category {
  id: string;
  name: string;
  nameEn: string;
  sortOrder: number;
}

export interface Product {
  id: string;
  name: string;
  nameEn: string;
  brand?: string;
  brandEn?: string;
  categoryId: string;
  price: number;
  oldPrice?: number;
  unit: string;
  unitEn: string;
  stock: number;
  badge?: string;
  badgeEn?: string;
  description: string;
  descriptionEn: string;
  image: string;
  featured: boolean;
  inStock: boolean;
  createdAt: string;
  updatedAt?: number;
}

export interface DeliveryZone {
  id: string;
  name: string;
  nameEn: string;
  fee: number;
  eta: string;
  etaEn: string;
}

export interface PickupLocation {
  id: string;
  name: string;
  nameEn: string;
  address: string;
  addressEn: string;
  hours: string;
  hoursEn: string;
}

export interface PromoCode {
  id: string;
  code: string;
  type: 'percent' | 'fixed';
  value: number;
  minOrder: number;
  active: boolean;
  publicVisible?: boolean;
}

export interface OrderItem {
  productId: string;
  name: string;
  unit: string;
  price: number;
  quantity: number;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  fulfillmentType?: FulfillmentType;
  pickupLocationId?: string;
  pickupLocationName?: string;
  zoneId: string;
  zoneName: string;
  address: string;
  notes: string;
  paymentMethod: PaymentMethod;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  discount: number;
  promoCode?: string;
  total: number;
  status: OrderStatus;
  createdAt: string;
}

export interface PublicStorePayload {
  settings: StoreSettings;
  activeTheme: ThemePreset;
  themes: ThemePreset[];
  categories: Category[];
  products: Product[];
  deliveryZones: DeliveryZone[];
  pickupLocations: PickupLocation[];
  promoCodes?: PromoCode[];
}

export interface AdminDashboardPayload {
  settings: StoreSettings;
  themes: ThemePreset[];
  categories: Category[];
  products: Product[];
  deliveryZones: DeliveryZone[];
  pickupLocations: PickupLocation[];
  promoCodes: PromoCode[];
  orders: Order[];
  envPasscodeActive: boolean;
}
