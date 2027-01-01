import { useState, useEffect, useCallback, useMemo } from 'react';
import { GuestHomePage } from './components/GuestHomePage';
import { loadGuest, saveGuest } from './services/guestProfile';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth } from './firebase';
import {
  AppView,
  BookingEstimate,
  ResolvedUserRole,
  ServiceRequest,
} from './data/services';
import {
  cancelServiceRequestByCustomer,
  resolveUserRole,
  subscribeOrdersForCustomer,
} from './services/requestsApi';
import { Navbar } from './components/Navbar';
import { HomePage } from './components/HomePage';
import { StorefrontPage } from './components/StorefrontPage';
import { SimpleBookingPage } from './components/SimpleBookingPage';
import { FinishingCalculatorPage } from './components/FinishingCalculatorPage';
import { TrackOrderPage } from './components/TrackOrderPage';
import { UnifiedLoginPage } from './components/UnifiedLoginPage';
import { RegisterHubPage, RegisterTab } from './components/RegisterHubPage';
import { TechnicianRegisterPage } from './components/TechnicianRegisterPage';
import { TechnicianPortalPage } from './components/TechnicianPortalPage';
import { PartnerPortalPage } from './components/PartnerPortalPage';
import { CustomerPortalPage } from './components/CustomerPortalPage';
import { AdminDashboardPage } from './components/AdminDashboardPage';
import { MyRequestsModal } from './components/MyRequestsModal';
import { Footer } from './components/Footer';
import { OfflineBanner } from './components/OfflineBanner';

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
  // رابط الاستيكر (#booking) يفتح طلب الخدمة على طول
  const [activeView, setActiveView] = useState<AppView>(
    window.location.hash === '#booking' ? 'booking' : loadGuest() ? 'guest' : 'home'
  );
  const [registerTab, setRegisterTab] = useState<RegisterTab>('customer');
  const [trackCode, setTrackCode] = useState('');
  const [attachedEstimate, setAttachedEstimate] = useState<BookingEstimate | null>(null);
  const [requests, setRequests] = useState<ServiceRequest[]>(loadSavedRequests);
  const [cloudOrders, setCloudOrders] = useState<ServiceRequest[]>([]);
  const [isRequestsOpen, setIsRequestsOpen] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(auth.currentUser);
  const [currentRole, setCurrentRole] = useState<ResolvedUserRole | null>(null);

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
    // العميل من غير حساب يتحفظ على جهازه ويفتح على صفحته المرة الجاية
    if (!auth.currentUser || auth.currentUser.isAnonymous) saveGuest(newRequest);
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

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip flex flex-col text-[#0A1F4D]">
      <Navbar
        activeView={activeView}
        currentRole={currentRole}
        onNavigate={navigate}
        onOpenMyPortal={handleOpenMyPortal}
      />

      {activeView === 'home' && (
        <HomePage
          onOpenBooking={() => navigate('booking')}
          onOpenStore={() => navigate('store')}
          onOpenLogin={() => navigate('login')}
          onOpenRegister={openRegister}
          onOpenCalculator={() => navigate('calculator')}
          onOpenTrack={() => handleTrackOrder('')}
        />
      )}

      {activeView === 'guest' && (
        <GuestHomePage
          onNewRequest={() => navigate('booking')}
          onTrack={handleTrackOrder}
          onHome={() => navigate('home')}
        />
      )}

      {activeView === 'store' && (
        <StorefrontPage
          onBackHome={() => navigate('home')}
          onTrackOrder={(c) => handleTrackOrder(c ?? '')}
          onMerchantLogin={() => navigate('login')}
        />
      )}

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
          onOpenStore={() => navigate('store')}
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

      <Footer
        onNavigate={navigate}
        onOpenRequests={() => setIsRequestsOpen(true)}
      />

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

      <OfflineBanner />
    </div>
  );
}
