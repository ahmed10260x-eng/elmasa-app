import { useCallback, useEffect, useState } from 'react';
import { User, onAuthStateChanged, signOut } from 'firebase/auth';
import {
  AlertTriangle,
  Calculator,
  KeyRound,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  UserCheck,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  canCustomerCancelOrder,
  CustomerAccount,
  RequestStatus,
  ServiceRequest,
  STATUS_LABELS,
} from '../data/services';
import {
  cancelServiceRequestByCustomer,
  fetchCustomerAccountByUid,
  fetchOrdersForCustomer,
  subscribeOrdersForCustomer,
} from '../services/requestsApi';
import { ChangePasswordModal } from './ChangePasswordModal';

interface CustomerPortalPageProps {
  onOpenBooking: () => void;
  onOpenCalculator: () => void;
  onTrackOrder: (code: string) => void;
  onOpenLogin: () => void;
}

export function CustomerPortalPage({
  onOpenBooking,
  onOpenCalculator,
  onTrackOrder,
  onOpenLogin,
}: CustomerPortalPageProps) {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<CustomerAccount | null>(null);
  const [orders, setOrders] = useState<ServiceRequest[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const loadData = useCallback(async (uid: string) => {
    setLoading(true);
    setError(null);
    try {
      const [cust, list] = await Promise.all([
        fetchCustomerAccountByUid(uid),
        fetchOrdersForCustomer(uid),
      ]);
      setProfile(cust);
      setOrders(list);
    } catch {
      setError('تعذر تحميل طلباتك حالياً. حاول مرة أخرى.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (!user || user.isAnonymous) {
      setProfile(null);
      setOrders([]);
      return;
    }
    void loadData(user.uid);
    const unsubOrders = subscribeOrdersForCustomer(
      user.uid,
      (list) => setOrders(list),
      () => {
        // Keep previously loaded orders on transient listener error
      }
    );
    return unsubOrders;
  }, [authReady, user, loadData]);

  const statusClass = (status: RequestStatus) => {
    if (status === 'completed') return 'text-[#047857]';
    if (status === 'assigned') return 'text-[#0284C7]';
    if (status === 'confirmed') return 'text-[#0E4290]';
    if (status === 'cancelled') return 'text-[#B91C1C]';
    return 'text-[#B45309]';
  };

  const handleConfirmCancel = async (order: ServiceRequest) => {
    setCancellingId(order.id);
    setCancelError(null);
    try {
      await cancelServiceRequestByCustomer(order);
      setOrders((prev) =>
        prev.map((item) =>
          item.id === order.id ? { ...item, status: 'cancelled' } : item
        )
      );
      setConfirmCancelId(null);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'AUTH_REQUIRED') {
        setCancelError('يجب تسجيل الدخول بالحساب صاحب الطلب لإلغائه.');
      } else if (code === 'NOT_OWNER') {
        setCancelError('لا يمكنك إلغاء طلب يخص حساباً آخر.');
      } else if (code === 'CANNOT_CANCEL_STARTED') {
        setCancelError('لا يمكن إلغاء الطلب إلا وهو قيد المراجعة فقط.');
      } else {
        setCancelError('تعذر إلغاء الطلب في قاعدة البيانات حالياً. حاول مرة أخرى.');
      }
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <main className="flex-1 py-8 sm:py-10 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="almasa-glass-card border border-[#D8E4EE] rounded-2xl p-5 sm:p-8 shadow-[0_6px_24px_rgba(7, 26, 47,0.05)]">
          {!authReady || loading ? (
            <div className="flex items-center justify-center py-16 gap-2 text-sm text-[#4B5D70]">
              <Loader2 className="w-5 h-5 animate-spin text-[#0284C7]" />
              <span>جاري تحميل حسابك...</span>
            </div>
          ) : !user || user.isAnonymous ? (
            <div className="max-w-md mx-auto text-center py-10 space-y-4">
              <UserCheck className="w-10 h-10 text-[#0284C7] mx-auto" />
              <h1 className="font-display text-2xl font-extrabold text-[#071A2F]">
                حساب العميل
              </h1>
              <p className="text-sm text-[#4B5D70]">
                سجّل الدخول لعرض طلباتك السابقة أو اطلب خدمة مباشرة بدون تسجيل.
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={onOpenLogin}
                  className="px-6 py-2.5 text-sm font-bold text-white bg-[#0284C7] rounded-xl cursor-pointer"
                >
                  تسجيل الدخول
                </button>
                <button
                  type="button"
                  onClick={onOpenBooking}
                  className="px-6 py-2.5 text-sm font-semibold text-[#071A2F] border border-[#CBD5E1] rounded-xl cursor-pointer"
                >
                  طلب خدمة بدون تسجيل
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#D8E4EE]">
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-[#0284C7]">
                    حساب عميل مسجّل
                    {profile?.username ? (
                      <span dir="ltr" className="mr-2 text-[#4B5D70]">
                        (@{profile.username})
                      </span>
                    ) : null}
                  </div>
                  <h1 className="font-display text-2xl font-extrabold text-[#071A2F]">
                    أهلاً بك يا {profile?.name || 'عميل الماسة'}
                  </h1>
                  {profile && (
                    <p className="text-xs sm:text-sm text-[#4B5D70]">
                      <span dir="ltr" className="tabular-nums">
                        {profile.phone}
                      </span>{' '}
                      · {profile.area} · {profile.address}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void loadData(user.uid)}
                    aria-label="تحديث الطلبات"
                    className="h-9 px-3 inline-flex items-center justify-center rounded-lg border border-[#CBD5E1] hover:bg-[#F4F8FC] cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowChangePassword(true)}
                    className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#0B57C2] border border-[#0B57C2]/25 hover:bg-[#0B57C2]/8 rounded-lg cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>تغيير كلمة المرور</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void signOut(auth)}
                    className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#4B5D70] border border-[#CBD5E1] hover:bg-[#F4F8FC] rounded-lg cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>خروج</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={onOpenBooking}
                  className="flex items-center justify-center gap-2 py-3.5 px-4 text-sm font-bold text-white bg-[#0284C7] hover:bg-[#0369A1] rounded-xl cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>طلب خدمة جديدة</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenCalculator}
                  className="flex items-center justify-center gap-2 py-3.5 px-4 text-sm font-semibold text-[#071A2F] bg-[#F0F9FF] hover:bg-[#E0F2FE] border border-[#BAE6FD] rounded-xl cursor-pointer"
                >
                  <Calculator className="w-4 h-4 text-[#0284C7]" />
                  <span>حاسبة التأسيس والتشطيب</span>
                </button>
                <button
                  type="button"
                  onClick={() => onTrackOrder('')}
                  className="flex items-center justify-center gap-2 py-3.5 px-4 text-sm font-semibold text-[#071A2F] bg-white hover:bg-[#F4F8FC] border border-[#CBD5E1] rounded-xl cursor-pointer"
                >
                  <Search className="w-4 h-4 text-[#0E4290]" />
                  <span>متابعة برقم الطلب</span>
                </button>
              </div>

              {error && (
                <p role="alert" className="text-xs text-[#B91C1C]">
                  {error}
                </p>
              )}

              {cancelError && (
                <p
                  role="alert"
                  className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2"
                >
                  {cancelError}
                </p>
              )}

              <div className="space-y-3">
                <h2 className="font-display text-base font-bold text-[#071A2F]">
                  سجل طلباتك ({orders.length})
                </h2>

                {orders.length === 0 ? (
                  <div className="text-center py-10 text-sm text-[#4B5D70] border border-dashed border-[#CBD5E1] rounded-xl">
                    لا توجد طلبات مسجلة بحسابك حتى الآن. اضغط «طلب خدمة جديدة» للبدء.
                  </div>
                ) : (
                  <div className="divide-y divide-[#D8E4EE] border border-[#D8E4EE] rounded-xl px-4 bg-white">
                    {orders.map((order) => (
                      <div key={order.id} className="py-4 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B5D70]">
                              <span
                                dir="ltr"
                                className="font-semibold text-[#0284C7] tabular-nums"
                              >
                                {order.referenceCode}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className={`font-semibold ${statusClass(order.status)}`}>
                                {STATUS_LABELS[order.status]}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                {new Date(order.createdAt).toLocaleDateString('ar-EG')}
                              </span>
                            </div>
                            <div className="font-display text-sm sm:text-base font-bold text-[#071A2F]">
                              {order.serviceTitle}
                            </div>
                            <p className="text-xs text-[#4B5D70]">
                              {order.area} · {order.address}
                              {order.assignedTechnicianName
                                ? ` · الفني: ${order.assignedTechnicianName}`
                                : ''}
                              {order.acceptedByTech && order.status !== 'cancelled' && (
                                <span className="font-bold text-[#047857]">
                                  {' '}
                                  · قبل الفني الطلب
                                </span>
                              )}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => onTrackOrder(order.referenceCode)}
                              className="h-9 px-4 text-xs font-semibold text-[#0284C7] bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded-lg cursor-pointer"
                            >
                              متابعة / تقييم
                            </button>
                            {canCustomerCancelOrder(order) && confirmCancelId !== order.id && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCancelError(null);
                                  setConfirmCancelId(order.id);
                                }}
                                className="h-9 px-3 text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] hover:bg-[#FEE2E2] rounded-lg cursor-pointer"
                              >
                                إلغاء الطلب
                              </button>
                            )}
                          </div>
                        </div>

                        {confirmCancelId === order.id && canCustomerCancelOrder(order) && (
                          <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] space-y-2.5">
                            <div className="flex items-start gap-2 text-xs text-[#991B1B]">
                              <AlertTriangle
                                className="w-4 h-4 shrink-0 mt-0.5"
                                aria-hidden="true"
                              />
                              <span className="leading-relaxed font-medium">
                                تأكيد إلغاء الطلب نهائياً؟ سيتم تحديث حالته إلى «ملغي» لدى
                                الإدارة والفنيين.
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={cancellingId === order.id}
                                onClick={() => void handleConfirmCancel(order)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg cursor-pointer disabled:opacity-60"
                              >
                                {cancellingId === order.id && (
                                  <Loader2
                                    className="w-3.5 h-3.5 animate-spin"
                                    aria-hidden="true"
                                  />
                                )}
                                <span>تأكيد الإلغاء</span>
                              </button>
                              <button
                                type="button"
                                disabled={cancellingId === order.id}
                                onClick={() => {
                                  setConfirmCancelId(null);
                                  setCancelError(null);
                                }}
                                className="px-3 py-1.5 text-xs font-semibold text-[#334155] bg-white border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-lg cursor-pointer disabled:opacity-60"
                              >
                                تراجع
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
      <ChangePasswordModal
        isOpen={showChangePassword}
        onClose={() => setShowChangePassword(false)}
      />
    </main>
  );
}
