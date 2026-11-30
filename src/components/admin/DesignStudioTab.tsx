import { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Check, Monitor, Palette, Plus, Save, Smartphone, Trash2 } from 'lucide-react';
import type {
  GlowIntensity,
  LayoutMode,
  PublicStorePayload,
  RadiusStyle,
  StoreSettings,
  ThemePreset,
  ThemeTokens,
} from '../../types/store';
import {
  deleteThemeInCloud,
  isCloudSyncReady,
  saveSettingsInCloud,
  saveThemeInCloud,
} from '../../services/firestoreStore';
import { StoreLogo } from '../StoreLogo';

interface DesignStudioTabProps {
  themes: ThemePreset[];
  settings: StoreSettings;
  authToken: string;
  onSyncStore: (patch: Partial<PublicStorePayload>) => void;
  onNotify: (msg: string) => void;
  onAsyncError: (err: Error) => void;
  onRegisterSave?: (fn: (() => Promise<void>) | null) => void;
}

const TOKEN_FIELDS: { key: keyof Omit<ThemeTokens, 'isDark'>; label: string }[] = [
  { key: 'bg', label: 'خلفية الصفحة' },
  { key: 'surface', label: 'خلفية الكروت' },
  { key: 'surfaceAlt', label: 'خلفية ثانوية' },
  { key: 'ink', label: 'النص الأساسي' },
  { key: 'muted', label: 'النص الفرعي' },
  { key: 'accent', label: 'لون النيون الأساسي' },
  { key: 'accentSecondary', label: 'لون الإضاءة الثاني' },
  { key: 'accentInk', label: 'نص داخل الزر' },
  { key: 'border', label: 'لون الحدود' },
];

