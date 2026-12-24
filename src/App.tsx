import { useState, useEffect, useCallback } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './firebase';
import {
  AppView,
  BookingEstimate,
  ResolvedUserRole,
  ServiceRequest,
} from './data/services';
import { resolveUserRole } from './services/requestsApi';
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
  const [activeView, setActiveView] = useState<AppView>('home');
  const [registerTab, setRegisterTab] = useState<RegisterTab>('customer');
  const [trackCode, setTrackCode] = useState('');
  const [attachedEstimate, setAttachedEstimate] = useState<BookingEstimate | null>(null);
  const [requests, setRequests] = useState<ServiceRequest[]>(loadSavedRequests);
  const [isRequestsOpen, setIsRequestsOpen] = useState(false);
  const [currentRole, setCurrentRole] = useState<ResolvedUserRole | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      if (!user) {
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

  const handleCancelRequest = useCallback((id: string) => {
    setRequests((prev) =>
      prev.map((item) => (item.id === id ? { ...item, status: 'cancelled' } : item))
    );
  }, []);

  const handleDeleteRequest = useCallback((id: string) => {
    setRequests((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const signedInCustomer =
    currentRole?.kind === 'customer' ? currentRole.profile : null;

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip flex flex-col text-[#0F2A2E]">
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
          onBack={() => navigate('home')}
          onApplyEstimate={handleApplyEstimate}
        />
      )}

      {activeView === 'track' && <TrackOrderPage initialCode={trackCode} />}

      {activeView === 'login' && (
        <UnifiedLoginPage
          onRoleResolved={handleRoleResolved}
          onOpenRegister={openRegister}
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
          onGuestBooking={() => navigate('booking')}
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
        requests={requests}
        onClose={() => setIsRequestsOpen(false)}
        onCancelRequest={handleCancelRequest}
        onDeleteRequest={handleDeleteRequest}
        onBookNew={() => navigate('booking')}
      />

      <OfflineBanner />
    </div>
  );
}
