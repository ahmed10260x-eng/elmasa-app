import { useState, useEffect, useCallback } from 'react';
import { AppView, BookingEstimate, ServiceRequest } from './data/services';
import { Navbar } from './components/Navbar';
import { SimpleBookingPage } from './components/SimpleBookingPage';
import { FinishingCalculatorPage } from './components/FinishingCalculatorPage';
import { TrackOrderPage } from './components/TrackOrderPage';
import { TechnicianRegisterPage } from './components/TechnicianRegisterPage';
import { TechnicianPortalPage } from './components/TechnicianPortalPage';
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

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('booking');
  const [trackCode, setTrackCode] = useState('');
  const [attachedEstimate, setAttachedEstimate] = useState<BookingEstimate | null>(null);
  const [requests, setRequests] = useState<ServiceRequest[]>(loadSavedRequests);
  const [isRequestsOpen, setIsRequestsOpen] = useState(false);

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

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA] text-[#0B192C]">
      <Navbar activeView={activeView} onNavigate={navigate} />

      {activeView === 'booking' && (
        <SimpleBookingPage
          attachedEstimate={attachedEstimate}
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

      {activeView === 'track' && <TrackOrderPage initialCode={trackCode} />}

      {activeView === 'technician_register' && (
        <TechnicianRegisterPage
          onOpenPortal={() => navigate('technician_portal')}
        />
      )}

      {activeView === 'technician_portal' && (
        <TechnicianPortalPage
          onRegisterNew={() => navigate('technician_register')}
        />
      )}

      {activeView === 'admin' && (
        <AdminDashboardPage
          onBack={() => navigate('booking')}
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
