import { lazy, Suspense, useState, useEffect, useCallback, useMemo } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { Loader2, Store } from 'lucide-react';
import { auth } from './firebase';
import {
  AppView,
  BookingEstimate,
  ResolvedUserRole,
  ServiceRequest,
} from './data/services';
import {
  cancelServiceRequestByCustomer,
  readCachedStorefrontVisibility,
  resolveUserRole,
  subscribeOrdersForCustomer,
  subscribeStorefrontVisibility,
} from './services/requestsApi';
import { Navbar } from './components/Navbar';
import { HomePage } from './components/HomePage';
import { Footer } from './components/Footer';
import { OfflineBanner } from './components/OfflineBanner';

const StorefrontPage = lazy(() =>
  import('./components/StorefrontPage').then((m) => ({ default: m.StorefrontPage }))
);
const SimpleBookingPage = lazy(() =>
  import('./components/SimpleBookingPage').then((m) => ({ default: m.SimpleBookingPage }))
);
const FinishingCalculatorPage = lazy(() =>
  import('./components/FinishingCalculatorPage').then((m) => ({
    default: m.FinishingCalculatorPage,
  }))
);
const TrackOrderPage = lazy(() =>
  import('./components/TrackOrderPage').then((m) => ({ default: m.TrackOrderPage }))
);
const UnifiedLoginPage = lazy(() =>
  import('./components/UnifiedLoginPage').then((m) => ({ default: m.UnifiedLoginPage }))
);
const RegisterHubPage = lazy(() =>
  import('./components/RegisterHubPage').then((m) => ({ default: m.RegisterHubPage }))
);
const TechnicianRegisterPage = lazy(() =>
  import('./components/TechnicianRegisterPage').then((m) => ({
    default: m.TechnicianRegisterPage,
  }))
);
const TechnicianPortalPage = lazy(() =>
  import('./components/TechnicianPortalPage').then((m) => ({ default: m.TechnicianPortalPage }))
);
const PartnerPortalPage = lazy(() =>
  import('./components/PartnerPortalPage').then((m) => ({ default: m.PartnerPortalPage }))
);
const CustomerPortalPage = lazy(() =>
  import('./components/CustomerPortalPage').then((m) => ({ default: m.CustomerPortalPage }))
);
const AdminDashboardPage = lazy(() =>
  import('./components/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
const MyRequestsModal = lazy(() =>
  import('./components/MyRequestsModal').then((m) => ({ default: m.MyRequestsModal }))
);

type RegisterTab = 'customer' | 'technician' | 'partner';

function RouteLoadingFallback() {
  return (
    <div className="flex-1 flex items-center justify-center py-16 text-sm font-semibold text-[#475B75] gap-2">
      <Loader2 className="w-5 h-5 animate-spin text-[#0A58CA]" />
      <span>جاري التحميل...</span>
    </div>
  );
}

const STORAGE_KEY = 'almasa_service_requests_v1';

function loadSavedRequests(): ServiceRequest[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function viewForRole(role: ResolvedUserRole): AppView {
  if (role.kind === 'admin') return 'admin';
  if (role.kind === 'technician') return 'technician_portal';
  if (role.kind === 'partner') return 'partner_portal';
  if (role.kind === 'customer') return 'customer_portal';
  return 'home';
}

export default function App() {
  const [activeView, setActiveView] = useState<AppView>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('track')?.trim() ? 'track' : 'home';
    } catch {
      return 'home';
    }
  });
  const [registerTab, setRegisterTab] = useState<RegisterTab>('customer');
  const [trackCode, setTrackCode] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get('track')?.trim().toUpperCase() ?? '';
    } catch {
      return '';
    }
  });
  const [attachedEstimate, setAttachedEstimate] = useState<BookingEstimate | null>(null);
  const [requests, setRequests] = useState<ServiceRequest[]>(loadSavedRequests);
  const [cloudOrders, setCloudOrders] = useState<ServiceRequest[]>([]);
  const [isRequestsOpen, setIsRequestsOpen] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(auth.currentUser);
  const [currentRole, setCurrentRole] = useState<ResolvedUserRole | null>(null);
  const [storefrontVisible, setStorefrontVisible] = useState<boolean>(
    readCachedStorefrontVisibility
  );

  useEffect(() => {
    const unsub = subscribeStorefrontVisibility((visible) => {
      setStorefrontVisible(visible);
    });
    return unsub;
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      if (!user || user.isAnonymous) {
        setCurrentRole(null);
        return;
      }
      resolveUserRole(user)
        .then((role) => {
          setCurrentRole(role.kind === 'unknown' ? null : role);
        })
        .catch(() => {
          setCurrentRole(null);
        });
    });
    return unsub;
  }, []);

  // Automatically load all Firestore orders for both registered and anonymous customers
  useEffect(() => {
    if (!authUser) {
      setCloudOrders([]);
      return;
    }
    const unsub = subscribeOrdersForCustomer(
      authUser.uid,
      (list) => setCloudOrders(list),
      () => {
        // Keep last synced list on transient listener error
      }
    );
    return unsub;
  }, [authUser]);

  // Merge authoritative live Firestore orders with any unsynced local orders belonging to this user/device
  const myRequests = useMemo(() => {
    const seen = new Set(cloudOrders.map((o) => o.referenceCode.toUpperCase()));
    const localExtras = requests.filter((item) => {
      const code = item.referenceCode.toUpperCase();
      if (seen.has(code)) return false;
      if (!item.customerUid) return !authUser || authUser.isAnonymous;
      return Boolean(authUser && item.customerUid === authUser.uid);
    });
    return [...cloudOrders, ...localExtras].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  }, [cloudOrders, requests, authUser]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(requests));
    } catch {
      // Ignore storage quota errors
    }
  }, [requests]);

  const navigate = useCallback((view: AppView) => {
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const openRegister = useCallback(
    (tab: RegisterTab = 'customer') => {
      setRegisterTab(tab);
      navigate('register');
    },
    [navigate]
  );

  const handleRoleResolved = useCallback(
    (role: ResolvedUserRole) => {
      setCurrentRole(role);
      navigate(viewForRole(role));
    },
    [navigate]
  );

  const handleOpenMyPortal = useCallback(() => {
    if (!currentRole) {
      navigate('login');
      return;
    }
    navigate(viewForRole(currentRole));
  }, [currentRole, navigate]);

  const handleTrackOrder = useCallback(
    (code: string) => {
      setTrackCode(code);
      navigate('track');
    },
    [navigate]
  );

  const handleApplyEstimate = useCallback(
    (estimate: BookingEstimate) => {
      setAttachedEstimate(estimate);
      navigate('booking');
    },
    [navigate]
  );

  const handleCreateRequest = useCallback((newRequest: ServiceRequest) => {
    setRequests((prev) => [newRequest, ...prev]);
  }, []);

  const handleCancelRequest = useCallback(
    async (req: ServiceRequest): Promise<{ ok: boolean; error?: string }> => {
      try {
        await auth.authStateReady();
      } catch {
        // Proceed to check currentUser
      }
      const activeUser = auth.currentUser;
      if (!activeUser) {
        return {
          ok: false,
          error:
            'يجب تسجيل الدخول بالحساب صاحب الطلب لإلغائه من قاعدة البيانات، أو تواصل مع الإدارة عبر واتساب (01097482071).',
        };
      }
      if (!req.customerUid) {
        return {
          ok: false,
          error:
            'هذا الطلب لم يُربط بجلسة هذا الجهاز عند الإرسال، لذلك لا يمكن إلغاؤه تلقائياً لحماية الطلبات. تواصل مع الإدارة عبر واتساب (01097482071) لإلغائه.',
        };
      }
      if (req.customerUid !== activeUser.uid) {
        return {
          ok: false,
          error: 'لا يمكنك إلغاء طلب يخص حساباً آخر.',
        };
      }
      try {
        await cancelServiceRequestByCustomer(req);
        setRequests((prev) =>
          prev.map((item) =>
            item.id === req.id ? { ...item, status: 'cancelled' } : item
          )
        );
        setCloudOrders((prev) =>
          prev.map((item) =>
            item.id === req.id ? { ...item, status: 'cancelled' } : item
          )
        );
        return { ok: true };
      } catch (err) {
        const code = err instanceof Error ? err.message : '';
        if (code === 'AUTH_REQUIRED') {
          return {
            ok: false,
            error: 'يجب تسجيل الدخول بالحساب صاحب الطلب لإلغائه.',
          };
        }
        if (code === 'NOT_OWNER') {
          return { ok: false, error: 'لا يمكنك إلغاء طلب يخص حساباً آخر.' };
        }
        if (code === 'CANNOT_CANCEL_STARTED') {
          return {
            ok: false,
            error: 'لا يمكن إلغاء الطلب إلا وهو قيد المراجعة فقط.',
          };
        }
        return {
          ok: false,
          error:
            'تعذر تحديث حالة الطلب في قاعدة البيانات حالياً. تأكد من أن الطلب ما زال قيد المراجعة وحاول مرة أخرى.',
        };
      }
    },
    []
  );

  const handleDeleteRequest = useCallback((id: string) => {
    setRequests((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const signedInCustomer =
    currentRole?.kind === 'customer' ? currentRole.profile : null;

  const canSeeStorefront =
    storefrontVisible ||
    currentRole?.kind === 'admin' ||
    currentRole?.kind === 'partner';

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip flex flex-col text-[#0B2545]">
      <Navbar
        activeView={activeView}
        currentRole={currentRole}
        onNavigate={navigate}
        onOpenMyPortal={handleOpenMyPortal}
        showStorefront={canSeeStorefront}
      />

      {activeView === 'home' && (
        <HomePage
          onOpenBooking={() => navigate('booking')}
          onOpenStore={() => navigate('store')}
          onOpenLogin={() => navigate('login')}
          onOpenRegister={openRegister}
          onOpenCalculator={() => navigate('calculator')}
          onOpenTrack={() => handleTrackOrder('')}
          onTrackOrder={handleTrackOrder}
          onOrderCreated={handleCreateRequest}
          showStorefront={canSeeStorefront}
        />
      )}

      {activeView === 'store' && (
        canSeeStorefront ? (
          <Suspense fallback={<RouteLoadingFallback />}>
            <StorefrontPage
              onBackHome={() => navigate('home')}
              onTrackOrder={(c) => handleTrackOrder(c ?? '')}
              onMerchantLogin={() => navigate('login')}
            />
          </Suspense>
        ) : (
          <main className="flex-1 flex items-center justify-center px-4 py-12">
            <div className="max-w-md w-full bg-white border border-[#CFDAE8] rounded-3xl p-6 text-center space-y-4 shadow-sm">
              <div className="w-12 h-12 rounded-2xl bg-[#EFF6FF] text-[#0A58CA] mx-auto flex items-center justify-center">
                <Store className="w-6 h-6" />
              </div>
              <h1 className="font-display text-lg font-extrabold text-[#0B2545]">
                جاري تجهيز معرض التجار
              </h1>
              <p className="text-xs sm:text-sm text-[#475B75] leading-relaxed">
                نعمل حالياً على تجهيز المعارض والأصناف المعتمدة وسيتم فتح القسم قريباً. يمكنك طلب خدمة السباكة مباشرة في أي وقت.
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => navigate('booking')}
                  className="h-10 px-4 rounded-xl bg-[#0A58CA] hover:bg-[#084298] text-white text-xs sm:text-sm font-bold cursor-pointer"
                >
                  طلب خدمة الآن
                </button>
                <button
                  type="button"
                  onClick={() => navigate('home')}
                  className="h-10 px-4 rounded-xl bg-[#EEF4FB] hover:bg-[#DBEAFE] text-[#0B2545] text-xs sm:text-sm font-bold cursor-pointer"
                >
                  العودة للرئيسية
                </button>
              </div>
            </div>
          </main>
        )
      )}

      {activeView !== 'home' && activeView !== 'store' && (
        <Suspense fallback={<RouteLoadingFallback />}>
          {activeView === 'booking' && (
            <SimpleBookingPage
              attachedEstimate={attachedEstimate}
              signedInCustomer={signedInCustomer}
              onBackHome={() => navigate('home')}
              onClearEstimate={() => setAttachedEstimate(null)}
              onOpenCalculator={() => navigate('calculator')}
              onTrackOrder={handleTrackOrder}
              onCreateRequest={handleCreateRequest}
              onOpenRequests={() => setIsRequestsOpen(true)}
            />
          )}

          {activeView === 'calculator' && (
            <FinishingCalculatorPage
              onBack={() => navigate('booking')}
              onApplyEstimate={handleApplyEstimate}
            />
          )}

          {activeView === 'track' && (
            <TrackOrderPage
              initialCode={trackCode}
              onOrderCancelled={(reqId) => {
                setRequests((prev) =>
                  prev.map((item) =>
                    item.id === reqId ? { ...item, status: 'cancelled' } : item
                  )
                );
                setCloudOrders((prev) =>
                  prev.map((item) =>
                    item.id === reqId ? { ...item, status: 'cancelled' } : item
                  )
                );
              }}
            />
          )}

          {activeView === 'login' && (
            <UnifiedLoginPage
              onRoleResolved={handleRoleResolved}
              onOpenRegister={openRegister}
              onBackHome={() => navigate('home')}
              onGuestBooking={() => navigate('booking')}
            />
          )}

          {activeView === 'register' && (
            <RegisterHubPage
              key={registerTab}
              initialTab={registerTab}
              onOpenLogin={() => navigate('login')}
              onOpenCustomerPortal={() => navigate('customer_portal')}
              onOpenTechnicianPortal={() => navigate('technician_portal')}
              onOpenPartnerPortal={() => navigate('partner_portal')}
              onBackHome={() => navigate('home')}
            />
          )}

          {activeView === 'technician_register' && (
            <TechnicianRegisterPage
              onOpenPortal={() => navigate('technician_portal')}
            />
          )}

          {activeView === 'technician_portal' && (
            <TechnicianPortalPage
              onRegisterNew={() => openRegister('technician')}
            />
          )}

          {activeView === 'partner_portal' && (
            <PartnerPortalPage
              onOpenLogin={() => navigate('login')}
              onRegisterPartner={() => openRegister('partner')}
            />
          )}

          {activeView === 'customer_portal' && (
            <CustomerPortalPage
              onOpenBooking={() => navigate('booking')}
              onOpenCalculator={() => navigate('calculator')}
              onTrackOrder={handleTrackOrder}
              onOpenLogin={() => navigate('login')}
            />
          )}

          {activeView === 'admin' && (
            <AdminDashboardPage
              onBack={() => navigate('home')}
              onOpenTechnicianPortal={() => navigate('technician_portal')}
            />
          )}
        </Suspense>
      )}

      <Footer
        onNavigate={navigate}
        onOpenRequests={() => setIsRequestsOpen(true)}
        showStorefront={canSeeStorefront}
      />

      {isRequestsOpen && (
        <Suspense fallback={null}>
          <MyRequestsModal
            isOpen={isRequestsOpen}
            requests={myRequests}
            subtitleText={
              currentRole?.kind === 'customer'
                ? `الطلبات المرتبطة بحسابك: ${myRequests.length}`
                : authUser?.isAnonymous && cloudOrders.length > 0
                  ? `الطلبات المرتبطة بهذا الجهاز تلقائياً: ${myRequests.length}`
                  : `الطلبات المرسلة من هذا الجهاز: ${myRequests.length}`
            }
            onClose={() => setIsRequestsOpen(false)}
            onCancelRequest={handleCancelRequest}
            onDeleteRequest={handleDeleteRequest}
            onBookNew={() => navigate('booking')}
          />
        </Suspense>
      )}

      <OfflineBanner />
    </div>
  );
}