export function DesignStudioTab({
  themes,
  settings,
  authToken,
  onSyncStore,
  onNotify,
  onAsyncError,
  onRegisterSave,
}: DesignStudioTabProps) {
  const activeTheme = themes.find((t) => t.id === settings.activeThemeId) || themes[0];

  const [selectedId, setSelectedId] = useState(activeTheme.id);
  const editingTheme = themes.find((t) => t.id === selectedId) || activeTheme;

  const [draftLayout, setDraftLayout] = useState<LayoutMode>(editingTheme.layoutMode);
  const [draftRadius, setDraftRadius] = useState<RadiusStyle>(editingTheme.radiusStyle);
  const [draftGlow, setDraftGlow] = useState<GlowIntensity>(editingTheme.glowIntensity || 'neon');
  const [draftTokens, setDraftTokens] = useState<ThemeTokens>(editingTheme.tokens);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [newThemeName, setNewThemeName] = useState('');
  const [newThemeSubtitle, setNewThemeSubtitle] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraftLayout(editingTheme.layoutMode);
    setDraftRadius(editingTheme.radiusStyle);
    setDraftGlow(editingTheme.glowIntensity || 'neon');
    setDraftTokens(editingTheme.tokens);
  }, [editingTheme]);

  const activateTheme = async (themeId: string) => {
    setSaving(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ activeThemeId: themeId }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.settings) {
        setSelectedId(themeId);
        onSyncStore({ settings: json.settings });
        if (isCloudSyncReady()) {
          void saveSettingsInCloud(json.settings, {}).catch((e) =>
            console.warn('Cloud sync warning:', e)
          );
        }
        onNotify('تم حفظ وتطبيق التصميم الجديد على المتجر فوراً');
      } else {
        onNotify(json.error || 'تعذر تفعيل التصميم');
      }
    } catch (err) {
      onAsyncError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateCurrentTheme = useCallback(async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/themes/${editingTheme.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          layoutMode: draftLayout,
          radiusStyle: draftRadius,
          glowIntensity: draftGlow,
          tokens: draftTokens,
          activate: true,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.themes && json.settings) {
        onSyncStore({ themes: json.themes, settings: json.settings });
        if (isCloudSyncReady()) {
          if (json.theme) {
            void saveThemeInCloud(json.theme).catch((e) => console.warn('Cloud sync warning:', e));
          }
          void saveSettingsInCloud(json.settings, {}).catch((e) =>
            console.warn('Cloud sync warning:', e)
          );
        }
        onNotify('تم حفظ تعديلات التصميم وتفعيله على المتجر');
      } else {
        onNotify(json.error || 'تعذر حفظ تعديلات التصميم');
      }
    } catch (err) {
      onAsyncError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setSaving(false);
    }
  }, [
    authToken,
    draftGlow,
    draftLayout,
    draftRadius,
    draftTokens,
    editingTheme.id,
    onAsyncError,
    onNotify,
    onSyncStore,
  ]);

  useEffect(() => {
    if (!onRegisterSave) return;
    onRegisterSave(handleUpdateCurrentTheme);
    return () => onRegisterSave(null);
  }, [onRegisterSave, handleUpdateCurrentTheme]);

  const handleCreateCustomTheme = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newThemeName.trim()) return;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/themes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          name: newThemeName.trim(),
          nameEn: newThemeName.trim(),
          subtitle: newThemeSubtitle.trim() || 'تصميم مخصص للمتجر',
          layoutMode: draftLayout,
          radiusStyle: draftRadius,
          glowIntensity: draftGlow,
          tokens: draftTokens,
          activate: true,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.theme && json.themes && json.settings) {
        setNewThemeName('');
        setNewThemeSubtitle('');
        setSelectedId(json.theme.id);
        onSyncStore({ themes: json.themes, settings: json.settings });
        if (isCloudSyncReady()) {
          void saveThemeInCloud(json.theme).catch((e) => console.warn('Cloud sync warning:', e));
          void saveSettingsInCloud(json.settings, {}).catch((e) =>
            console.warn('Cloud sync warning:', e)
          );
        }
        onNotify('تم إنشاء التصميم الجديد وتفعيله على المتجر');
      } else {
        onNotify(json.error || 'تعذر إنشاء التصميم');
      }
    } catch (err) {
      onAsyncError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTheme = async (themeId: string) => {
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/themes/${themeId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.themes && json.settings) {
        if (selectedId === themeId && json.themes[0]) setSelectedId(json.themes[0].id);
        onSyncStore({ themes: json.themes, settings: json.settings });
        if (isCloudSyncReady()) {
          void deleteThemeInCloud(themeId).catch((e) => console.warn('Cloud sync warning:', e));
          void saveSettingsInCloud(json.settings, {}).catch((e) =>
            console.warn('Cloud sync warning:', e)
          );
        }
        onNotify('تم حذف التصميم المخصص');
      } else {
        onNotify(json.error || 'تعذر حذف التصميم');
      }
    } catch (err) {
      onAsyncError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setSaving(false);
    }
  };

  const previewRadius =
    draftRadius === 'sharp' ? '4px' : draftRadius === 'soft' ? '20px' : '12px';

  return (
    <div className="space-y-8">
      {/* Section 1: Theme Library */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              مكتبة التصميمات والديزاينات ({themes.length})
            </h2>
            <p className="text-xs text-slate-500">
              اختر أي ديزاين جاهز لتطبيق ألوانه وتخطيطه فوراً على المتجر، أو عدّل الألوان واضغط حفظ.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={handleUpdateCurrentTheme}
            className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>حفظ وتفعيل التصميم المحدد</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {themes.map((theme, idx) => {
            const isActive = theme.id === settings.activeThemeId;
            const isSelected = theme.id === editingTheme.id;
            return (
              <motion.div
                key={theme.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                whileHover={{ y: -3 }}
                transition={{ duration: 0.22, delay: Math.min(idx * 0.025, 0.2), ease: [0.16, 1, 0.3, 1] }}
                onClick={() => setSelectedId(theme.id)}
                className={`border rounded-xl p-4 cursor-pointer transition-colors space-y-3 bg-white ${
                  isSelected
                    ? 'border-slate-900 ring-1 ring-slate-900 shadow-sm'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                {/* Swatch Strip */}
                <div
                  className="h-20 rounded-lg border p-3 flex flex-col justify-between relative overflow-hidden"
                  style={{
                    backgroundColor: theme.tokens.bg,
                    borderColor: theme.tokens.border,
                    color: theme.tokens.ink,
                  }}
                >
                  {theme.glowIntensity !== 'none' && (
                    <div
                      className="absolute -top-6 -left-6 w-20 h-20 rounded-full blur-xl opacity-35 pointer-events-none"
                      style={{ backgroundColor: theme.tokens.accent }}
                    />
                  )}
                  <div className="relative flex items-center justify-between">
                    <span className="text-xs font-bold">{settings.storeName}</span>
                    <span
                      className="px-2 py-0.5 text-[10px] font-bold rounded"
                      style={{
                        backgroundColor: theme.tokens.accent,
                        color: theme.tokens.accentInk,
                      }}
                    >
                      شراء
                    </span>
                  </div>
                  <div className="relative flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {[
                        theme.tokens.bg,
                        theme.tokens.surface,
                        theme.tokens.accent,
                        theme.tokens.accentSecondary,
                      ].map((hex, i) => (
                        <span
                          key={i}
                          className="w-4 h-4 rounded-full border border-white/25"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    <span className="text-[10px] font-mono-num opacity-75">
                      {theme.layoutMode}
                    </span>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900 truncate">{theme.name}</h3>
                    <span className="text-[11px] font-mono-num text-slate-500 shrink-0">
                      {theme.tokens.isDark ? 'Dark' : 'Light'} · {theme.glowIntensity}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 line-clamp-1">{theme.subtitle}</p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={saving || isActive}
                    onClick={(e) => {
                      e.stopPropagation();
                      activateTheme(theme.id);
                    }}
                    className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-slate-900 text-white hover:bg-slate-800'
                    }`}
                  >
                    {isActive && <Check className="w-3.5 h-3.5" />}
                    <span>{isActive ? 'مُفعّل حالياً' : 'تفعيل التصميم'}</span>
                  </button>

                  {!theme.isBuiltIn && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteTheme(theme.id);
                      }}
                      aria-label="حذف التصميم"
                      className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* Section 2: Customizer & Desktop/Mobile Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
            <Palette className="w-5 h-5 text-slate-700" />
            <div>
              <h3 className="text-base font-bold text-slate-900">تخصيص التصميم: {editingTheme.name}</h3>
              <p className="text-xs text-slate-500">
                عدّل التخطيط، الإضاءة النيون، والألوان ثم اضغط حفظ لتفعيله على المتجر
              </p>
            </div>
          </div>

          {/* Layout, Radius & Neon Glow Controls */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 block">تخطيط الكمبيوتر</label>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'grid', label: 'شبكة' },
                    { id: 'bento', label: 'بينتو' },
                    { id: 'express', label: 'سريع' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setDraftLayout(item.id)}
                    className={`py-2 px-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                      draftLayout === item.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 block">استدارة الحواف</label>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'sharp', label: 'حادة' },
                    { id: 'modern', label: 'وسط' },
                    { id: 'soft', label: 'ناعمة' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setDraftRadius(item.id)}
                    className={`py-2 px-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                      draftRadius === item.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 block">إضاءة النيون</label>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'none', label: 'بدون' },
                    { id: 'subtle', label: 'هادئة' },
                    { id: 'neon', label: 'نيون' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setDraftGlow(item.id)}
                    className={`py-2 px-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                      draftGlow === item.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Color Pickers */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">لوحة الألوان</span>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftTokens.isDark}
                  onChange={(e) => setDraftTokens({ ...draftTokens, isDark: e.target.checked })}
                  className="rounded border-slate-300"
                />
                <span>وضع ليلي (Dark Mode)</span>
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {TOKEN_FIELDS.map((field) => (
                <div key={field.key} className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-600 block">{field.label}</label>
                  <div className="flex items-center gap-2 border border-slate-200 rounded-lg p-1.5 bg-slate-50">
                    <input
                      type="color"
                      value={draftTokens[field.key]}
                      onChange={(e) =>
                        setDraftTokens({ ...draftTokens, [field.key]: e.target.value })
                      }
                      className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent p-0"
                    />
                    <input
                      type="text"
                      value={draftTokens[field.key]}
                      onChange={(e) =>
                        setDraftTokens({ ...draftTokens, [field.key]: e.target.value })
                      }
                      className="w-full text-[11px] font-mono-num bg-transparent outline-none text-slate-800"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={saving}
              onClick={handleUpdateCurrentTheme}
              className="px-5 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-bold flex items-center gap-2 hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>حفظ وتفعيل التعديلات على &quot;{editingTheme.name}&quot;</span>
            </button>
          </div>

          {/* Save as a brand-new preset */}
          <form onSubmit={handleCreateCustomTheme} className="pt-4 border-t border-slate-200 space-y-3">
            <div className="text-xs font-bold text-slate-800">حفظ كتصميم جديد في المكتبة</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={newThemeName}
                onChange={(e) => setNewThemeName(e.target.value)}
                placeholder="اسم التصميم الجديد"
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-slate-500"
              />
              <input
                type="text"
                value={newThemeSubtitle}
                onChange={(e) => setNewThemeSubtitle(e.target.value)}
                placeholder="وصف مختصر للتصميم"
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-slate-500"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg border border-slate-900 text-slate-900 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-slate-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة وتفعيل كتصميم جديد</span>
            </button>
          </form>
        </div>

        {/* Live Desktop & Mobile Dual Preview */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800">معاينة حية للتصميم</span>
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => setPreviewDevice('desktop')}
                className={`px-2.5 py-1 rounded text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                  previewDevice === 'desktop' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>كمبيوتر</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewDevice('mobile')}
                className={`px-2.5 py-1 rounded text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                  previewDevice === 'mobile' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>موبايل</span>
              </button>
            </div>
          </div>

          <div className="flex justify-center">
            <motion.div
              layout
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              className={`border overflow-hidden p-4 space-y-4 relative ${
                previewDevice === 'mobile' ? 'w-[270px]' : 'w-full'
              }`}
              style={{
                backgroundColor: draftTokens.bg,
                color: draftTokens.ink,
                borderColor: draftTokens.border,
                borderRadius: previewRadius,
                boxShadow:
                  draftGlow === 'neon'
                    ? `0 0 28px -8px ${draftTokens.accent}55`
                    : undefined,
              }}
            >
              {draftGlow === 'neon' && (
                <div
                  className="absolute -top-12 -right-12 w-32 h-32 rounded-full blur-2xl opacity-30 pointer-events-none"
                  style={{ backgroundColor: draftTokens.accent }}
                />
              )}

              {/* Mini Header */}
              <div
                className="relative pb-3 border-b flex items-center justify-between"
                style={{ borderColor: draftTokens.border }}
              >
                <div className="flex items-center gap-2">
                  <StoreLogo
                    logo={settings.storeLogo}
                    name={settings.storeName}
                    accentColor={draftTokens.accent}
                    accentInk={draftTokens.accentInk}
                    glow={draftGlow !== 'none'}
                    size="sm"
                  />
                  <span className="text-xs font-extrabold">{settings.storeName}</span>
                </div>
                <span
                  className="px-2.5 py-1 text-[10px] font-bold"
                  style={{
                    backgroundColor: draftTokens.accent,
                    color: draftTokens.accentInk,
                    borderRadius: previewRadius,
                  }}
                >
                  السلة · 2
                </span>
              </div>

              {/* Mini Hero */}
              <div
                className="relative p-3.5 border space-y-2"
                style={{
                  backgroundColor: draftTokens.surface,
                  borderColor: draftTokens.border,
                  borderRadius: previewRadius,
                }}
              >
                <div className="text-[10px] font-bold" style={{ color: draftTokens.accent }}>
                  {settings.heroKicker}
                </div>
                <div className="text-xs font-extrabold leading-snug">{settings.heroHeadline}</div>
                <div
                  className="inline-block px-3 py-1 text-[10px] font-bold"
                  style={{
                    backgroundColor: draftTokens.accent,
                    color: draftTokens.accentInk,
                    borderRadius: previewRadius,
                  }}
                >
                  {settings.heroCtaLabel}
                </div>
              </div>

              {/* Mini Product Cards */}
              <div className="relative grid grid-cols-2 gap-2.5">
                {[1, 2].map((i) => (
                  <div
                    key={i}
                    className="border p-2 space-y-1.5"
                    style={{
                      backgroundColor: draftTokens.surface,
                      borderColor: draftTokens.border,
                      borderRadius: previewRadius,
                    }}
                  >
                    <div
                      className="h-14 w-full"
                      style={{
                        backgroundColor: draftTokens.surfaceAlt,
                        borderRadius: previewRadius,
                      }}
                    />
                    <div className="text-[10px] font-bold truncate">منتج طازج {i}</div>
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-mono-num font-bold">
                        120 {settings.currency}
                      </span>
                      <span
                        className="px-1.5 py-0.5 text-[9px] font-bold"
                        style={{
                          backgroundColor: draftTokens.accent,
                          color: draftTokens.accentInk,
                          borderRadius: previewRadius,
                        }}
                      >
                        + أضف
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          </div>
        </div>
      </div>
    </div>
  );
}
