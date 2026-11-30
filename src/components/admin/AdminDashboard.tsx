import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  ArrowRight,
  CheckCircle2,
  Cloud,
  CloudOff,
  Film,
  ImagePlus,
  Layers,
  LayoutDashboard,
  Lock,
  MapPin,
  Menu,
  MessageCircle,
  Package,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings,
  ShoppingCart,
  Trash2,
  Type as TypeIcon,
  Upload,
  X,
} from 'lucide-react';
import { auth } from '../../lib/firebase';
import {
  deleteCategoryInCloud,
  deleteOrderInCloud,
  deleteProductInCloud,
  deletePromoInCloud,
  deleteZoneInCloud,
  isCloudSyncReady,
  saveCategoryInCloud,
  saveProductInCloud,
  savePromoInCloud,
  saveSettingsInCloud,
  saveZoneInCloud,
  signInCloudAdmin,
  signOutCloudAdmin,
  syncDashboardToCloud,
  updateOrderStatusInCloud,
} from '../../services/firestoreStore';
import type {
  AdminDashboardPayload,
  AppLang,
  Category,
  DeliveryZone,
  OrderStatus,
  Product,
  PromoCode,
  PublicStorePayload,
  StoreSettings,
} from '../../types/store';
import { UI_COPY, UI_COPY_GROUPS, type UiCopyKey } from '../../utils/i18n';
import { BUILTIN_PRODUCT_IMAGES, buildWhatsAppUrl, getPaymentLabel } from '../../utils/whatsapp';
import { isVideoMedia, ProductVisual } from '../ProductVisual';
import { BUILTIN_LOGOS, StoreLogo } from '../StoreLogo';
import { DesignStudioTab } from './DesignStudioTab';

interface AdminDashboardProps {
  authToken: string;
  initialData?: PublicStorePayload | null;
  onLogout: () => void;
  onBackToStore: () => void;
  onSyncStoreData: (
    patch: Partial<PublicStorePayload>,
    productAction?: {
      upsert?: Product;
      deleteId?: string;
      clearAll?: boolean;
      restoreAll?: boolean;
    }
  ) => void;
  onAsyncError: (err: Error) => void;
}

type AdminTab = 'orders' | 'products' | 'operations' | 'design' | 'texts' | 'settings' | 'security';

const ORDER_STATUS_META: Record<OrderStatus, { label: string; cls: string }> = {
  pending: { label: 'طلب جديد', cls: 'text-amber-700 bg-amber-50 border-amber-200' },
  preparing: { label: 'جاري التجهيز', cls: 'text-blue-700 bg-blue-50 border-blue-200' },
  on_the_way: { label: 'في الطريق', cls: 'text-indigo-700 bg-indigo-50 border-indigo-200' },
  delivered: { label: 'تم التوصيل', cls: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  cancelled: { label: 'ملغي', cls: 'text-red-700 bg-red-50 border-red-200' },
};

const NAV_ITEMS: { id: AdminTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'orders', label: 'الطلبات والإحصائيات', icon: ShoppingCart },
  { id: 'products', label: 'المنتجات', icon: Package },
  { id: 'operations', label: 'الأقسام والتوصيل والخصم', icon: Layers },
  { id: 'design', label: 'استوديو التصميم والنيون', icon: Palette },
  { id: 'texts', label: 'كل نصوص وأسماء الموقع', icon: TypeIcon },
  { id: 'settings', label: 'إعدادات المتجر واللوجو', icon: Settings },
  { id: 'security', label: 'الأمان وكلمة المرور', icon: Lock },
];

