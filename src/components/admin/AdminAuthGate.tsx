import { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';

interface AdminAuthGateProps {
  needsSetup: boolean;
  onAuthenticated: (token: string) => void;
  onBackToStore: () => void;
}

export function AdminAuthGate({
  needsSetup,
  onAuthenticated,
  onBackToStore,
}: AdminAuthGateProps) {
  const [passcode, setPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (passcode.trim().length < 4) {
      setError('يجب أن تتكون كلمة المرور من 4 أحرف أو أرقام على الأقل.');
      return;
    }

    setLoading(true);
    try {
      const endpoint = needsSetup ? '/api/admin/setup' : '/api/admin/login';
      let res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      // If setup returned 409 or login returned 400, automatically try opposite endpoint
      if (!res.ok && (res.status === 409 || res.status === 400)) {
        const altEndpoint = needsSetup ? '/api/admin/login' : '/api/admin/setup';
        const altRes = await fetch(altEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: passcode.trim() }),
        });
        if (altRes.ok) {
          res = altRes;
        }
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token) {
        setError(data.error || 'تعذر تسجيل الدخول. كلمة المرور الافتراضية هي admin1234');
      } else {
        setPasscode('');
        onAuthenticated(data.token);
      }
    } catch {
      setError('حدث خطأ في الاتصال بالسيرفر. يرجى المحاولة مرة أخرى.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#07080B] text-slate-100 flex flex-col justify-between p-6 relative overflow-hidden">
      <motion.div
        animate={{ x: [0, 24, -12, 0], y: [0, -18, 12, 0], scale: [1, 1.08, 0.95, 1] }}
        transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -top-28 -right-28 w-80 h-80 rounded-full blur-3xl opacity-20 pointer-events-none"
        style={{ backgroundColor: '#C8FF00' }}
      />
      <motion.div
        animate={{ x: [0, -24, 14, 0], y: [0, 16, -14, 0], scale: [1, 0.94, 1.06, 1] }}
        transition={{ duration: 12, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -bottom-28 -left-28 w-80 h-80 rounded-full blur-3xl opacity-15 pointer-events-none"
        style={{ backgroundColor: '#00F0FF' }}
      />

      <div className="max-w-md w-full mx-auto pt-4 relative z-10">
        <motion.button
          type="button"
          whileHover={{ x: 3 }}
          whileTap={{ scale: 0.96 }}
          onClick={onBackToStore}
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-400 hover:text-white transition-colors cursor-pointer"
        >
          <ArrowRight className="w-4 h-4" />
          <span>العودة إلى المتجر / Back to Store</span>
        </motion.button>
      </div>

      <main className="max-w-md w-full mx-auto my-auto relative z-10">
        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
          className="bg-[#10131A] border border-[#232A38] rounded-2xl p-8 space-y-6 shadow-2xl"
        >
          <div className="space-y-2">
            <motion.div
              initial={{ scale: 0.85, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: 0.08, type: 'spring', stiffness: 360, damping: 24 }}
              className="w-11 h-11 rounded-xl bg-[#171C26] border border-[#232A38] flex items-center justify-center"
            >
              {needsSetup ? (
                <ShieldCheck className="w-5 h-5 text-[#C8FF00]" />
              ) : (
                <Lock className="w-5 h-5 text-[#C8FF00]" />
              )}
            </motion.div>
            <h1 className="text-xl font-bold text-white">
              {needsSetup ? 'تفعيل دخول لوحة التحكم' : 'تسجيل دخول لوحة التحكم'}
            </h1>
            <p className="text-xs leading-relaxed text-slate-400">
              {needsSetup
                ? 'لأول مرة فقط: أدخل كلمة المرور الخاصة بك لتفعيل وحماية لوحة التحكم والدخول فوراً.'
                : 'أدخل كلمة المرور السرية للوصول إلى إدارة المتجر والتصميم.'}
            </p>
          </div>

          {error && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-400"
            >
              {error}
            </motion.div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="admin-passcode" className="text-xs font-semibold text-slate-300 block">
                كلمة المرور / Passcode
              </label>
              <div className="relative">
                <input
                  id="admin-passcode"
                  type={showPasscode ? 'text' : 'password'}
                  required
                  autoFocus
                  autoComplete={needsSetup ? 'new-password' : 'current-password'}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="••••"
                  className="w-full px-3.5 py-3 pl-10 text-sm bg-[#07080B] border border-[#232A38] rounded-xl text-white outline-none focus:border-[#C8FF00] font-mono-num transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPasscode((v) => !v)}
                  aria-label={showPasscode ? 'إخفاء' : 'إظهار'}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  {showPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-slate-400 leading-normal">
                كلمة المرور الافتراضية: <span className="font-mono text-[#C8FF00] font-bold">admin1234</span>
              </p>
            </div>

            <motion.button
              type="submit"
              disabled={loading}
              whileHover={{ scale: 1.015 }}
              whileTap={{ scale: 0.97 }}
              className="w-full py-3 px-4 rounded-xl bg-[#C8FF00] text-[#07080B] font-extrabold text-sm hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer relative overflow-hidden"
              style={{ boxShadow: '0 0 20px rgba(200, 255, 0, 0.25)' }}
            >
              {loading
                ? 'جاري التحقق...'
                : needsSetup
                  ? 'تفعيل والدخول للوحة التحكم'
                  : 'دخول لوحة التحكم'}
            </motion.button>
          </form>
        </motion.div>
      </main>

      <div className="text-center text-xs text-slate-600 relative z-10">
        وصول مقيد لمالك المتجر فقط
      </div>
    </div>
  );
}
