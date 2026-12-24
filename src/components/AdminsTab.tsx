import { useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  MessageCircle,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  AdminAccount,
  AdminPermissions,
  AdminRole,
} from '../data/services';
import {
  bumpUsernameSlot,
  DEFAULT_ADMIN_USERNAME,
  isValidUsernameFormat,
  mapAuthErrorMessage,
  normalizeUsername,
  provisionAuthAccountWithoutSwitchingSession,
} from '../firebase';
import {
  buildAccountCredentialsWhatsAppUrl,
  createAdminAccountInFirestore,
  deleteAdminAccountFromFirestore,
  updateAdminAccountInFirestore,
} from '../services/requestsApi';
import { EmailPasswordSetupBanner } from './EmailPasswordSetupBanner';

interface AdminsTabProps {
  admins: AdminAccount[];
  isOwnerGoogle: boolean;
  currentUid: string;
  onAdminsChanged: (next: AdminAccount[]) => void;
}

interface CreatedShareBanner {
  name: string;
  phone: string;
  roleLabel: string;
  username: string;
  password: string;
}

export function AdminsTab({
  admins,
  isOwnerGoogle,
  currentUid,
  onAdminsChanged,
}: AdminsTabProps) {
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<AdminRole>('sub_admin');
  const [permissions, setPermissions] = useState<AdminPermissions>({
    orders: true,
    technicians: false,
    finance: false,
    partners: false,
  });

  const [busy, setBusy] = useState(false);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsProviderSetup, setNeedsProviderSetup] = useState(false);
  const [createdBanner, setCreatedBanner] = useState<CreatedShareBanner | null>(null);
  const [copiedBanner, setCopiedBanner] = useState(false);

  const hasSuperAdminUsernameAccount = admins.some((a) => a.role === 'super_admin');

  const prefillPrimarySuperAdmin = () => {
    setRole('super_admin');
    setDisplayName('المدير العام');
    setUsername(DEFAULT_ADMIN_USERNAME);
    setPermissions({ orders: true, technicians: true, finance: true, partners: true });
    setError(null);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNeedsProviderSetup(false);
    setCreatedBanner(null);

    const cleanName = displayName.trim();
    const cleanUser = normalizeUsername(username);
    if (cleanName.length < 2) {
      setError('اكتب اسم المسؤول أو المشرف.');
      return;
    }
    if (!isValidUsernameFormat(cleanUser)) {
      setError(
        'اسم المستخدم يجب أن يكون من 3 إلى 32 حرفاً إنجليزياً أو رقماً بدون مسافات (مثال: ahmed10260).'
      );
      return;
    }
    if (password.length < 8) {
      setError('كلمة المرور يجب أن تكون 8 أحرف أو أرقام على الأقل.');
      return;
    }
    if (admins.some((a) => a.username === cleanUser)) {
      setError('اسم المستخدم موجود بالفعل في قائمة الإدارة.');
      return;
    }

    const finalRole: AdminRole = isOwnerGoogle ? role : 'sub_admin';
    const finalPerms: AdminPermissions =
      finalRole === 'super_admin'
        ? { orders: true, technicians: true, finance: true, partners: true }
        : permissions;

    if (
      finalRole === 'sub_admin' &&
      !finalPerms.orders &&
      !finalPerms.technicians &&
      !finalPerms.finance &&
      !finalPerms.partners
    ) {
      setError('اختر صلاحية واحدة على الأقل للمشرف الفرعي.');
      return;
    }

    setBusy(true);
    try {
      const newUid = await provisionAuthAccountWithoutSwitchingSession(
        cleanUser,
        password,
        { allowSlotFallback: true }
      );
      const created = await createAdminAccountInFirestore({
        uid: newUid,
        username: cleanUser,
        displayName: cleanName,
        phone: phone.trim(),
        role: finalRole,
        permissions: finalPerms,
      });
      onAdminsChanged([created, ...admins]);
      setCreatedBanner({
        name: cleanName,
        phone: phone.trim(),
        roleLabel: finalRole === 'super_admin' ? 'مدير عام' : 'إدارة فرعية',
        username: cleanUser,
        password,
      });
      setDisplayName('');
      setPhone('');
      setUsername('');
      setPassword('');
      setRole('sub_admin');
      setPermissions({ orders: true, technicians: false, finance: false, partners: false });
    } catch (err) {
      const msg = mapAuthErrorMessage(err);
      if (msg === 'OPERATION_NOT_ALLOWED') {
        setNeedsProviderSetup(true);
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (admin: AdminAccount) => {
    setBusyUid(admin.uid);
    setError(null);
    try {
      await updateAdminAccountInFirestore(admin.uid, {
        displayName: admin.displayName,
        phone: admin.phone,
        role: admin.role,
        active: !admin.active,
        permissions: admin.permissions,
      });
      onAdminsChanged(
        admins.map((a) => (a.uid === admin.uid ? { ...a, active: !a.active } : a))
      );
    } catch {
      setError('تعذر تحديث حالة الحساب.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleTogglePermission = async (
    admin: AdminAccount,
    key: keyof AdminPermissions
  ) => {
    if (admin.role === 'super_admin') return;
    const nextPerms: AdminPermissions = {
      ...admin.permissions,
      [key]: !admin.permissions[key],
    };
    setBusyUid(admin.uid);
    setError(null);
    try {
      await updateAdminAccountInFirestore(admin.uid, {
        displayName: admin.displayName,
        phone: admin.phone,
        role: admin.role,
        active: admin.active,
        permissions: nextPerms,
      });
      onAdminsChanged(
        admins.map((a) =>
          a.uid === admin.uid ? { ...a, permissions: nextPerms } : a
        )
      );
    } catch {
      setError('تعذر تحديث الصلاحيات.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleDelete = async (admin: AdminAccount) => {
    setBusyUid(admin.uid);
    setError(null);
    try {
      await deleteAdminAccountFromFirestore(admin.uid);
      if (admin.username) {
        await bumpUsernameSlot(admin.username);
      }
      onAdminsChanged(admins.filter((a) => a.uid !== admin.uid));
      setConfirmDeleteUid(null);
    } catch {
      setError('تعذر حذف حساب المشرف.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleCopyCredentials = async () => {
    if (!createdBanner) return;
    const text = `بيانات الدخول — شركة الماسة للخدمات الفنية\nالاسم: ${createdBanner.name}\nالدور: ${createdBanner.roleLabel}\nاسم المستخدم: ${createdBanner.username}\nكلمة المرور: ${createdBanner.password}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedBanner(true);
      setTimeout(() => setCopiedBanner(false), 2000);
    } catch {
      // Clipboard may be restricted in some browsers
    }
  };

  return (
    <div className="space-y-6">
      {needsProviderSetup && <EmailPasswordSetupBanner />}

      {isOwnerGoogle && !hasSuperAdminUsernameAccount && (
        <div className="p-4 sm:p-5 rounded-xl bg-[#F0F9FF] border border-[#BAE6FD] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-sm sm:text-base font-bold text-[#0B192C] inline-flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#0369A1]" aria-hidden="true" />
              <span>إنشاء حساب المدير العام باسم مستخدم وكلمة مرور</span>
            </h2>
            <p className="text-xs text-[#334155]">
              يمكنك الآن تفعيل الدخول السريع باسم المستخدم{' '}
              <strong dir="ltr">{DEFAULT_ADMIN_USERNAME}</strong> وكلمة مرور تختارها
              بنفسك (دون حفظها كنص داخل الكود).
            </p>
          </div>
          <button
            type="button"
            onClick={prefillPrimarySuperAdmin}
            className="h-10 px-4 text-xs sm:text-sm font-semibold text-white bg-[#0369A1] hover:bg-[#075985] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            تجهيز بيانات المدير العام
          </button>
        </div>
      )}

      {createdBanner && (
        <div className="p-4 sm:p-5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-display text-sm font-bold text-[#065F46]">
              تم إنشاء حساب ({createdBanner.roleLabel}) بنجاح — انسخ أو أرسل البيانات الآن
            </div>
            <button
              type="button"
              onClick={() => setCreatedBanner(null)}
              className="text-xs text-[#047857] hover:underline cursor-pointer"
            >
              إخفاء
            </button>
          </div>
          <div className="text-xs sm:text-sm text-[#064E3B] space-y-1">
            <div>
              اسم المستخدم:{' '}
              <strong dir="ltr" className="tabular-nums">
                {createdBanner.username}
              </strong>
            </div>
            <div>
              كلمة المرور:{' '}
              <strong dir="ltr" className="tabular-nums">
                {createdBanner.password}
              </strong>
            </div>
            <p className="text-xs text-[#047857]">
              لن تُعرض كلمة المرور مرة أخرى لحماية الحساب؛ احفظها أو أرسلها الآن.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyCredentials()}
              className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#065F46] bg-white border border-[#A7F3D0] rounded-lg cursor-pointer"
            >
              {copiedBanner ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedBanner ? 'تم النسخ' : 'نسخ بيانات الدخول'}</span>
            </button>
            {createdBanner.phone && (
              <a
                href={buildAccountCredentialsWhatsAppUrl(
                  createdBanner.phone,
                  createdBanner.name,
                  createdBanner.roleLabel,
                  createdBanner.username,
                  createdBanner.password
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>إرسال على واتساب</span>
              </a>
            )}
          </div>
        </div>
      )}

      {/* Create form */}
      <form
        onSubmit={(e) => void handleCreate(e)}
        className="p-5 rounded-xl bg-[#F7F8FA] border border-[#E2E8F0] space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-[#0B192C] inline-flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-[#0369A1]" aria-hidden="true" />
            <span>
              {role === 'super_admin' && isOwnerGoogle
                ? 'إنشاء حساب مدير عام'
                : 'إضافة حساب إدارة فرعية / مشرف تحتك'}
            </span>
          </h2>
          {isOwnerGoogle && (
            <select
              aria-label="نوع الحساب"
              value={role}
              onChange={(e) => setRole(e.target.value as AdminRole)}
              className="h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs font-medium cursor-pointer"
            >
              <option value="sub_admin">إدارة فرعية (مشرف بصلاحيات محددة)</option>
              <option value="super_admin">مدير عام (كامل الصلاحيات)</option>
            </select>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="الاسم (مثال: أ/ محمود)"
            className="h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm"
          />
          <input
            type="tel"
            dir="ltr"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="رقم واتساب (اختياري)"
            className="h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm text-right tabular-nums"
          />
          <input
            type="text"
            dir="ltr"
            autoComplete="off"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="اسم المستخدم (إنجليزي)"
            className="h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm text-right"
          />
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              dir="ltr"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="كلمة المرور (8+ أحرف)"
              className="w-full h-10 pr-3 pl-9 bg-white border border-[#CBD5E1] rounded-lg text-sm text-right"
            />
            <button
              type="button"
              aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0B192C] cursor-pointer"
            >
              {showPassword ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {(role === 'sub_admin' || !isOwnerGoogle) && (
          <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm text-[#334155]">
            <span className="font-semibold text-[#0B192C]">صلاحيات المشرف:</span>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={permissions.orders}
                onChange={(e) =>
                  setPermissions((p) => ({ ...p, orders: e.target.checked }))
                }
                className="w-4 h-4 accent-[#0369A1]"
              />
              <span>الطلبات وتوجيه الفنيين</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={permissions.technicians}
                onChange={(e) =>
                  setPermissions((p) => ({ ...p, technicians: e.target.checked }))
                }
                className="w-4 h-4 accent-[#0369A1]"
              />
              <span>الفنيون والعقود</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={permissions.finance}
                onChange={(e) =>
                  setPermissions((p) => ({ ...p, finance: e.target.checked }))
                }
                className="w-4 h-4 accent-[#0369A1]"
              />
              <span>المالية والنسب</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(permissions.partners)}
                onChange={(e) =>
                  setPermissions((p) => ({ ...p, partners: e.target.checked }))
                }
                className="w-4 h-4 accent-[#0369A1]"
              />
              <span>المعارض والشركاء</span>
            </label>
          </div>
        )}

        {error && (
          <p className="text-xs text-[#B91C1C]" role="alert">
            {error}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0369A1] hover:bg-[#075985] rounded-lg cursor-pointer disabled:opacity-60"
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>إنشاء حساب الإدارة</span>
          </button>
        </div>
      </form>

      {/* Accounts list */}
      <div className="space-y-3">
        <h2 className="font-display text-base font-bold text-[#0B192C] inline-flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#0369A1]" aria-hidden="true" />
          <span>حسابات الإدارة المسجلة ({admins.length})</span>
        </h2>

        {admins.length === 0 ? (
          <div className="text-center py-8 text-sm text-[#526071] border border-dashed border-[#CBD5E1] rounded-xl">
            لم يتم إضافة أسماء مستخدمين للإدارة بعد.
          </div>
        ) : (
          <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-xl px-4">
            {admins.map((admin) => {
              const isBusyRow = busyUid === admin.uid;
              const isSelf = admin.uid === currentUid;
              const canModify =
                !isSelf && (isOwnerGoogle || admin.role === 'sub_admin');

              return (
                <div
                  key={admin.uid}
                  className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`font-semibold ${
                          admin.role === 'super_admin'
                            ? 'text-[#0369A1]'
                            : 'text-[#334155]'
                        }`}
                      >
                        {admin.role === 'super_admin' ? 'مدير عام' : 'إدارة فرعية'}
                      </span>
                      <span className="text-[#CBD5E1]">·</span>
                      <span
                        className={`font-semibold ${
                          admin.active ? 'text-[#047857]' : 'text-[#B91C1C]'
                        }`}
                      >
                        {admin.active ? 'مفعّل' : 'موقوف'}
                      </span>
                      <span className="text-[#CBD5E1]">·</span>
                      <span className="font-semibold text-[#0B192C]" dir="ltr">
                        @{admin.username}
                      </span>
                    </div>

                    <h3 className="font-display text-sm sm:text-base font-bold text-[#0B192C]">
                      {admin.displayName}
                      {admin.phone ? ` · ${admin.phone}` : ''}
                    </h3>

                    {admin.role === 'sub_admin' && (
                      <div className="flex flex-wrap items-center gap-3 text-xs text-[#334155]">
                        {(
                          [
                            { key: 'orders', label: 'الطلبات' },
                            { key: 'technicians', label: 'الفنيون' },
                            { key: 'finance', label: 'المالية' },
                            { key: 'partners', label: 'المعارض' },
                          ] as { key: keyof AdminPermissions; label: string }[]
                        ).map((perm) => (
                          <label
                            key={perm.key}
                            className={`inline-flex items-center gap-1.5 ${
                              canModify ? 'cursor-pointer' : 'opacity-60'
                            }`}
                          >
                            <input
                              type="checkbox"
                              disabled={!canModify || isBusyRow}
                              checked={Boolean(admin.permissions[perm.key])}
                              onChange={() =>
                                void handleTogglePermission(admin, perm.key)
                              }
                              className="w-3.5 h-3.5 accent-[#0369A1]"
                            />
                            <span>{perm.label}</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>

                  {canModify && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusyRow}
                        onClick={() => void handleToggleActive(admin)}
                        className="h-9 px-3 text-xs font-medium text-[#0B192C] border border-[#CBD5E1] hover:bg-[#F1F5F9] rounded-lg cursor-pointer"
                      >
                        {admin.active ? 'إيقاف الحساب' : 'تفعيل الحساب'}
                      </button>

                      {confirmDeleteUid === admin.uid ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isBusyRow}
                            onClick={() => void handleDelete(admin)}
                            className="h-9 px-2.5 text-xs font-semibold text-white bg-[#B91C1C] rounded-lg cursor-pointer"
                          >
                            تأكيد
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteUid(null)}
                            className="h-9 px-2 text-xs text-[#526071] cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          aria-label={`حذف ${admin.displayName}`}
                          onClick={() => setConfirmDeleteUid(admin.uid)}
                          className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#526071] hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