export function AdminDashboard({
  authToken,
  initialData,
  onLogout,
  onBackToStore,
  onSyncStoreData,
  onAsyncError,
}: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('orders');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [data, setData] = useState<AdminDashboardPayload | null>(() => {
    if (initialData) {
      return {
        settings: initialData.settings,
        themes: initialData.themes,
        categories: initialData.categories,
        products: initialData.products,
        deliveryZones: initialData.deliveryZones,
        promoCodes: [],
        orders: [],
        envPasscodeActive: false,
      };
    }
    return null;
  });
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState('');

  const designSaveRef = useRef<(() => Promise<void>) | null>(null);
  const [designHeaderSaving, setDesignHeaderSaving] = useState(false);

  const registerDesignSave = useCallback((fn: (() => Promise<void>) | null) => {
    designSaveRef.current = fn;
  }, []);

  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | OrderStatus>('all');

  const [prodSearch, setProdSearch] = useState('');
  const [prodCategoryFilter, setProdCategoryFilter] = useState('all');
  const [adminProdLimit, setAdminProdLimit] = useState(60);
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  const [pName, setPName] = useState('');
  const [pNameEn, setPNameEn] = useState('');
  const [pBrand, setPBrand] = useState('');
  const [pBrandEn, setPBrandEn] = useState('');
  const [pCategory, setPCategory] = useState('');
  const [pPrice, setPPrice] = useState('');
  const [pOldPrice, setPOldPrice] = useState('');
  const [pUnit, setPUnit] = useState('قطعة');
  const [pUnitEn, setPUnitEn] = useState('1 pc');
  const [pStock, setPStock] = useState('25');
  const [pBadge, setPBadge] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pDescEn, setPDescEn] = useState('');
  const [pImage, setPImage] = useState(BUILTIN_PRODUCT_IMAGES[0].url);
  const [pFeatured, setPFeatured] = useState(false);
  const [pInStock, setPInStock] = useState(true);
  const [pSaving, setPSaving] = useState(false);
  const [pError, setPError] = useState('');
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);

  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryNameEn, setNewCategoryNameEn] = useState('');
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editingCatName, setEditingCatName] = useState('');
  const [editingCatNameEn, setEditingCatNameEn] = useState('');
  const [catDrafts, setCatDrafts] = useState<Record<string, { name: string; nameEn: string }>>({});
  const [textEditLang, setTextEditLang] = useState<AppLang>('ar');
  const [textSearch, setTextSearch] = useState('');
  const [newZoneName, setNewZoneName] = useState('');
  const [newZoneNameEn, setNewZoneNameEn] = useState('');
  const [newZoneFee, setNewZoneFee] = useState('25');
  const [newZoneEta, setNewZoneEta] = useState('30 دقيقة');
  const [editingZoneId, setEditingZoneId] = useState<string | null>(null);
  const [editingZoneName, setEditingZoneName] = useState('');
  const [editingZoneNameEn, setEditingZoneNameEn] = useState('');
  const [editingZoneFee, setEditingZoneFee] = useState('20');
  const [editingZoneEta, setEditingZoneEta] = useState('25 دقيقة');
  const [newPromoCode, setNewPromoCode] = useState('');
  const [newPromoType, setNewPromoType] = useState<'percent' | 'fixed'>('percent');
  const [newPromoValue, setNewPromoValue] = useState('10');
  const [newPromoMin, setNewPromoMin] = useState('150');

  const [settingsDraft, setSettingsDraft] = useState<StoreSettings | null>(() => initialData?.settings || null);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [heroUploading, setHeroUploading] = useState(false);
  const [heroUploadError, setHeroUploadError] = useState('');

  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [secMsg, setSecMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [cloudUserEmail, setCloudUserEmail] = useState<string | null>(() =>
    auth.currentUser?.emailVerified ? auth.currentUser.email || 'Admin' : null
  );
  const [cloudSyncing, setCloudSyncing] = useState(false);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3400);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCloudUserEmail(user?.emailVerified ? user.email || 'Admin' : null);
    });
    return () => unsub();
  }, []);

  const mirrorCloud = useCallback(
    async (task: () => Promise<void>) => {
      if (!isCloudSyncReady()) return;
      try {
        await task();
      } catch (err) {
        console.warn('Cloud sync warning:', err);
        notify('تم الحفظ محلياً — تعذر التحديث السحابي، تأكد من حساب الإدارة في Google');
      }
    },
    [notify]
  );

  const hasInitialProductsRef = useRef(Boolean(initialData?.products?.length));

  const fetchDashboard = useCallback(async (forceFullProducts = false) => {
    try {
      const compact = !forceFullProducts && hasInitialProductsRef.current;
      const res = await fetch(compact ? '/api/admin/dashboard?compact=1' : '/api/admin/dashboard', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.status === 401) {
        onLogout();
        return;
      }
      if (res.ok) {
        const json = (await res.json()) as Partial<AdminDashboardPayload> & {
          settings: StoreSettings;
          themes: AdminDashboardPayload['themes'];
          categories: Category[];
          deliveryZones: AdminDashboardPayload['deliveryZones'];
          promoCodes: PromoCode[];
          orders: AdminDashboardPayload['orders'];
          envPasscodeActive: boolean;
        };
        setData((prev) => {
          const mergedProducts = Array.isArray(json.products)
            ? json.products
            : prev?.products || initialData?.products || [];
          return {
            settings: json.settings,
            themes: json.themes,
            categories: json.categories,
            products: mergedProducts,
            deliveryZones: json.deliveryZones,
            promoCodes: json.promoCodes,
            orders: json.orders,
            envPasscodeActive: json.envPasscodeActive,
          };
        });
        setSettingsDraft((prev) => prev ?? json.settings);
      }
    } finally {
      setLoading(false);
    }
  }, [authToken, initialData?.products, onLogout]);

  useEffect(() => {
    document.documentElement.dir = 'rtl';
    document.documentElement.lang = 'ar';
    fetchDashboard(false);
  }, [fetchDashboard]);

  const effectiveData = data;

  const applyStoreSync = useCallback(
    (
      patch: Partial<PublicStorePayload>,
      productAction?: {
        upsert?: Product;
        deleteId?: string;
        clearAll?: boolean;
        restoreAll?: boolean;
      }
    ) => {
      setData((prev) =>
        prev
          ? {
              ...prev,
              settings: patch.settings ?? prev.settings,
              themes: patch.themes ?? prev.themes,
              categories: patch.categories ?? prev.categories,
              products: patch.products ?? prev.products,
              deliveryZones: patch.deliveryZones ?? prev.deliveryZones,
            }
          : prev
      );
      if (patch.settings) {
        setSettingsDraft(patch.settings);
      }
      onSyncStoreData(patch, productAction);
    },
    [onSyncStoreData]
  );

  useEffect(() => {
    if (effectiveData && tab !== 'settings' && tab !== 'texts') {
      setSettingsDraft(effectiveData.settings);
    }
    if (effectiveData && tab !== 'texts') {
      const drafts: Record<string, { name: string; nameEn: string }> = {};
      for (const c of effectiveData.categories) {
        drafts[c.id] = { name: c.name, nameEn: c.nameEn };
      }
      setCatDrafts(drafts);
    }
  }, [effectiveData, tab]);

  const categoryMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of effectiveData?.categories || []) map.set(c.id, c.name);
    return map;
  }, [effectiveData?.categories]);

  const stats = useMemo(() => {
    const orders = effectiveData?.orders || [];
    const activeOrders = orders.filter((o) => o.status !== 'cancelled');
    const revenue = activeOrders.reduce((s, o) => s + o.total, 0);
    const pendingCount = orders.filter((o) => o.status === 'pending' || o.status === 'preparing').length;
    return {
      revenue,
      totalOrders: orders.length,
      pendingCount,
      productsCount: effectiveData?.products.length || 0,
    };
  }, [effectiveData]);

  const filteredOrders = useMemo(() => {
    const orders = effectiveData?.orders || [];
    if (orderStatusFilter === 'all') return orders;
    return orders.filter((o) => o.status === orderStatusFilter);
  }, [effectiveData?.orders, orderStatusFilter]);

  const filteredProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return (effectiveData?.products || []).filter((p) => {
      const matchCat = prodCategoryFilter === 'all' || p.categoryId === prodCategoryFilter;
      const matchQ =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.nameEn.toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q) ||
        (p.brandEn || '').toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q);
      return matchCat && matchQ;
    });
  }, [effectiveData?.products, prodSearch, prodCategoryFilter]);

  useEffect(() => {
    setAdminProdLimit(60);
  }, [prodSearch, prodCategoryFilter]);

  const handleOrderStatus = async (orderId: string, status: OrderStatus) => {
    try {
      const res = await fetch(`/api/admin/orders/${orderId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        await fetchDashboard();
        await mirrorCloud(() => updateOrderStatusInCloud(orderId, status));
        notify('تم تحديث حالة الطلب');
      }
    } catch (err) {
      onAsyncError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleDeleteOrder = async (orderId: string) => {
    try {
      const res = await fetch(`/api/admin/orders/${orderId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        await fetchDashboard();
        await mirrorCloud(() => deleteOrderInCloud(orderId));
        notify('تم حذف الطلب');
      }
    } catch (err) {
      onAsyncError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const openNewProductModal = () => {
    setEditingProduct(null);
    setPName('');
    setPNameEn('');
    setPBrand('');
    setPBrandEn('');
    setPCategory(effectiveData?.categories[0]?.id || '');
    setPPrice('');
    setPOldPrice('');
    setPUnit('قطعة');
    setPUnitEn('1 pc');
    setPStock('25');
    setPBadge('');
    setPDesc('');
    setPDescEn('');
    setPImage(BUILTIN_PRODUCT_IMAGES[0].url);
    setPFeatured(false);
    setPInStock(true);
    setPError('');
    setProductModalOpen(true);
  };

  const openEditProductModal = (p: Product) => {
    setEditingProduct(p);
    setPName(p.name);
    setPNameEn(p.nameEn);
    setPBrand(p.brand || '');
    setPBrandEn(p.brandEn || '');
    setPCategory(p.categoryId);
    setPPrice(String(p.price));
    setPOldPrice(p.oldPrice ? String(p.oldPrice) : '');
    setPUnit(p.unit);
    setPUnitEn(p.unitEn);
    setPStock(String(p.stock));
    setPBadge(p.badge || '');
    setPDesc(p.description);
    setPDescEn(p.descriptionEn);
    setPImage(p.image);
    setPFeatured(p.featured);
    setPInStock(p.inStock);
    setPError('');
    setProductModalOpen(true);
  };

  const handleFileImageUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    onLoaded: (dataUrl: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 600_000) {
      setPError('حجم الصورة يجب أن يكون أقل من 600 كيلوبايت للحفظ السحابي السريع.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onLoaded(reader.result);
        setPError('');
      }
    };
    reader.readAsDataURL(file);
  };

  const compressImageToDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('تعذر قراءة الصورة'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('تنسيق الصورة غير مدعوم'));
        img.onload = () => {
          const maxW = 1440;
          const scale = img.width > maxW ? maxW / img.width : 1;
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(String(reader.result));
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const webp = canvas.toDataURL('image/webp', 0.84);
          if (webp.length < 480_000) {
            resolve(webp);
            return;
          }
          const jpg = canvas.toDataURL('image/jpeg', 0.78);
          resolve(jpg);
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });

  const handleHeroMediaUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !settingsDraft) return;
    setHeroUploadError('');
    setHeroUploading(true);

    try {
      const isVideo =
        file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(file.name);
      const isImage =
        file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(file.name);

      if (!isVideo && !isImage) {
        setHeroUploadError('يرجى اختيار صورة (PNG/JPG/WEBP) أو فيديو (MP4/WebM/MOV).');
        return;
      }

      if (isImage) {
        const compressed = await compressImageToDataUrl(file);
        if (compressed.length <= 500_000) {
          setSettingsDraft((prev) => (prev ? { ...prev, heroImage: compressed } : prev));
          notify('تم تجهيز الصورة — اضغط «حفظ جميع الإعدادات» بالأسفل لتطبيقها');
          return;
        }
      }

      if (file.size > 35 * 1024 * 1024) {
        setHeroUploadError('حجم الفيديو/الصورة يجب أن يكون أقل من 35 ميجابايت.');
        return;
      }

      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('تعذر قراءة الملف'));
        reader.onload = () => resolve(String(reader.result || ''));
        reader.readAsDataURL(file);
      });

      const mimeType =
        file.type ||
        (file.name.toLowerCase().endsWith('.mov')
          ? 'video/quicktime'
          : file.name.toLowerCase().endsWith('.webm')
            ? 'video/webm'
            : file.name.toLowerCase().endsWith('.mp4')
              ? 'video/mp4'
              : 'image/jpeg');

      const res = await fetch('/api/admin/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          filename: file.name,
          mimeType,
          dataBase64,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.url) {
        setHeroUploadError(json.error || 'تعذر رفع الملف إلى السيرفر.');
        return;
      }
      setSettingsDraft((prev) => (prev ? { ...prev, heroImage: json.url } : prev));
      notify('تم رفع الملف بنجاح — اضغط «حفظ جميع الإعدادات» بالأسفل لتفعيله');
    } catch {
      setHeroUploadError('حدث خطأ أثناء معالجة الملف. حاول بصيغة أخرى.');
    } finally {
      setHeroUploading(false);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setPError('');
    setPSaving(true);
    try {
      const payload = {
        name: pName,
        nameEn: pNameEn || pName,
        brand: pBrand,
        brandEn: pBrandEn || pBrand,
        categoryId: pCategory,
        price: Number(pPrice),
        oldPrice: pOldPrice ? Number(pOldPrice) : null,
        unit: pUnit,
        unitEn: pUnitEn || pUnit,
        stock: Number(pStock),
        badge: pBadge,
        badgeEn: pBadge,
        description: pDesc,
        descriptionEn: pDescEn || pDesc,
        image: pImage,
        featured: pFeatured,
        inStock: pInStock,
      };
      const url = editingProduct
        ? `/api/admin/products/${editingProduct.id}`
        : '/api/admin/products';
      const method = editingProduct ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPError(json.error || 'تعذر حفظ المنتج.');
      } else if (json.product) {
        const savedProduct = json.product as Product;
        const baseProducts = effectiveData?.products || [];
        const nextProducts = editingProduct
          ? baseProducts.map((item) => (item.id === savedProduct.id ? savedProduct : item))
          : [savedProduct, ...baseProducts];
        setProductModalOpen(false);
        applyStoreSync(
          {
            products: nextProducts,
            ...(json.settings ? { settings: json.settings } : {}),
          },
          { upsert: savedProduct }
        );
        await mirrorCloud(async () => {
          await saveProductInCloud(savedProduct);
          if (json.settings) await saveSettingsInCloud(json.settings, {});
        });
        notify(editingProduct ? 'تم تعديل المنتج بنجاح' : 'تمت إضافة المنتج بنجاح');
      }
    } catch (err) {
      onAsyncError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setPSaving(false);
    }
  };

  const handleToggleInStock = async (p: Product) => {
    try {
      const res = await fetch(`/api/admin/products/${p.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ inStock: !p.inStock }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.product) {
        const savedProduct = json.product as Product;
        const nextProducts = (effectiveData?.products || []).map((item) =>
          item.id === savedProduct.id ? savedProduct : item
        );
        applyStoreSync(
          {
            products: nextProducts,
            ...(json.settings ? { settings: json.settings } : {}),
          },
          { upsert: savedProduct }
        );
        await mirrorCloud(async () => {
          await saveProductInCloud(savedProduct);
          if (json.settings) await saveSettingsInCloud(json.settings, {});
        });
        notify(p.inStock ? 'تم تحديد المنتج كغير متوفر' : 'تم توفير المنتج');
      } else {
        notify(json.error || 'تعذر تحديث حالة المنتج');
      }
    } catch (err) {
      onAsyncError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleDeleteProduct = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/products/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        const nextProducts = (effectiveData?.products || []).filter((item) => item.id !== id);
        applyStoreSync(
          {
            products: nextProducts,
            ...(json.settings ? { settings: json.settings } : {}),
          },
          { deleteId: id }
        );
        await mirrorCloud(async () => {
          await deleteProductInCloud(id);
          if (json.settings) await saveSettingsInCloud(json.settings, {});
        });
        notify('تم حذف المنتج');
      } else {
        notify(json.error || 'تعذر حذف المنتج');
      }
    } catch (err) {
      onAsyncError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleDeleteAllProducts = async () => {
    setBulkBusy(true);
    try {
      const res = await fetch('/api/admin/products', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setConfirmClearAll(false);
        applyStoreSync(
          { products: [], ...(json.settings ? { settings: json.settings } : {}) },
          { clearAll: true }
        );
        await mirrorCloud(async () => {
          if (json.settings) {
            await saveSettingsInCloud(json.settings, { catalogCleared: true, deletedProductIds: [] });
          }
        });
        notify('تم مسح جميع المنتجات');
      } else {
        notify('تعذر مسح المنتجات');
      }
    } catch (err) {
      onAsyncError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setBulkBusy(false);
    }
  };

  const handleRestoreRealCatalog = async () => {
    setBulkBusy(true);
    try {
      const res = await fetch('/api/admin/catalog/restore', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.categories && json.products) {
        applyStoreSync(
          {
            categories: json.categories,
            products: json.products,
            ...(json.settings ? { settings: json.settings } : {}),
          },
          { restoreAll: true }
        );
        await mirrorCloud(async () => {
          if (json.settings) {
            await saveSettingsInCloud(json.settings, { catalogCleared: false, deletedProductIds: [] });
          }
        });
        notify('تم تحميل كتالوج السوبر ماركت الكامل');
      } else {
        notify(json.error || 'تعذر استعادة الكتالوج');
      }
    } catch (err) {
      onAsyncError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setBulkBusy(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    try {
      const res = await fetch('/api/admin/categories', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          name: newCategoryName.trim(),
          nameEn: newCategoryNameEn.trim() || newCategoryName.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.categories) {
        setNewCategoryName('');
        setNewCategoryNameEn('');
        applyStoreSync({
          categories: json.categories,
          ...(json.settings ? { settings: json.settings } : {}),
        });
        await mirrorCloud(async () => {
          if (json.category) await saveCategoryInCloud(json.category);
          if (json.settings) await saveSettingsInCloud(json.settings, {});
        });
        notify('تمت إضافة القسم');
      } else {
        notify(json.error || 'تعذر إضافة القسم');
      }
    } catch (err) {
      onAsyncError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleDeleteCategory = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/categories/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.categories) {
        const nextProducts =
          json.reassignedFromId && json.fallbackCategoryId
            ? (effectiveData?.products || []).map((p) =>
                p.categoryId === json.reassignedFromId
                  ? { ...p, categoryId: json.fallbackCategoryId }
                  : p
              )
            : effectiveData?.products;
        applyStoreSync({
          categories: json.categories,
          ...(nextProducts ? { products: nextProducts } : {}),
          ...(json.settings ? { settings: json.settings } : {}),
        });
        await mirrorCloud(async () => {
          await deleteCategoryInCloud(id);
          if (json.settings) await saveSettingsInCloud(json.settings, {});
        });
        notify('تم حذف القسم');
      } else {
        notify(json.error || 'تعذر حذف القسم');
      }
    } catch (err) {
      onAsyncError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const startEditCategory = (cat: Category) => {
    setEditingCatId(cat.id);
    setEditingCatName(cat.name);
    setEditingCatNameEn(cat.nameEn);
  };

  const handleSaveCategoryRename = async (id: string, name: string, nameEn: string) => {
    if (!name.trim()) return;
    try {
      const res = await fetch(`/api/admin/categories/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          name: name.trim(),
          nameEn: nameEn.trim() || name.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.categories) {
        setEditingCatId(null);
        applyStoreSync({
          categories: json.categories,
          ...(json.settings ? { settings: json.settings } : {}),
        });
        await mirrorCloud(async () => {
          if (json.category) await saveCategoryInCloud(json.category);
          if (json.settings) await saveSettingsInCloud(json.settings, {});
        });
        notify('تم تعديل اسم القسم بنجاح');
      } else {
        notify(json.error || 'تعذر تعديل اسم القسم');
      }
    } catch (err) {
      onAsyncError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleAddZone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newZoneName.trim()) return;
    try {
      const res = await fetch('/api/admin/zones', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          name: newZoneName.trim(),
          nameEn: newZoneNameEn.trim() || newZoneName.trim(),
          fee: Number(newZoneFee),
          eta: newZoneEta.trim() || '25 دقيقة',
          etaEn: newZoneEta.trim() || '25 mins',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.deliveryZones) {
        setNewZoneName('');
        setNewZoneNameEn('');
        applyStoreSync({
          deliveryZones: json.deliveryZones,
          ...(json.settings ? { settings: json.settings } : {}),
        });
        await mirrorCloud(async () => {
          if (json.zone) await saveZoneInCloud(json.zone);
          if (json.settings) await saveSettingsInCloud(json.settings, {});
        });
        notify('تمت إضافة منطقة التوصيل وحفظها في المتجر');
      } else {
        notify(json.error || 'تعذر إضافة منطقة التوصيل');
      }
    } catch (err) {
      onAsyncError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const startEditZone = (zone: DeliveryZone) => {
    setEditingZoneId(zone.id);
    setEditingZoneName(zone.name);
    setEditingZoneNameEn(zone.nameEn);
    setEditingZoneFee(String(zone.fee));
    setEditingZoneEta(zone.eta);
  };

  const handleSaveZoneEdit = async (zoneId: string) => {
    if (!editingZoneName.trim()) return;
    try {
      const res = await fetch(`/api/admin/zones/${zoneId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          name: editingZoneName.trim(),
          nameEn: editingZoneNameEn.trim() || editingZoneName.trim(),
          fee: Math.max(0, Number(editingZoneFee) || 0),
          eta: editingZoneEta.trim() || '25 دقيقة',
          etaEn: editingZoneEta.trim() || '25 mins',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.deliveryZones) {
        setEditingZoneId(null);
        applyStoreSync({
          deliveryZones: json.deliveryZones,
          ...(json.settings ? { settings: json.settings } : {}),
        });
        await mirrorCloud(async () => {
          if (json.zone) await saveZoneInCloud(json.zone);
          if (json.settings) await saveSettingsInCloud(json.settings, {});
        });
        notify('تم تعديل وحفظ منطقة التوصيل بنجاح');
      } else {
        notify(json.error || 'تعذر تعديل المنطقة');
      }
    } catch (err) {
      onAsyncError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleDeleteZone = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/zones/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.deliveryZones) {
        applyStoreSync({
          deliveryZones: json.deliveryZones,
          ...(json.settings ? { settings: json.settings } : {}),
        });
        await mirrorCloud(async () => {
          await deleteZoneInCloud(id);
          if (json.settings) await saveSettingsInCloud(json.settings, {});
        });
        notify('تم حذف منطقة التوصيل');
      } else {
        notify(json.error || 'تعذر حذف المنطقة');
      }
    } catch (err) {
      onAsyncError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleAddPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    const submittedCode = newPromoCode.trim().toUpperCase();
    if (!submittedCode) return;
    try {
      const res = await fetch('/api/admin/promos', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          code: submittedCode,
          type: newPromoType,
          value: Number(newPromoValue),
          minOrder: Number(newPromoMin),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.promoCodes) {
        setNewPromoCode('');
        setData((prev) => (prev ? { ...prev, promoCodes: json.promoCodes } : prev));
        const created =
          (json.promo as PromoCode | undefined) ||
          (json.promoCodes as PromoCode[]).find((p) => p.code.toUpperCase() === submittedCode);
        if (created) {
          await mirrorCloud(() => savePromoInCloud(created));
        }
        notify('تم إنشاء كود الخصم');
      } else {
        notify(json.error || 'تعذر إنشاء كود الخصم');
      }
    } catch (err) {
      onAsyncError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleTogglePromo = async (promo: PromoCode) => {
    try {
      const res = await fetch(`/api/admin/promos/${encodeURIComponent(promo.id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ active: !promo.active }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.promoCodes) {
        setData((prev) => (prev ? { ...prev, promoCodes: json.promoCodes } : prev));
        await mirrorCloud(() => savePromoInCloud({ ...promo, active: !promo.active }));
        notify(promo.active ? 'تم إيقاف كود الخصم' : 'تم تفعيل كود الخصم');
      }
    } catch (err) {
      onAsyncError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleDeletePromo = async (promo: PromoCode) => {
    try {
      const res = await fetch(`/api/admin/promos/${encodeURIComponent(promo.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.promoCodes) {
        setData((prev) => (prev ? { ...prev, promoCodes: json.promoCodes } : prev));
        const cloudKey = promo.code.toUpperCase().replace(/[^A-Z0-9_-]/g, '') || promo.id;
        await mirrorCloud(() => deletePromoInCloud(cloudKey));
        notify('تم حذف كود الخصم');
      }
    } catch (err) {
      onAsyncError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const saveSettingsNow = async (): Promise<boolean> => {
    if (!settingsDraft || !effectiveData) return false;
    setSettingsSaving(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(settingsDraft),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.settings) {
        if (res.status === 401) {
          onLogout();
          return false;
        }
        notify(json.error || 'تعذر حفظ الإعدادات. يرجى التأكد من البيانات.');
        return false;
      }

      let updatedCategories: Category[] | undefined;
      const syncedCategories: Category[] = [];
      if (tab === 'texts') {
        const changedCats = effectiveData.categories.filter((c) => {
          const d = catDrafts[c.id];
          return d && (d.name.trim() !== c.name || d.nameEn.trim() !== c.nameEn) && d.name.trim().length > 0;
        });
        for (const c of changedCats) {
          const d = catDrafts[c.id];
          const cRes = await fetch(`/api/admin/categories/${c.id}`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify({
              name: d.name.trim(),
              nameEn: d.nameEn.trim() || d.name.trim(),
            }),
          });
          const cJson = await cRes.json().catch(() => ({}));
          if (cRes.ok && cJson.categories) {
            updatedCategories = cJson.categories;
            if (cJson.category) syncedCategories.push(cJson.category as Category);
          }
        }
      }

      applyStoreSync({
        settings: json.settings,
        ...(updatedCategories ? { categories: updatedCategories } : {}),
      });
      await mirrorCloud(async () => {
        await saveSettingsInCloud(json.settings, {});
        for (const cat of syncedCategories) {
          await saveCategoryInCloud(cat);
        }
      });
      notify('تم حفظ جميع التغييرات وتحديث المتجر فوراً');
      return true;
    } catch (err) {
      onAsyncError(err instanceof Error ? err : new Error(String(err)));
      return false;
    } finally {
      setSettingsSaving(false);
    }
  };

  const handleConnectCloudSync = async () => {
    if (!effectiveData) return;
    setCloudSyncing(true);
    try {
      const signInRes = await signInCloudAdmin();
      if (!signInRes.ok) {
        notify(signInRes.error);
        return;
      }
      setCloudUserEmail(signInRes.email);
      await syncDashboardToCloud(effectiveData);
      notify('تم تفعيل الحفظ السحابي الدائم ومزامنة كل بيانات المتجر ومناطق التوصيل');
    } catch (err) {
      console.warn('Cloud connect sync error:', err);
      notify('تأكد من تسجيل الدخول ببريد الأدمن المصرّح له لتفعيل الحفظ السحابي');
    } finally {
      setCloudSyncing(false);
    }
  };

  const handleManualCloudSync = async () => {
    if (!effectiveData) return;
    setCloudSyncing(true);
    try {
      await syncDashboardToCloud(effectiveData);
      notify('تمت مزامنة كل إعدادات ومناطق ونصوص المتجر في السحابة بنجاح');
    } catch {
      notify('تعذر المزامنة السحابية. تأكد من صلاحيات الحساب.');
    } finally {
      setCloudSyncing(false);
    }
  };

  const handleDisconnectCloud = async () => {
    await signOutCloudAdmin();
    setCloudUserEmail(null);
    notify('تم فصل الجلسة السحابية');
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveSettingsNow();
  };

  const handleTopSaveClick = async () => {
    if (tab === 'settings' || tab === 'texts') {
      await saveSettingsNow();
      return;
    }
    if (tab === 'design' && designSaveRef.current) {
      setDesignHeaderSaving(true);
      try {
        await designSaveRef.current();
      } finally {
        setDesignHeaderSaving(false);
      }
    }
  };

  const updateUiCopyOverride = (targetLang: AppLang, key: UiCopyKey, value: string) => {
    setSettingsDraft((prev) => {
      if (!prev) return prev;
      const field = targetLang === 'en' ? 'uiTextEn' : 'uiTextAr';
      const currentMap = { ...(prev[field] || {}) };
      if (!value) {
        delete currentMap[key];
      } else {
        currentMap[key] = value;
      }
      return { ...prev, [field]: currentMap };
    });
  };

  const resetUiCopyOverride = (targetLang: AppLang, key: UiCopyKey) => {
    setSettingsDraft((prev) => {
      if (!prev) return prev;
      const field = targetLang === 'en' ? 'uiTextEn' : 'uiTextAr';
      const currentMap = { ...(prev[field] || {}) };
      delete currentMap[key];
      return { ...prev, [field]: currentMap };
    });
  };

  const handleChangePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecMsg(null);
    const res = await fetch('/api/admin/security/passcode', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ currentPasscode: curPass, newPasscode: newPass }),
    });
    const json = await res.json();
    if (!res.ok) {
      setSecMsg({ type: 'err', text: json.error || 'تعذر تغيير كلمة المرور.' });
    } else {
      setCurPass('');
      setNewPass('');
      setSecMsg({ type: 'ok', text: 'تم تحديث كلمة مرور الإدارة بنجاح.' });
    }
  };

  if (loading || !effectiveData || !settingsDraft) {
    return (
      <div className="min-h-screen bg-slate-50 p-8 flex items-center justify-center">
        <div className="text-sm font-medium text-slate-600">جاري تحميل لوحة التحكم...</div>
      </div>
    );
  }

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === tab)?.label || '';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-[260px] shrink-0 bg-white border-l border-slate-200 flex-col justify-between p-5">
        <div className="space-y-6">
          <div className="px-2 pt-1 flex items-center gap-2.5">
            <StoreLogo
              logo={effectiveData.settings.storeLogo}
              name={effectiveData.settings.storeName}
              size="sm"
            />
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-slate-900 truncate">
                {effectiveData.settings.storeName}
              </div>
              <div className="text-[11px] text-slate-500">لوحة الإدارة</div>
            </div>
          </div>

          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`w-full px-3 py-2.5 rounded-lg text-xs font-bold flex items-center gap-3 transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2 pt-4 border-t border-slate-100">
          <button
            type="button"
            onClick={onBackToStore}
            className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-800 flex items-center justify-center gap-2 hover:bg-slate-100 cursor-pointer transition-colors"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            <span>خروج للمتجر</span>
          </button>
          <p className="text-[11px] text-slate-400 text-center">
            الخروج يقفل لوحة الإدارة تلقائياً
          </p>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-black/50 flex justify-start"
          onClick={() => setSidebarOpen(false)}
        >
          <aside
            className="w-[260px] bg-white h-full p-5 flex flex-col justify-between"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-sm">{effectiveData.settings.storeName}</span>
                <button type="button" onClick={() => setSidebarOpen(false)} className="p-1 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="space-y-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setTab(item.id);
                        setSidebarOpen(false);
                      }}
                      className={`w-full px-3 py-2.5 rounded-lg text-xs font-bold flex items-center gap-3 cursor-pointer ${
                        active ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            <button
              type="button"
              onClick={onBackToStore}
              className="w-full py-2.5 rounded-lg text-xs font-bold text-slate-800 border border-slate-200 hover:bg-slate-50 flex items-center justify-center gap-2 cursor-pointer"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>خروج للمتجر</span>
            </button>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-5 md:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 cursor-pointer"
              aria-label="القائمة"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs md:text-sm truncate">
              <span className="text-slate-400">لوحة التحكم</span>
              <span className="text-slate-300">/</span>
              <span className="font-bold text-slate-900 truncate">{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {(tab === 'settings' || tab === 'texts' || tab === 'design') && (
              <button
                type="button"
                disabled={settingsSaving || designHeaderSaving}
                onClick={handleTopSaveClick}
                className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{settingsSaving || designHeaderSaving ? 'جاري الحفظ...' : 'حفظ التغييرات'}</span>
              </button>
            )}
            {tab === 'products' && (
              <button
                type="button"
                onClick={openNewProductModal}
                className="px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة منتج</span>
              </button>
            )}
            <button
              type="button"
              onClick={onBackToStore}
              title="خروج للمتجر مع قفل لوحة الإدارة تلقائياً"
              className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-800 hover:bg-slate-100 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>خروج</span>
            </button>
          </div>
        </header>

        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="fixed bottom-5 left-5 z-50 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-semibold shadow-lg flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 text-lime-400 shrink-0" />
            <span>{toast}</span>
          </motion.div>
        )}

        {/* Cloud Persistence Status Bar */}
        <div
          className={`px-5 md:px-8 py-2.5 border-b text-xs flex flex-wrap items-center justify-between gap-3 ${
            cloudUserEmail
              ? 'bg-emerald-50/80 border-emerald-200 text-emerald-900'
              : 'bg-amber-50/80 border-amber-200 text-amber-950'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {cloudUserEmail ? (
              <Cloud className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <CloudOff className="w-4 h-4 text-amber-600 shrink-0" />
            )}
            <span className="font-semibold truncate">
              {cloudUserEmail
                ? `الحفظ السحابي الدائم مفعّل (${cloudUserEmail}) — كل تعديل محفوظ في قاعدة البيانات على فيرسل والموبايل والكمبيوتر`
                : 'لتثبيت التعديلات للأبد على فيرسل والموبايل بدون رجوع أبداً، اربط حساب الإدارة السحابي:'}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {cloudUserEmail ? (
              <>
                <button
                  type="button"
                  disabled={cloudSyncing}
                  onClick={handleManualCloudSync}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${cloudSyncing ? 'animate-spin' : ''}`} />
                  <span>{cloudSyncing ? 'جاري المزامنة...' : 'مزامنة الكل الآن'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDisconnectCloud}
                  className="px-2.5 py-1.5 rounded-lg border border-emerald-300 text-emerald-800 hover:bg-emerald-100 font-semibold cursor-pointer"
                >
                  فصل
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={cloudSyncing}
                onClick={handleConnectCloudSync}
                className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white font-bold hover:bg-slate-800 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Cloud className="w-3.5 h-3.5" />
                <span>{cloudSyncing ? 'جاري الربط...' : 'تفعيل الحفظ السحابي الدائم (Google)'}</span>
              </button>
            )}
          </div>
        </div>

        <motion.main
          key={tab}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="p-5 md:p-8 max-w-[1280px] w-full mx-auto space-y-6"
        >

          {/* TAB 1: ORDERS */}
          {tab === 'orders' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                  <div className="text-xs text-slate-500">إجمالي المبيعات</div>
                  <div className="text-2xl font-extrabold font-mono-num text-slate-900">
                    {stats.revenue} {effectiveData.settings.currency}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                  <div className="text-xs text-slate-500">إجمالي الطلبات</div>
                  <div className="text-2xl font-extrabold font-mono-num text-slate-900">
                    {stats.totalOrders}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                  <div className="text-xs text-slate-500">طلبات نشطة</div>
                  <div className="text-2xl font-extrabold font-mono-num text-slate-900">
                    {stats.pendingCount}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                  <div className="text-xs text-slate-500">المنتجات بالمتجر</div>
                  <div className="text-2xl font-extrabold font-mono-num text-slate-900">
                    {stats.productsCount}
                  </div>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-sm font-bold text-slate-900">سجل الطلبات ({filteredOrders.length})</h2>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'all', label: 'الكل' },
                        { id: 'pending', label: 'جديد' },
                        { id: 'preparing', label: 'تجهيز' },
                        { id: 'on_the_way', label: 'في الطريق' },
                        { id: 'delivered', label: 'تم التوصيل' },
                      ] as const
                    ).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setOrderStatusFilter(s.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                          orderStatusFilter === s.id
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredOrders.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500">
                    لا توجد طلبات في هذه الحالة حالياً.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {filteredOrders.map((order) => {
                      const customerWaUrl = buildWhatsAppUrl(
                        order.customerPhone.startsWith('0')
                          ? `2${order.customerPhone}`
                          : order.customerPhone,
                        `أهلاً ${order.customerName}، بخصوص طلبك رقم #${order.orderNumber} من ${effectiveData.settings.storeName}`
                      );
                      return (
                        <div key={order.id} className="p-4 md:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70">
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2.5 text-xs">
                              <span className="font-mono-num font-bold text-slate-900">
                                #{order.orderNumber}
                              </span>
                              <span className="text-slate-300">·</span>
                              <span className="font-bold text-slate-900">{order.customerName}</span>
                              <span className="text-slate-300">·</span>
                              <span className="font-mono-num text-slate-600">{order.customerPhone}</span>
                              <span className="text-slate-300">·</span>
                              <span className="text-slate-600">{getPaymentLabel(order.paymentMethod, 'ar')}</span>
                            </div>

                            <div className="text-xs text-slate-500">
                              {order.zoneName} — {order.address}
                            </div>

                            <div className="text-xs text-slate-700 pt-1">
                              {order.items.map((i) => `${i.name} (×${i.quantity})`).join(' · ')}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 shrink-0">
                            <div className="text-left">
                              <div className="text-sm font-extrabold font-mono-num text-slate-900">
                                {order.total} {effectiveData.settings.currency}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {new Date(order.createdAt).toLocaleDateString('ar-EG')}
                              </div>
                            </div>

                            <select
                              value={order.status}
                              onChange={(e) => handleOrderStatus(order.id, e.target.value as OrderStatus)}
                              aria-label="تغيير حالة الطلب"
                              className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold outline-none cursor-pointer ${
                                ORDER_STATUS_META[order.status].cls
                              }`}
                            >
                              {Object.entries(ORDER_STATUS_META).map(([key, meta]) => (
                                <option key={key} value={key}>
                                  {meta.label}
                                </option>
                              ))}
                            </select>

                            <a
                              href={customerWaUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="مراسلة العميل على واتساب"
                              className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-emerald-600 hover:border-emerald-200"
                            >
                              <MessageCircle className="w-4 h-4" />
                            </a>

                            <button
                              type="button"
                              onClick={() => handleDeleteOrder(order.id)}
                              aria-label="حذف الطلب"
                              className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: PRODUCTS */}
          {tab === 'products' && (
            <div className="space-y-5">
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={prodSearch}
                    onChange={(e) => setProdSearch(e.target.value)}
                    placeholder="ابحث في المنتجات..."
                    className="w-full pr-9 pl-3 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-slate-500"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={prodCategoryFilter}
                    onChange={(e) => setProdCategoryFilter(e.target.value)}
                    className="px-3 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white outline-none"
                  >
                    <option value="all">كل الأقسام ({effectiveData.products.length})</option>
                    {effectiveData.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={handleRestoreRealCatalog}
                    className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50 whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    استعادة كتالوج السوبر ماركت
                  </button>

                  {effectiveData.products.length > 0 && !confirmClearAll && (
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => setConfirmClearAll(true)}
                      className="px-3 py-2 rounded-lg border border-red-200 bg-red-50 text-red-700 text-xs font-bold hover:bg-red-100 whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      مسح الكل
                    </button>
                  )}

                  {confirmClearAll && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={bulkBusy}
                        onClick={handleDeleteAllProducts}
                        className="px-3 py-2 rounded-lg bg-red-600 text-white text-xs font-bold hover:bg-red-700 whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        تأكيد مسح الكل
                      </button>
                      <button
                        type="button"
                        disabled={bulkBusy}
                        onClick={() => setConfirmClearAll(false)}
                        className="px-2.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                      >
                        إلغاء
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={openNewProductModal}
                    className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>منتج جديد</span>
                  </button>
                </div>
              </div>

              {filteredProducts.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
                  <p className="text-sm font-bold text-slate-800">لا توجد منتجات حالياً</p>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={openNewProductModal}
                      className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold cursor-pointer"
                    >
                      إضافة منتج
                    </button>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={handleRestoreRealCatalog}
                      className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                    >
                      تحميل كتالوج السوبر ماركت الكامل
                    </button>
                  </div>
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-right border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] text-slate-500 bg-slate-50/70">
                        <th className="py-3 px-4 font-semibold">المنتج</th>
                        <th className="py-3 px-4 font-semibold">الشركة</th>
                        <th className="py-3 px-4 font-semibold">القسم</th>
                        <th className="py-3 px-4 font-semibold">السعر</th>
                        <th className="py-3 px-4 font-semibold">المخزون</th>
                        <th className="py-3 px-4 font-semibold">التوفر</th>
                        <th className="py-3 px-4 font-semibold text-left">إجراءات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {filteredProducts.slice(0, adminProdLimit).map((p) => (
                        <tr key={p.id} className="hover:bg-slate-50/60">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3 min-w-[200px]">
                              <div className="w-11 h-11 rounded-lg overflow-hidden border border-slate-200 shrink-0">
                                <ProductVisual src={p.image} alt={p.name} className="w-full h-full" />
                              </div>
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900 truncate max-w-[240px]">
                                  {p.name}
                                </div>
                                <div className="text-[11px] text-slate-500 truncate max-w-[240px]">
                                  {p.nameEn} · {p.unit}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-slate-700 font-semibold whitespace-nowrap">
                            {p.brand || p.brandEn || '-'}
                          </td>
                          <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                            {categoryMap.get(p.categoryId) || '-'}
                          </td>
                          <td className="py-3 px-4 font-mono-num font-bold text-slate-900 whitespace-nowrap">
                            {p.price} {effectiveData.settings.currency}
                            {p.oldPrice && (
                              <span className="mr-1.5 text-[11px] font-normal line-through text-slate-400">
                                {p.oldPrice}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono-num text-slate-700">{p.stock}</td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleToggleInStock(p)}
                              className={`px-2.5 py-1 rounded-md text-[11px] font-bold border cursor-pointer ${
                                p.inStock
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-slate-100 text-slate-500 border-slate-200'
                              }`}
                            >
                              {p.inStock ? 'متوفر' : 'غير متوفر'}
                            </button>
                          </td>
                          <td className="py-3 px-4 text-left whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditProductModal(p)}
                                aria-label="تعديل المنتج"
                                className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteProduct(p.id)}
                                aria-label="حذف المنتج"
                                className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {filteredProducts.length > adminProdLimit && (
                    <div className="p-3 border-t border-slate-200 bg-slate-50/70 flex items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={() => setAdminProdLimit((v) => v + 60)}
                        className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        عرض المزيد ({filteredProducts.length - adminProdLimit} متبقي)
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: CATEGORIES, ZONES & PROMOS */}
          {tab === 'operations' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
              {/* Categories */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <h2 className="text-sm font-bold text-slate-900">أقسام المتجر (عربي / EN)</h2>
                <form onSubmit={handleAddCategory} className="space-y-2">
                  <input
                    type="text"
                    required
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="اسم القسم بالعربي..."
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-slate-500"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newCategoryNameEn}
                      onChange={(e) => setNewCategoryNameEn(e.target.value)}
                      placeholder="English name..."
                      className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-slate-500"
                    />
                    <button
                      type="submit"
                      className="px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold cursor-pointer"
                    >
                      إضافة
                    </button>
                  </div>
                </form>
                <div className="divide-y divide-slate-100">
                  {effectiveData.categories.map((cat) => (
                    <div key={cat.id} className="py-2.5 text-xs">
                      {editingCatId === cat.id ? (
                        <div className="space-y-2 py-1">
                          <input
                            type="text"
                            value={editingCatName}
                            onChange={(e) => setEditingCatName(e.target.value)}
                            placeholder="اسم القسم بالعربي"
                            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                          />
                          <input
                            type="text"
                            value={editingCatNameEn}
                            onChange={(e) => setEditingCatNameEn(e.target.value)}
                            placeholder="English name"
                            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleSaveCategoryRename(cat.id, editingCatName, editingCatNameEn)}
                              className="px-3 py-1 rounded bg-emerald-600 text-white font-bold cursor-pointer"
                            >
                              حفظ
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingCatId(null)}
                              className="px-3 py-1 rounded border border-slate-200 text-slate-600 cursor-pointer"
                            >
                              إلغاء
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="font-semibold text-slate-800">{cat.name}</div>
                            <div className="text-[11px] text-slate-400">{cat.nameEn}</div>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEditCategory(cat)}
                              className="p-1.5 text-slate-400 hover:text-slate-800 cursor-pointer"
                              aria-label="تعديل القسم"
                              title="تعديل اسم القسم"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCategory(cat.id)}
                              className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                              aria-label="حذف القسم"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Delivery Zones */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-emerald-600" />
                      <span>مناطق التوصيل والمواقع ({effectiveData.deliveryZones.length})</span>
                    </h2>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      أضف أو عدّل أو احذف أي منطقة على مزاجك (مثل مناطق مطروح وغيرها)
                    </p>
                  </div>
                </div>
                <form onSubmit={handleAddZone} className="space-y-2.5">
                  <input
                    type="text"
                    required
                    value={newZoneName}
                    onChange={(e) => setNewZoneName(e.target.value)}
                    placeholder="اسم المنطقة بالعربي (مثال: الرميلة / علم الروم)"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-slate-500"
                  />
                  <input
                    type="text"
                    value={newZoneNameEn}
                    onChange={(e) => setNewZoneNameEn(e.target.value)}
                    placeholder="Zone name in English (optional)"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-slate-500"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min="0"
                      required
                      value={newZoneFee}
                      onChange={(e) => setNewZoneFee(e.target.value)}
                      placeholder="سعر التوصيل"
                      className="px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none font-mono-num"
                    />
                    <input
                      type="text"
                      value={newZoneEta}
                      onChange={(e) => setNewZoneEta(e.target.value)}
                      placeholder="الوقت المتوقع"
                      className="px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>إضافة منطقة / مكان جديد</span>
                  </button>
                </form>

                <div className="divide-y divide-slate-100">
                  {effectiveData.deliveryZones.map((z) => (
                    <div key={z.id} className="py-2.5 text-xs">
                      {editingZoneId === z.id ? (
                        <div className="space-y-2 py-1 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                          <input
                            type="text"
                            value={editingZoneName}
                            onChange={(e) => setEditingZoneName(e.target.value)}
                            placeholder="اسم المنطقة بالعربي"
                            className="w-full px-2.5 py-1.5 border border-slate-300 bg-white rounded-lg text-xs"
                          />
                          <input
                            type="text"
                            value={editingZoneNameEn}
                            onChange={(e) => setEditingZoneNameEn(e.target.value)}
                            placeholder="English zone name"
                            className="w-full px-2.5 py-1.5 border border-slate-300 bg-white rounded-lg text-xs"
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="number"
                              min="0"
                              value={editingZoneFee}
                              onChange={(e) => setEditingZoneFee(e.target.value)}
                              placeholder="سعر التوصيل"
                              className="px-2.5 py-1.5 border border-slate-300 bg-white rounded-lg text-xs font-mono-num"
                            />
                            <input
                              type="text"
                              value={editingZoneEta}
                              onChange={(e) => setEditingZoneEta(e.target.value)}
                              placeholder="الوقت المتوقع"
                              className="px-2.5 py-1.5 border border-slate-300 bg-white rounded-lg text-xs"
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleSaveZoneEdit(z.id)}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700 cursor-pointer"
                            >
                              حفظ التعديل
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingZoneId(null)}
                              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 cursor-pointer"
                            >
                              إلغاء
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="font-semibold text-slate-800">{z.name}</div>
                            <div className="text-[11px] text-slate-500">
                              {z.fee} {effectiveData.settings.currency} · {z.eta}
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEditZone(z)}
                              className="p-1.5 text-slate-400 hover:text-slate-900 cursor-pointer"
                              aria-label="تعديل المنطقة"
                              title="تعديل اسم أو سعر المنطقة"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteZone(z.id)}
                              className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                              aria-label="حذف المنطقة"
                              title="حذف المنطقة"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Promo Codes */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <h2 className="text-sm font-bold text-slate-900">أكواد الخصم</h2>
                <form onSubmit={handleAddPromo} className="space-y-2.5">
                  <input
                    type="text"
                    required
                    value={newPromoCode}
                    onChange={(e) => setNewPromoCode(e.target.value.toUpperCase())}
                    placeholder="الكود (مثال: SAVE20)"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none font-mono-num uppercase"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <select
                      value={newPromoType}
                      onChange={(e) => setNewPromoType(e.target.value as 'percent' | 'fixed')}
                      className="px-2 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="percent">نسبة %</option>
                      <option value="fixed">مبلغ ثابت</option>
                    </select>
                    <input
                      type="number"
                      min="1"
                      required
                      value={newPromoValue}
                      onChange={(e) => setNewPromoValue(e.target.value)}
                      placeholder="القيمة"
                      className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg font-mono-num"
                    />
                    <input
                      type="number"
                      min="0"
                      value={newPromoMin}
                      onChange={(e) => setNewPromoMin(e.target.value)}
                      placeholder="حد أدنى"
                      className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg font-mono-num"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2 rounded-lg bg-slate-900 text-white text-xs font-bold cursor-pointer"
                  >
                    إضافة كود خصم
                  </button>
                </form>

                <div className="divide-y divide-slate-100">
                  {effectiveData.promoCodes.map((promo) => (
                    <div key={promo.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <div className="font-mono-num font-bold text-slate-900">{promo.code}</div>
                        <div className="text-[11px] text-slate-500">
                          خصم {promo.value}
                          {promo.type === 'percent' ? '%' : ` ${effectiveData.settings.currency}`} · حد أدنى{' '}
                          {promo.minOrder}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleTogglePromo(promo)}
                          className={`px-2 py-1 rounded text-[11px] font-bold border cursor-pointer ${
                            promo.active
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-slate-100 text-slate-500 border-slate-200'
                          }`}
                        >
                          {promo.active ? 'مفعل' : 'متوقف'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePromo(promo)}
                          className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                          aria-label="حذف الكود"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: DESIGN STUDIO */}
          {tab === 'design' && (
            <DesignStudioTab
              themes={effectiveData.themes}
              settings={effectiveData.settings}
              authToken={authToken}
              onSyncStore={(patch) => applyStoreSync(patch)}
              onNotify={notify}
              onAsyncError={onAsyncError}
              onRegisterSave={registerDesignSave}
            />
          )}

          {/* TAB 4B: FULL SITE TEXTS & NAMES EDITOR */}
          {tab === 'texts' && (
            <form onSubmit={handleSaveSettings} className="space-y-6 max-w-5xl">
              {/* Card 1: Core Storefront Hero, Store Name & Announcement Copy */}
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">النصوص الرئيسية وأسماء الواجهة</h2>
                    <p className="text-xs text-slate-500">
                      عدّل أي كلمة أو جملة رئيسية في الموقع (اسم المتجر، العنوان الرئيسي مثل "كل مقاضي السوبر ماركت المصري..."، الوصف، الأزرار، والفوتر)
                    </p>
                  </div>
                  <button
                    type="submit"
                    disabled={settingsSaving}
                    className="px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Save className="w-4 h-4" />
                    <span>{settingsSaving ? 'جاري الحفظ...' : 'حفظ جميع النصوص'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">اسم الموقع / البراند (عربي)</label>
                    <input
                      type="text"
                      required
                      value={settingsDraft.storeName}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, storeName: e.target.value })}
                      className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-slate-500"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">Store Name (English)</label>
                    <input
                      type="text"
                      value={settingsDraft.storeNameEn}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, storeNameEn: e.target.value })}
                      className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-slate-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">الجملة الصغيرة أعلى البانر (عربي)</label>
                    <input
                      type="text"
                      value={settingsDraft.heroKicker}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, heroKicker: e.target.value })}
                      className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-slate-500"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">Hero Kicker (English)</label>
                    <input
                      type="text"
                      value={settingsDraft.heroKickerEn}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, heroKickerEn: e.target.value })}
                      className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-slate-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">العنوان الرئيسي الكبير (عربي)</label>
                    <textarea
                      rows={2}
                      value={settingsDraft.heroHeadline}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, heroHeadline: e.target.value })}
                      className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-slate-500 resize-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">Hero Headline (English)</label>
                    <textarea
                      rows={2}
                      value={settingsDraft.heroHeadlineEn}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, heroHeadlineEn: e.target.value })}
                      className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-slate-500 resize-none"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">الوصف الفرعي تحت العنوان (عربي)</label>
                    <textarea
                      rows={2}
                      value={settingsDraft.heroSubheadline}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, heroSubheadline: e.target.value })}
                      className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-slate-500 resize-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">Hero Subheadline (English)</label>
                    <textarea
                      rows={2}
                      value={settingsDraft.heroSubheadlineEn}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, heroSubheadlineEn: e.target.value })}
                      className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-slate-500 resize-none"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">نص الزر الرئيسي في البانر (عربي)</label>
                    <input
                      type="text"
                      value={settingsDraft.heroCtaLabel}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, heroCtaLabel: e.target.value })}
                      className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-slate-500"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">Hero Button Label (English)</label>
                    <input
                      type="text"
                      value={settingsDraft.heroCtaLabelEn}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, heroCtaLabelEn: e.target.value })}
                      className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-slate-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">نص شريط الإعلان العلوي (عربي)</label>
                    <input
                      type="text"
                      value={settingsDraft.announcementText}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, announcementText: e.target.value })}
                      className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-slate-500"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">Announcement Text (English)</label>
                    <input
                      type="text"
                      value={settingsDraft.announcementTextEn}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, announcementTextEn: e.target.value })}
                      className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-slate-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">مدة التوصيل المعروضة (عربي)</label>
                    <input
                      type="text"
                      value={settingsDraft.deliveryTimeEstimate}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, deliveryTimeEstimate: e.target.value })}
                      className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-slate-500"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">Delivery ETA (English)</label>
                    <input
                      type="text"
                      value={settingsDraft.deliveryTimeEstimateEn}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, deliveryTimeEstimateEn: e.target.value })}
                      className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-slate-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">نص الفوتر أسفل الموقع (عربي)</label>
                    <input
                      type="text"
                      value={settingsDraft.footerNote}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, footerNote: e.target.value })}
                      className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-slate-500"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">Footer Note (English)</label>
                    <input
                      type="text"
                      value={settingsDraft.footerNoteEn}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, footerNoteEn: e.target.value })}
                      className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-slate-500"
                    />
                  </div>
                </div>
              </div>

              {/* Card 2: Category Names Editor */}
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">تعديل أسماء الأقسام ومناطق التوصيل في الموقع</h2>
                    <p className="text-xs text-slate-500">
                      غيّر اسم أي قسم بالعربي أو الإنجليزي واضغط حفظ بجانبه ليظهر فوراً للعملاء
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('operations')}
                    className="px-3.5 py-2 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs font-bold hover:bg-emerald-100 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>تعديل وإضافة مناطق التوصيل والمواقع</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {effectiveData.categories.map((cat) => {
                    const draft = catDrafts[cat.id] || { name: cat.name, nameEn: cat.nameEn };
                    return (
                      <div
                        key={cat.id}
                        className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2"
                      >
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={draft.name}
                            onChange={(e) =>
                              setCatDrafts((prev) => ({
                                ...prev,
                                [cat.id]: { ...draft, name: e.target.value },
                              }))
                            }
                            placeholder="اسم القسم عربي"
                            className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none"
                          />
                          <input
                            type="text"
                            value={draft.nameEn}
                            onChange={(e) =>
                              setCatDrafts((prev) => ({
                                ...prev,
                                [cat.id]: { ...draft, nameEn: e.target.value },
                              }))
                            }
                            placeholder="English Name"
                            className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none"
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-400 font-mono-num">{cat.id}</span>
                          <button
                            type="button"
                            onClick={() => handleSaveCategoryRename(cat.id, draft.name, draft.nameEn)}
                            className="px-3 py-1 rounded bg-slate-900 text-white font-bold hover:bg-slate-800 cursor-pointer"
                          >
                            حفظ القسم
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Card 3: Every UI Label, Button, Step, Marquee & AI Text */}
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">تعديل كل الأزرار والعناوين والرسائل في الموقع</h2>
                    <p className="text-xs text-slate-500">
                      ابحث عن أي كلمة موجودة في المتجر وعدّلها بحرية تامة، أو أعدها للنص الافتراضي في أي وقت
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="search"
                        value={textSearch}
                        onChange={(e) => setTextSearch(e.target.value)}
                        placeholder="ابحث عن أي نص..."
                        className="pr-8 pl-3 py-1.5 text-xs border border-slate-200 rounded-lg outline-none w-48"
                      />
                    </div>
                    <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden text-xs font-bold">
                      <button
                        type="button"
                        onClick={() => setTextEditLang('ar')}
                        className={`px-3 py-1.5 cursor-pointer ${
                          textEditLang === 'ar' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600'
                        }`}
                      >
                        النصوص العربية
                      </button>
                      <button
                        type="button"
                        onClick={() => setTextEditLang('en')}
                        className={`px-3 py-1.5 cursor-pointer ${
                          textEditLang === 'en' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600'
                        }`}
                      >
                        English Texts
                      </button>
                    </div>
                  </div>
                </div>

                <div className="space-y-6">
                  {UI_COPY_GROUPS.map((group) => {
                    const q = textSearch.trim().toLowerCase();
                    const overrideMap =
                      textEditLang === 'en' ? settingsDraft.uiTextEn || {} : settingsDraft.uiTextAr || {};
                    const items = group.items.filter((item) => {
                      if (!q) return true;
                      const defVal = UI_COPY[textEditLang][item.key] || '';
                      const curVal = overrideMap[item.key] || '';
                      return (
                        item.label.toLowerCase().includes(q) ||
                        defVal.toLowerCase().includes(q) ||
                        curVal.toLowerCase().includes(q) ||
                        item.key.toLowerCase().includes(q)
                      );
                    });
                    if (items.length === 0) return null;

                    return (
                      <div key={group.title} className="space-y-3">
                        <h3 className="text-xs font-extrabold text-slate-900 bg-slate-100 px-3 py-1.5 rounded-lg">
                          {group.title}
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {items.map((item) => {
                            const defaultVal = UI_COPY[textEditLang][item.key];
                            const currentVal =
                              overrideMap[item.key] !== undefined ? overrideMap[item.key] : defaultVal;
                            const isCustomized =
                              overrideMap[item.key] !== undefined && overrideMap[item.key] !== defaultVal;
                            return (
                              <div key={item.key} className="space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <label className="text-[11px] font-bold text-slate-700">{item.label}</label>
                                  {isCustomized && (
                                    <button
                                      type="button"
                                      onClick={() => resetUiCopyOverride(textEditLang, item.key)}
                                      className="inline-flex items-center gap-1 text-[10px] text-slate-500 hover:text-slate-900 cursor-pointer"
                                      title="إعادة للافتراضي"
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                      <span>افتراضي</span>
                                    </button>
                                  )}
                                </div>
                                <input
                                  type="text"
                                  value={currentVal}
                                  onChange={(e) =>
                                    updateUiCopyOverride(textEditLang, item.key, e.target.value)
                                  }
                                  className={`w-full px-3 py-2 text-xs border rounded-lg outline-none focus:border-slate-500 ${
                                    isCustomized ? 'border-emerald-400 bg-emerald-50/30' : 'border-slate-200'
                                  }`}
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-slate-100">
                  <button
                    type="submit"
                    disabled={settingsSaving}
                    className="px-6 py-3 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer inline-flex items-center gap-2"
                  >
                    <Save className="w-4 h-4" />
                    <span>{settingsSaving ? 'جاري الحفظ...' : 'حفظ جميع التعديلات'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={settingsSaving}
                    onClick={async () => {
                      if (await saveSettingsNow()) {
                        onBackToStore();
                      }
                    }}
                    className="px-5 py-3 rounded-lg border border-slate-200 text-slate-800 text-xs font-bold hover:bg-slate-100 disabled:opacity-50 cursor-pointer inline-flex items-center gap-2"
                  >
                    <ArrowRight className="w-4 h-4" />
                    <span>حفظ وخروج للمتجر</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* TAB 5: STORE, LOGO & WHATSAPP SETTINGS */}
          {tab === 'settings' && (
            <form
              onSubmit={handleSaveSettings}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-6 max-w-4xl"
            >
              <div className="border-b border-slate-100 pb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">إعدادات المتجر واللوجو والواتساب</h2>
                  <p className="text-xs text-slate-500">
                    غيّر اسم الموقع، لوجو المتجر، رقم الواتساب، واللغة الافتراضية (عربي / إنجليزي)
                  </p>
                </div>

                <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsDraft.isStoreOpen}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, isStoreOpen: e.target.checked })
                    }
                    className="rounded border-slate-300"
                  />
                  <span>{settingsDraft.isStoreOpen ? 'المتجر مفتوح' : 'المتجر مغلق'}</span>
                </label>
              </div>

              {/* Logo Studio */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <StoreLogo
                      logo={settingsDraft.storeLogo}
                      name={settingsDraft.storeName}
                      size="lg"
                    />
                    <div>
                      <div className="text-xs font-bold text-slate-900">لوجو الموقع</div>
                      <div className="text-[11px] text-slate-500">اختر أيقونة جاهزة أو ارفع صورة لوجو خاص بك</div>
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>رفع لوجو من جهازك</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) =>
                        handleFileImageUpload(e, (url) =>
                          setSettingsDraft({ ...settingsDraft, storeLogo: url })
                        )
                      }
                      className="hidden"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {BUILTIN_LOGOS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSettingsDraft({ ...settingsDraft, storeLogo: item.id })}
                      className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                        settingsDraft.storeLogo === item.id
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <StoreLogo logo={item.id} name={item.labelAr} size="sm" glow={false} />
                      <span>{item.labelAr}</span>
                    </button>
                  ))}
                </div>

                <input
                  type="text"
                  value={settingsDraft.storeLogo}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, storeLogo: e.target.value })
                  }
                  placeholder="أو الصق رابط صورة اللوجو هنا..."
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg outline-none font-mono-num"
                />
              </div>

              {/* Hero Media Uploader (Image or Video from Phone / PC) */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                      <Film className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        صورة أو فيديو البانر الرئيسي (من الموبايل أو الكمبيوتر)
                      </div>
                      <div className="text-[11px] text-slate-500">
                        ارفع صورة أو فيديو MP4 / WebM / MOV من جهازك ليظهر في البانر الرئيسي، أو اتركه فارغاً لإخفاء مربع الصورة
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{heroUploading ? 'جاري الرفع...' : 'رفع صورة أو فيديو من جهازك'}</span>
                      <input
                        type="file"
                        accept="image/*,video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v"
                        disabled={heroUploading}
                        onChange={handleHeroMediaUpload}
                        className="hidden"
                      />
                    </label>

                    {settingsDraft.heroImage.trim() !== '' && (
                      <button
                        type="button"
                        onClick={() => {
                          setHeroUploadError('');
                          setSettingsDraft({ ...settingsDraft, heroImage: '' });
                        }}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-white border border-red-200 text-red-600 text-xs font-bold hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف الميديا</span>
                      </button>
                    )}
                  </div>
                </div>

                {heroUploadError && (
                  <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-600">
                    {heroUploadError}
                  </div>
                )}

                {settingsDraft.heroImage.trim() ? (
                  <div className="relative rounded-lg overflow-hidden border border-slate-200 bg-black/5 max-h-56">
                    {isVideoMedia(settingsDraft.heroImage) ? (
                      <video
                        src={settingsDraft.heroImage}
                        autoPlay
                        muted
                        loop
                        playsInline
                        controls
                        className="w-full max-h-56 object-cover bg-black"
                      />
                    ) : (
                      <img
                        src={settingsDraft.heroImage}
                        alt="معاينة البانر الرئيسي"
                        referrerPolicy="no-referrer"
                        className="w-full max-h-56 object-cover"
                      />
                    )}
                  </div>
                ) : (
                  <div className="p-4 rounded-lg border border-dashed border-slate-300 bg-white text-center text-xs text-slate-500">
                    لا توجد صورة أو فيديو حالياً — يظهر البانر الرئيسي بتصميم كامل متحرك بدون مربع جانبي.
                  </div>
                )}

                <input
                  type="text"
                  value={settingsDraft.heroImage}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, heroImage: e.target.value })
                  }
                  placeholder="أو الصق رابط صورة أو فيديو مباشرة هنا (اختياري)..."
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg outline-none font-mono-num"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">اسم الموقع (عربي)</label>
                  <input
                    type="text"
                    required
                    value={settingsDraft.storeName}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, storeName: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg outline-none focus:border-slate-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">Store Name (English)</label>
                  <input
                    type="text"
                    value={settingsDraft.storeNameEn}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, storeNameEn: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg outline-none focus:border-slate-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">
                    رقم الواتساب (بالكود الدولي بدون +)
                  </label>
                  <input
                    type="text"
                    required
                    value={settingsDraft.whatsappNumber}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, whatsappNumber: e.target.value })
                    }
                    placeholder="201000000000"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg outline-none focus:border-slate-500 font-mono-num"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">اللغة الافتراضية للمتجر</label>
                  <select
                    value={settingsDraft.defaultLang}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, defaultLang: e.target.value as AppLang })
                    }
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white outline-none"
                  >
                    <option value="ar">العربية (RTL)</option>
                    <option value="en">English (LTR)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">العملة (عربي / EN)</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={settingsDraft.currency}
                      onChange={(e) =>
                        setSettingsDraft({ ...settingsDraft, currency: e.target.value })
                      }
                      className="px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none"
                    />
                    <input
                      type="text"
                      value={settingsDraft.currencyEn}
                      onChange={(e) =>
                        setSettingsDraft({ ...settingsDraft, currencyEn: e.target.value })
                      }
                      className="px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">
                    الحد الأدنى للشحن المجاني
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={settingsDraft.freeDeliveryThreshold}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        freeDeliveryThreshold: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg outline-none font-mono-num"
                  />
                </div>
              </div>

              <div className="space-y-3 pt-2 border-t border-slate-100">
                <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsDraft.showAnnouncement}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, showAnnouncement: e.target.checked })
                    }
                  />
                  <span>عرض شريط الإعلان العلوي</span>
                </label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={settingsDraft.announcementText}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, announcementText: e.target.value })
                    }
                    placeholder="نص الإعلان بالعربي..."
                    className="px-3.5 py-2.5 text-xs border border-slate-200 rounded-lg outline-none"
                  />
                  <input
                    type="text"
                    value={settingsDraft.announcementTextEn}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, announcementTextEn: e.target.value })
                    }
                    placeholder="Announcement in English..."
                    className="px-3.5 py-2.5 text-xs border border-slate-200 rounded-lg outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">الشريط الترحيبي الصغير (عربي)</label>
                  <input
                    type="text"
                    value={settingsDraft.heroKicker}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, heroKicker: e.target.value })
                    }
                    className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">Hero Kicker (English)</label>
                  <input
                    type="text"
                    value={settingsDraft.heroKickerEn}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, heroKickerEn: e.target.value })
                    }
                    className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">العنوان الرئيسي (عربي)</label>
                  <input
                    type="text"
                    value={settingsDraft.heroHeadline}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, heroHeadline: e.target.value })
                    }
                    className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">Hero Headline (English)</label>
                  <input
                    type="text"
                    value={settingsDraft.heroHeadlineEn}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, heroHeadlineEn: e.target.value })
                    }
                    className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">الوصف الفرعي (عربي)</label>
                  <textarea
                    rows={2}
                    value={settingsDraft.heroSubheadline}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, heroSubheadline: e.target.value })
                    }
                    className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none resize-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">Subheadline (English)</label>
                  <textarea
                    rows={2}
                    value={settingsDraft.heroSubheadlineEn}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, heroSubheadlineEn: e.target.value })
                    }
                    className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none resize-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">نص الزر الرئيسي (عربي)</label>
                  <input
                    type="text"
                    value={settingsDraft.heroCtaLabel}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, heroCtaLabel: e.target.value })
                    }
                    className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">Hero CTA (English)</label>
                  <input
                    type="text"
                    value={settingsDraft.heroCtaLabelEn}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, heroCtaLabelEn: e.target.value })
                    }
                    className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">مدة التوصيل (عربي)</label>
                  <input
                    type="text"
                    value={settingsDraft.deliveryTimeEstimate}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, deliveryTimeEstimate: e.target.value })
                    }
                    className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">Delivery Time (English)</label>
                  <input
                    type="text"
                    value={settingsDraft.deliveryTimeEstimateEn}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, deliveryTimeEstimateEn: e.target.value })
                    }
                    className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">نص الفوتر (عربي)</label>
                  <input
                    type="text"
                    value={settingsDraft.footerNote}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, footerNote: e.target.value })
                    }
                    className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">Footer Note (English)</label>
                  <input
                    type="text"
                    value={settingsDraft.footerNoteEn}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, footerNoteEn: e.target.value })
                    }
                    className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">Instagram</label>
                  <input
                    type="text"
                    value={settingsDraft.instagramHandle}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, instagramHandle: e.target.value })
                    }
                    className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">TikTok</label>
                  <input
                    type="text"
                    value={settingsDraft.tiktokHandle}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, tiktokHandle: e.target.value })
                    }
                    className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
                <button
                  type="submit"
                  disabled={settingsSaving}
                  className="px-6 py-3 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer inline-flex items-center gap-2 transition-colors"
                >
                  <Save className="w-4 h-4" />
                  <span>{settingsSaving ? 'جاري الحفظ...' : 'حفظ جميع الإعدادات'}</span>
                </button>
                <button
                  type="button"
                  disabled={settingsSaving}
                  onClick={async () => {
                    if (await saveSettingsNow()) {
                      onBackToStore();
                    }
                  }}
                  className="px-5 py-3 rounded-lg border border-slate-200 text-slate-800 text-xs font-bold hover:bg-slate-100 disabled:opacity-50 cursor-pointer inline-flex items-center gap-2 transition-colors"
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>حفظ وخروج للمتجر</span>
                </button>
              </div>
            </form>
          )}

          {/* TAB 6: SECURITY */}
          {tab === 'security' && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-lg space-y-5">
              <div className="space-y-1">
                <h2 className="text-base font-bold text-slate-900">أمان لوحة التحكم</h2>
                <p className="text-xs text-slate-500">
                  تغيير كلمة المرور السرية الخاصة بالدخول إلى لوحة الإدارة.
                </p>
              </div>

              {effectiveData.envPasscodeActive ? (
                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 leading-relaxed">
                  كلمة مرور الإدارة مضبوطة حالياً عبر متغير البيئة <code className="font-mono-num font-bold">ADMIN_PASSCODE</code> في إعدادات السيرفر. لتغييرها، عدّل قيمة المتغير من لوحة الأسرار.
                </div>
              ) : (
                <form onSubmit={handleChangePasscode} className="space-y-4">
                  {secMsg && (
                    <div
                      className={`p-3 rounded-lg text-xs border ${
                        secMsg.type === 'ok'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-red-50 text-red-600 border-red-200'
                      }`}
                    >
                      {secMsg.text}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">كلمة المرور الحالية</label>
                    <input
                      type="password"
                      required
                      value={curPass}
                      onChange={(e) => setCurPass(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg outline-none font-mono-num"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">كلمة المرور الجديدة</label>
                    <input
                      type="password"
                      required
                      minLength={4}
                      value={newPass}
                      onChange={(e) => setNewPass(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg outline-none font-mono-num"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
                  >
                    تحديث كلمة المرور
                  </button>
                </form>
              )}
            </div>
          )}
        </motion.main>
      </div>

      {/* Add / Edit Product Modal */}
      {productModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setProductModalOpen(false)}
        >
          <motion.div
            initial={{ opacity: 0, x: -24 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="bg-white rounded-xl border border-slate-200 w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {editingProduct ? 'تعديل المنتج' : 'إضافة منتج جديد'}
              </h3>
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {pError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-600">
                {pError}
              </div>
            )}

            <form onSubmit={handleSaveProduct} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">اسم المنتج (عربي) *</label>
                  <input
                    type="text"
                    required
                    value={pName}
                    onChange={(e) => setPName(e.target.value)}
                    placeholder="مثال: أفوكادو هاس طازج"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-slate-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">Product Name (English)</label>
                  <input
                    type="text"
                    value={pNameEn}
                    onChange={(e) => setPNameEn(e.target.value)}
                    placeholder="e.g. Lay's Bar-B-Q Chips"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-slate-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">الشركة / البراند (عربي)</label>
                  <input
                    type="text"
                    value={pBrand}
                    onChange={(e) => setPBrand(e.target.value)}
                    placeholder="مثال: شيبسي / ليز / أوريو"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-slate-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">Brand / Company (EN)</label>
                  <input
                    type="text"
                    value={pBrandEn}
                    onChange={(e) => setPBrandEn(e.target.value)}
                    placeholder="e.g. Lay's / Doritos / Oreo"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-slate-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">القسم *</label>
                  <select
                    value={pCategory}
                    onChange={(e) => setPCategory(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white outline-none"
                  >
                    {effectiveData.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">السعر *</label>
                    <input
                      type="number"
                      step="0.5"
                      min="1"
                      required
                      value={pPrice}
                      onChange={(e) => setPPrice(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none font-mono-num"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">قبل الخصم</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={pOldPrice}
                      onChange={(e) => setPOldPrice(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none font-mono-num"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">الوحدة (عربي)</label>
                    <input
                      type="text"
                      value={pUnit}
                      onChange={(e) => setPUnit(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">Unit (EN)</label>
                    <input
                      type="text"
                      value={pUnitEn}
                      onChange={(e) => setPUnitEn(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">المخزون</label>
                    <input
                      type="number"
                      min="0"
                      value={pStock}
                      onChange={(e) => setPStock(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none font-mono-num"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">شارة (اختياري)</label>
                    <input
                      type="text"
                      value={pBadge}
                      onChange={(e) => setPBadge(e.target.value)}
                      placeholder="طازج اليوم"
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-5">
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pInStock}
                    onChange={(e) => setPInStock(e.target.checked)}
                  />
                  <span>متوفر للبيع</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pFeatured}
                    onChange={(e) => setPFeatured(e.target.checked)}
                  />
                  <span>منتج مميز</span>
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">وصف المنتج (عربي)</label>
                  <textarea
                    rows={2}
                    value={pDesc}
                    onChange={(e) => setPDesc(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none resize-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">Description (English)</label>
                  <textarea
                    rows={2}
                    value={pDescEn}
                    onChange={(e) => setPDescEn(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none resize-none"
                  />
                </div>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700">صورة المنتج</label>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>رفع صورة من جهازك</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => handleFileImageUpload(e, setPImage)}
                      className="hidden"
                    />
                  </label>
                </div>

                <input
                  type="text"
                  value={pImage}
                  onChange={(e) => setPImage(e.target.value)}
                  placeholder="أو الصق رابط الصورة هنا..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none font-mono-num"
                />

                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {BUILTIN_PRODUCT_IMAGES.slice(0, 6).map((img) => (
                    <button
                      key={img.url}
                      type="button"
                      onClick={() => setPImage(img.url)}
                      className={`aspect-[4/3] rounded-lg overflow-hidden border-2 cursor-pointer ${
                        pImage === img.url ? 'border-slate-900' : 'border-transparent opacity-75 hover:opacity-100'
                      }`}
                    >
                      <ProductVisual src={img.url} alt={img.label} className="w-full h-full" />
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setProductModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={pSaving}
                  className="px-5 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  {pSaving ? 'جاري الحفظ...' : editingProduct ? 'حفظ التعديلات' : 'إضافة المنتج'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </div>
  );
}
