import { useCallback, useEffect, useMemo, useState } from 'react';
import { PricesAndWarrantyModal, WarrantyPrefill } from './PricesAndWarrantyModal';
import { buildCustomerRatingWhatsAppUrl } from '../services/ratingLink';
import {
  User,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  ArrowRight,
  Bot,
  Calculator,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Loader2,
  LogOut,
  MessageCircle,
  Pencil,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  Store,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  ADMIN_EMAIL,
  auth,
  bumpUsernameSlot,
  DEFAULT_ADMIN_USERNAME,
  googleProvider,
  isValidUsernameFormat,
  mapAuthErrorMessage,
  mapGoogleAuthErrorMessage,
  normalizeUsername,
  provisionAuthAccountWithoutSwitchingSession,
  resolveAuthEmailForUsername,
} from '../firebase';
import {
  AdminAccount,
  DEFAULT_COMMISSION_RATE,
  extractBaseAndMarkup,
  GOVERNORATE_OPTIONS,
  GovernorateOption,
  MerchantReview,
  OrderBid,
  Partner,
  PartnerInvoice,
  PartnerSale,
  PAYMENT_PROOF_STATUS_LABELS,
  PaymentProofStatus,
  REGISTRATION_STATUS_LABELS,
  RegistrationStatus,
  RequestStatus,
  ServiceRequest,
  STATUS_LABELS,
  StoreOrder,
  Technician,
  TECHNICIAN_SPECIALTIES,
  TechnicianReview,
} from '../data/services';
import {
  assignTechnicianToRequestInFirestore,
  buildAccountCredentialsWhatsAppUrl,
  buildCustomerWhatsAppUrl,
  buildTechnicianDispatchWhatsAppUrl,
  createTechnicianInFirestore,
  deleteServiceRequestFromFirestore,
  deleteTechnicianFromFirestore,
  fetchAdminAccountByUid,
  fetchAllAdminAccounts,
  fetchAllPartnerInvoicesForAdmin,
  fetchAllPartnerSalesForAdmin,
  fetchAllPartners,
  fetchAllReviewsForAdmin,
  fetchAllServiceRequestsForAdmin,
  fetchAllStoreOrdersForAdmin,
  fetchAllTechnicians,
  fetchBidsForOrder,
  fetchPublicMerchantReviews,
  fetchStorefrontVisibility,
  reviewTechnicianPaymentProof,
  saveStorefrontVisibility,
  subscribeAllPartnerInvoicesForAdmin,
  subscribeAllPartnerSalesForAdmin,
  subscribeAllServiceRequestsForAdmin,
  subscribeAllStoreOrdersForAdmin,
  syncTechnicianRatingsInFirestore,
  updateServiceRequestStatusInFirestore,
  updateTechnicianInFirestore,
} from '../services/requestsApi';
import { ContractModal } from './ContractModal';
import { FinanceTab } from './FinanceTab';
import { AdminsTab } from './AdminsTab';
import { PartnersTab } from './PartnersTab';
import { CalculatorPricingTab } from './CalculatorPricingTab';
import { AdminAIWhatsAppTab } from './AdminAIWhatsAppTab';
import { EmailPasswordSetupBanner } from './EmailPasswordSetupBanner';
import { ChangePasswordModal } from './ChangePasswordModal';
import {
  CustomerRatingRecord,
  fetchCustomerRatings,
  fetchTechnicianPhotosMap,
} from '../services/techExtrasApi';

interface AdminDashboardPageProps {
  onBack: () => void;
  onOpenTechnicianPortal: () => void;
}

type AdminTab = 'orders' | 'technicians' | 'partners' | 'finance' | 'ai_whatsapp' | 'admins' | 'calculator';
type AdminOrderFilter = 'all' | RequestStatus;

interface TechCredentialsBanner {
  name: string;
  phone: string;
  username: string;
  password: string;
}

export function AdminDashboardPage({
  onBack,
  onOpenTechnicianPortal,
}: AdminDashboardPageProps) {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [authReady, setAuthReady] = useState(false);
  const [adminProfile, setAdminProfile] = useState<AdminAccount | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [tab, setTab] = useState<AdminTab>('orders');
  const [showChangePassword, setShowChangePassword] = useState(false);

  // Login form state
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [needsProviderSetup, setNeedsProviderSetup] = useState(false);

  const [orders, setOrders] = useState<ServiceRequest[]>([]);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [partnerSales, setPartnerSales] = useState<PartnerSale[]>([]);
  const [partnerInvoices, setPartnerInvoices] = useState<PartnerInvoice[]>([]);
  const [merchantReviews, setMerchantReviews] = useState<MerchantReview[]>([]);
  const [storeOrders, setStoreOrders] = useState<StoreOrder[]>([]);
  const [bidsByOrderRef, setBidsByOrderRef] = useState<Record<string, OrderBid[]>>({});
  const [syncingRatings, setSyncingRatings] = useState(false);
  const [reviews, setReviews] = useState<TechnicianReview[]>([]);
  const [customerRatings, setCustomerRatings] = useState<CustomerRatingRecord[]>([]);
  const [techPhotos, setTechPhotos] = useState<Record<string, string>>({});
  const [storefrontVisible, setStorefrontVisible] = useState(true);
  const [storefrontToggleBusy, setStorefrontToggleBusy] = useState(false);
  const [admins, setAdmins] = useState<AdminAccount[]>([]);
  const [loading, setLoading] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<AdminOrderFilter>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteOrderId, setConfirmDeleteOrderId] = useState<string | null>(null);
  const [confirmDeleteTechId, setConfirmDeleteTechId] = useState<string | null>(null);
  const [contractTech, setContractTech] = useState<Technician | null>(null);
  const [warrantyOrder, setWarrantyOrder] = useState<WarrantyPrefill | null>(null);
  const [previewProofImage, setPreviewProofImage] = useState<string | null>(null);
  const [proofAdminBusyId, setProofAdminBusyId] = useState<string | null>(null);

  // Technician form state
  const [editingTechId, setEditingTechId] = useState<string | null>(null);
  const [techName, setTechName] = useState('');
  const [techPhone, setTechPhone] = useState('');
  const [techNationalId, setTechNationalId] = useState('');
  const [techUsername, setTechUsername] = useState('');
  const [techPassword, setTechPassword] = useState('');
  const [techSpecialty, setTechSpecialty] = useState(TECHNICIAN_SPECIALTIES[0]);
  const [techGovernorate, setTechGovernorate] =
    useState<GovernorateOption>('الغربية والدقهلية');
  const [techExperience, setTechExperience] = useState(3);
  const [techCommissionRate, setTechCommissionRate] = useState(DEFAULT_COMMISSION_RATE);
  const [techAvailable, setTechAvailable] = useState(true);
  const [techRegStatus, setTechRegStatus] =
    useState<RegistrationStatus>('approved');
  const [techFormError, setTechFormError] = useState<string | null>(null);
  const [techBusy, setTechBusy] = useState(false);
  const [techNeedsProviderSetup, setTechNeedsProviderSetup] = useState(false);

  // Inline credential activation for existing technician without login account
  const [activatingTechId, setActivatingTechId] = useState<string | null>(null);
  const [activateUsername, setActivateUsername] = useState('');
  const [activatePassword, setActivatePassword] = useState('');
  const [activateBusy, setActivateBusy] = useState(false);
  const [activateError, setActivateError] = useState<string | null>(null);
  const [techCredBanner, setTechCredBanner] =
    useState<TechCredentialsBanner | null>(null);
  const [copiedCred, setCopiedCred] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const isOwnerGoogle =
    Boolean(user?.emailVerified) &&
    user?.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase();

  useEffect(() => {
    if (!authReady || !user || user.isAnonymous) {
      setAdminProfile(null);
      setProfileLoading(false);
      return;
    }
    if (isOwnerGoogle) {
      setAdminProfile(null);
      setProfileLoading(false);
      return;
    }
    let cancelled = false;
    setProfileLoading(true);
    fetchAdminAccountByUid(user.uid)
      .then((profile) => {
        if (!cancelled) setAdminProfile(profile);
      })
      .catch(() => {
        if (!cancelled) setAdminProfile(null);
      })
      .finally(() => {
        if (!cancelled) setProfileLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, user, isOwnerGoogle]);

  const isAuthorizedAdmin =
    isOwnerGoogle || Boolean(adminProfile && adminProfile.active);
  const isSuperAdmin =
    isOwnerGoogle ||
    Boolean(adminProfile && adminProfile.active && adminProfile.role === 'super_admin');
  const canOrders = isSuperAdmin || Boolean(adminProfile?.permissions.orders);
  const canTechnicians =
    isSuperAdmin || Boolean(adminProfile?.permissions.technicians);
  const canFinance = isSuperAdmin || Boolean(adminProfile?.permissions.finance);
  const canPartners = isSuperAdmin || Boolean(adminProfile?.permissions.partners);

  // Ensure active tab is always one the signed-in admin can access
  useEffect(() => {
    if (!isAuthorizedAdmin) return;
    if (tab === 'orders' && !canOrders) {
      if (canTechnicians) setTab('technicians');
      else if (canPartners) setTab('partners');
      else if (canFinance) setTab('finance');
      else if (isSuperAdmin) setTab('admins');
    } else if (tab === 'technicians' && !canTechnicians) {
      if (canOrders) setTab('orders');
      else if (canPartners) setTab('partners');
      else if (canFinance) setTab('finance');
    } else if (tab === 'partners' && !canPartners) {
      if (canOrders) setTab('orders');
      else if (canTechnicians) setTab('technicians');
      else if (canFinance) setTab('finance');
    } else if (tab === 'finance' && !canFinance) {
      if (canOrders) setTab('orders');
      else if (canTechnicians) setTab('technicians');
      else if (canPartners) setTab('partners');
    } else if ((tab === 'admins' || tab === 'calculator') && !isSuperAdmin) {
      if (canOrders) setTab('orders');
      else if (canTechnicians) setTab('technicians');
      else if (canPartners) setTab('partners');
      else if (canFinance) setTab('finance');
    }
  }, [
    isAuthorizedAdmin,
    tab,
    canOrders,
    canTechnicians,
    canPartners,
    canFinance,
    isSuperAdmin,
  ]);

  const loadAll = useCallback(async () => {
    if (!isAuthorizedAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const [
        orderList,
        techList,
        partnerList,
        partnerSaleList,
        partnerInvoiceList,
        reviewList,
        adminList,
        mReviewList,
        sOrderList,
      ] = await Promise.all([
        canOrders || canFinance ? fetchAllServiceRequestsForAdmin() : Promise.resolve([]),
        canOrders || canTechnicians || canFinance
          ? fetchAllTechnicians()
          : Promise.resolve([]),
        canPartners || canFinance ? fetchAllPartners() : Promise.resolve([]),
        canPartners || canFinance
          ? fetchAllPartnerSalesForAdmin()
          : Promise.resolve([]),
        canPartners || canFinance
          ? fetchAllPartnerInvoicesForAdmin().catch(() => [])
          : Promise.resolve([]),
        canTechnicians || isSuperAdmin
          ? fetchAllReviewsForAdmin()
          : Promise.resolve([]),
        isSuperAdmin ? fetchAllAdminAccounts() : Promise.resolve([]),
        canPartners || isSuperAdmin
          ? fetchPublicMerchantReviews().catch(() => [])
          : Promise.resolve([]),
        canPartners || canFinance
          ? fetchAllStoreOrdersForAdmin().catch(() => [])
          : Promise.resolve([]),
      ]);
      setOrders(orderList);
      setTechnicians(techList);
      setPartners(partnerList);
      setPartnerSales(partnerSaleList);
      setPartnerInvoices(partnerInvoiceList);
      setReviews(reviewList);
      setAdmins(adminList);
      setMerchantReviews(mReviewList);
      setStoreOrders(sOrderList);

      if (techList.length > 0) {
        void fetchTechnicianPhotosMap(techList.map((t) => t.id)).then((map) =>
          setTechPhotos(map)
        );
      }
      if (canOrders || isSuperAdmin) {
        void fetchCustomerRatings().then((list) => setCustomerRatings(list));
      }
      if (canPartners || isSuperAdmin) {
        void fetchStorefrontVisibility().then((visible) =>
          setStorefrontVisible(visible)
        );
      }

      if (canOrders && orderList.length > 0) {
        const openOrAssigned = orderList
          .filter((o) => o.status === 'pending' || o.status === 'assigned')
          .slice(0, 50);
        const bidEntries = await Promise.all(
          openOrAssigned.map(async (o) => {
            try {
              const list = await fetchBidsForOrder(o.referenceCode);
              return list.length > 0 ? ([o.referenceCode, list] as const) : null;
            } catch {
              return null;
            }
          })
        );
        const nextBidMap: Record<string, OrderBid[]> = {};
        for (const entry of bidEntries) {
          if (entry) nextBidMap[entry[0]] = entry[1];
        }
        setBidsByOrderRef(nextBidMap);
      } else {
        setBidsByOrderRef({});
      }
    } catch {
      setError('تعذر تحميل البيانات من قاعدة البيانات. حاول مرة أخرى.');
    } finally {
      setLoading(false);
    }
  }, [isAuthorizedAdmin, canOrders, canTechnicians, canPartners, canFinance, isSuperAdmin]);

  useEffect(() => {
    if (authReady && !profileLoading && isAuthorizedAdmin) {
      void loadAll();
    }
  }, [authReady, profileLoading, isAuthorizedAdmin, loadAll]);

  // Live real-time updates for orders, store orders, partner sales, and partner invoices
  useEffect(() => {
    if (!authReady || profileLoading || !isAuthorizedAdmin) return;
    const unsubs: Array<() => void> = [];
    if (canOrders || canFinance) {
      unsubs.push(
        subscribeAllServiceRequestsForAdmin(
          (next) => setOrders(next),
          () => {}
        )
      );
    }
    if (canPartners || canFinance) {
      unsubs.push(
        subscribeAllStoreOrdersForAdmin(
          (next) => setStoreOrders(next),
          () => {}
        ),
        subscribeAllPartnerSalesForAdmin(
          (next) => setPartnerSales(next),
          () => {}
        ),
        subscribeAllPartnerInvoicesForAdmin(
          (next) => setPartnerInvoices(next),
          () => {}
        )
      );
    }
    return () => {
      for (const unsub of unsubs) {
        unsub();
      }
    };
  }, [authReady, profileLoading, isAuthorizedAdmin, canOrders, canPartners, canFinance]);

  const handleUsernameLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNeedsProviderSetup(false);
    const cleanUser = normalizeUsername(loginUsername);
    if (!isValidUsernameFormat(cleanUser)) {
      setError('أدخل اسم مستخدم صحيح (حروف إنجليزية وأرقام بدون مسافات).');
      return;
    }
    if (loginPassword.length < 6) {
      setError('أدخل كلمة المرور.');
      return;
    }

    setAuthBusy(true);
    try {
      const authEmail = await resolveAuthEmailForUsername(cleanUser);
      await signInWithEmailAndPassword(auth, authEmail, loginPassword);
      setLoginPassword('');
    } catch (err) {
      const msg = mapAuthErrorMessage(err);
      if (msg === 'OPERATION_NOT_ALLOWED') {
        setNeedsProviderSetup(true);
      } else {
        setError(msg);
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setError(null);
    setNeedsProviderSetup(false);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error('Admin Google Sign-In error:', err);
      setError(mapGoogleAuthErrorMessage(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setAdminProfile(null);
    setOrders([]);
    setTechnicians([]);
    setPartners([]);
    setPartnerSales([]);
    setPartnerInvoices([]);
    setStoreOrders([]);
    setMerchantReviews([]);
    setBidsByOrderRef({});
    setReviews([]);
    setAdmins([]);
    setError(null);
  };

  const handleStatusChange = async (order: ServiceRequest, nextStatus: RequestStatus) => {
    setBusyId(order.id);
    setError(null);
    try {
      await updateServiceRequestStatusInFirestore(order, nextStatus);
      setOrders((prev) =>
        prev.map((item) =>
          item.id === order.id ? { ...item, status: nextStatus } : item
        )
      );
    } catch {
      setError('تعذر تحديث حالة الطلب.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAssignTechnician = async (order: ServiceRequest, techId: string) => {
    const selectedTech = techId
      ? technicians.find((t) => t.id === techId) ?? null
      : null;
    const nextStatus: RequestStatus =
      selectedTech && order.status === 'pending'
        ? 'assigned'
        : !selectedTech && order.status === 'assigned'
          ? 'pending'
          : order.status;

    setBusyId(order.id);
    setError(null);
    try {
      await assignTechnicianToRequestInFirestore(order, selectedTech, nextStatus);
      setOrders((prev) =>
        prev.map((item) =>
          item.id === order.id
            ? {
                ...item,
                status: nextStatus,
                assignedTechnicianId: selectedTech?.id ?? '',
                assignedTechnicianAuthUid: selectedTech?.authUid ?? '',
                assignedTechnicianName: selectedTech?.name ?? '',
                assignedTechnicianPhone: selectedTech?.phone ?? '',
                commissionRate:
                  typeof item.commissionRate === 'number'
                    ? item.commissionRate
                    : selectedTech?.commissionRate,
              }
            : item
        )
      );
    } catch {
      setError('تعذر توجيه الطلب للفني.');
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveBid = async (order: ServiceRequest, bid: OrderBid) => {
    const selectedTech = technicians.find((t) => t.id === bid.technicianId) ?? null;
    if (!selectedTech) {
      setError('لم يتم العثور على ملف الفني صاحب هذا العرض.');
      return;
    }
    setBusyId(order.id);
    setError(null);
    const rate = selectedTech.commissionRate ?? DEFAULT_COMMISSION_RATE;
    const { appShare: share } = extractBaseAndMarkup(bid.proposedPrice, rate);
    try {
      await assignTechnicianToRequestInFirestore(
        order,
        selectedTech,
        'assigned',
        bid.proposedPrice
      );
      setOrders((prev) =>
        prev.map((item) =>
          item.id === order.id
            ? {
                ...item,
                status: 'assigned',
                assignedTechnicianId: selectedTech.id,
                assignedTechnicianAuthUid: selectedTech.authUid ?? '',
                assignedTechnicianName: selectedTech.name,
                assignedTechnicianPhone: selectedTech.phone,
                jobAmount: bid.proposedPrice,
                commissionRate: rate,
                companyShare: share,
              }
            : item
        )
      );
    } catch {
      setError('تعذر اعتماد العرض وتوجيه الفني.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSyncRatings = async () => {
    setSyncingRatings(true);
    setError(null);
    try {
      await syncTechnicianRatingsInFirestore(technicians, reviews);
      const refreshed = await fetchAllTechnicians();
      setTechnicians(refreshed);
    } catch {
      setError('تعذر مزامنة تقييمات الفنيين.');
    } finally {
      setSyncingRatings(false);
    }
  };

  const handleDeleteOrder = async (order: ServiceRequest) => {
    setBusyId(order.id);
    setError(null);
    try {
      await deleteServiceRequestFromFirestore(order.id, order.referenceCode);
      setOrders((prev) => prev.filter((o) => o.id !== order.id));
      setConfirmDeleteOrderId(null);
    } catch {
      setError('تعذر حذف الطلب.');
    } finally {
      setBusyId(null);
    }
  };

  const handleOrderFinancialUpdated = (
    orderId: string,
    patch: {
      jobAmount: number;
      commissionRate: number;
      companyShare: number;
      commissionPaid: boolean;
      paymentNote: string;
      paymentProofStatus?: PaymentProofStatus;
    }
  ) => {
    setOrders((prev) =>
      prev.map((item) => (item.id === orderId ? { ...item, ...patch } : item))
    );
  };

  const handleReviewProof = async (
    order: ServiceRequest,
    decision: 'verified' | 'rejected'
  ) => {
    const note =
      decision === 'verified'
        ? 'تم التحقق من إيصال التحويل واعتماد السداد'
        : 'الصورة غير واضحة أو المبلغ غير مطابق — يرجى إعادة الرفع';
    setProofAdminBusyId(order.id);
    setError(null);
    try {
      await reviewTechnicianPaymentProof(order.id, decision, note);
      setOrders((prev) =>
        prev.map((item) =>
          item.id === order.id
            ? {
                ...item,
                paymentProofStatus: decision,
                commissionPaid: decision === 'verified',
                paymentNote: note,
              }
            : item
        )
      );
    } catch {
      setError('تعذر تحديث حالة مراجعة الإيصال.');
    } finally {
      setProofAdminBusyId(null);
    }
  };

  const resetTechForm = () => {
    setEditingTechId(null);
    setTechName('');
    setTechPhone('');
    setTechNationalId('');
    setTechUsername('');
    setTechPassword('');
    setTechSpecialty(TECHNICIAN_SPECIALTIES[0]);
    setTechGovernorate('الغربية والدقهلية');
    setTechExperience(3);
    setTechCommissionRate(DEFAULT_COMMISSION_RATE);
    setTechAvailable(true);
    setTechRegStatus('approved');
    setTechFormError(null);
    setTechNeedsProviderSetup(false);
  };

  const startEditTechnician = (tech: Technician) => {
    setEditingTechId(tech.id);
    setTechName(tech.name);
    setTechPhone(tech.phone);
    setTechNationalId(tech.nationalId ?? '');
    setTechUsername(tech.username ?? '');
    setTechPassword('');
    setTechSpecialty(tech.specialty);
    setTechGovernorate(tech.governorate);
    setTechExperience(tech.yearsExperience ?? 0);
    setTechCommissionRate(tech.commissionRate);
    setTechAvailable(tech.available);
    setTechRegStatus(tech.registrationStatus);
    setTechFormError(null);
    setTechNeedsProviderSetup(false);
  };

  const handleSaveTechnician = async (e: React.FormEvent) => {
    e.preventDefault();
    setTechFormError(null);
    setTechNeedsProviderSetup(false);

    if (techName.trim().length < 2) {
      setTechFormError('اكتب اسم الفني.');
      return;
    }
    const cleanPhone = techPhone.replace(/[\s-]/g, '');
    if (!/^\+?[0-9]{8,15}$/.test(cleanPhone)) {
      setTechFormError('أدخل رقم هاتف صحيح للفني.');
      return;
    }

    const wantsNewAccount =
      !editingTechId && (techUsername.trim().length > 0 || techPassword.length > 0);
    const cleanUser = normalizeUsername(techUsername);

    if (wantsNewAccount) {
      if (!isValidUsernameFormat(cleanUser)) {
        setTechFormError(
          'اسم المستخدم للفني يجب أن يكون من 3 إلى 32 حرفاً إنجليزياً أو رقماً بدون مسافات.'
        );
        return;
      }
      if (techPassword.length < 8) {
        setTechFormError('كلمة المرور للفني يجب أن تكون 8 أحرف أو أرقام على الأقل.');
        return;
      }
    }

    if (wantsNewAccount) {
      const activeDup = technicians.some(
        (t) =>
          t.id !== editingTechId &&
          t.username &&
          normalizeUsername(t.username) === cleanUser
      );
      if (activeDup) {
        setTechFormError('اسم المستخدم هذا مسجل لفني حالي نشط.');
        return;
      }
    }

    setTechBusy(true);
    try {
      let provisionedAuthUid: string | undefined;
      if (wantsNewAccount) {
        provisionedAuthUid = await provisionAuthAccountWithoutSwitchingSession(
          cleanUser,
          techPassword,
          { allowSlotFallback: true }
        );
      }

      const existingTech = editingTechId
        ? technicians.find((t) => t.id === editingTechId)
        : undefined;

      const payload = {
        name: techName.trim(),
        phone: techPhone.trim(),
        nationalId: techNationalId.trim(),
        username: wantsNewAccount ? cleanUser : existingTech?.username,
        authUid: wantsNewAccount ? provisionedAuthUid : existingTech?.authUid,
        accountActive: existingTech?.accountActive ?? true,
        specialty: techSpecialty,
        governorate: techGovernorate,
        yearsExperience: Math.min(60, Math.max(0, Number(techExperience) || 0)),
        available: techAvailable,
        registrationStatus: techRegStatus,
        commissionRate: Math.min(60, Math.max(0, Number(techCommissionRate) || 0)),
        contractAccepted: true,
      };

      if (editingTechId) {
        await updateTechnicianInFirestore(editingTechId, payload);
        setTechnicians((prev) =>
          prev.map((t) => (t.id === editingTechId ? { ...t, ...payload } : t))
        );
      } else {
        const created = await createTechnicianInFirestore(payload);
        setTechnicians((prev) => [created, ...prev]);
        if (wantsNewAccount) {
          setTechCredBanner({
            name: payload.name,
            phone: payload.phone,
            username: cleanUser,
            password: techPassword,
          });
        }
      }
      resetTechForm();
    } catch (err) {
      const msg = mapAuthErrorMessage(err);
      if (msg === 'OPERATION_NOT_ALLOWED') {
        setTechNeedsProviderSetup(true);
      } else {
        setTechFormError(msg);
      }
    } finally {
      setTechBusy(false);
    }
  };

  const handleActivateTechAccount = async (tech: Technician) => {
    setActivateError(null);
    setTechNeedsProviderSetup(false);
    const cleanUser = normalizeUsername(activateUsername);
    if (!isValidUsernameFormat(cleanUser)) {
      setActivateError('أدخل اسم مستخدم إنجليزي صحيح (3-32 حرفاً أو رقماً).');
      return;
    }
    if (activatePassword.length < 8) {
      setActivateError('كلمة المرور يجب أن تكون 8 أحرف أو أرقام على الأقل.');
      return;
    }
    const activeDup = technicians.some(
      (t) =>
        t.id !== tech.id &&
        t.username &&
        normalizeUsername(t.username) === cleanUser
    );
    if (activeDup) {
      setActivateError('اسم المستخدم هذا مسجل لفني حالي نشط.');
      return;
    }
    setActivateBusy(true);
    try {
      const newUid = await provisionAuthAccountWithoutSwitchingSession(
        cleanUser,
        activatePassword,
        { allowSlotFallback: true }
      );
      const next = {
        name: tech.name,
        phone: tech.phone,
        nationalId: tech.nationalId ?? '',
        username: cleanUser,
        authUid: newUid,
        accountActive: true,
        specialty: tech.specialty,
        governorate: tech.governorate,
        yearsExperience: tech.yearsExperience ?? 0,
        available: tech.available,
        registrationStatus: tech.registrationStatus,
        commissionRate: tech.commissionRate,
        contractAccepted: tech.contractAccepted,
      };
      await updateTechnicianInFirestore(tech.id, next);
      setTechnicians((prev) =>
        prev.map((t) => (t.id === tech.id ? { ...t, ...next } : t))
      );
      setTechCredBanner({
        name: tech.name,
        phone: tech.phone,
        username: cleanUser,
        password: activatePassword,
      });
      setActivatingTechId(null);
      setActivateUsername('');
      setActivatePassword('');
    } catch (err) {
      const msg = mapAuthErrorMessage(err);
      if (msg === 'OPERATION_NOT_ALLOWED') {
        setTechNeedsProviderSetup(true);
      } else {
        setActivateError(msg);
      }
    } finally {
      setActivateBusy(false);
    }
  };

  const handleQuickApproveOrToggle = async (
    tech: Technician,
    patch: Partial<{
      available: boolean;
      registrationStatus: RegistrationStatus;
      accountActive: boolean;
    }>
  ) => {
    setBusyId(tech.id);
    try {
      const next = {
        name: tech.name,
        phone: tech.phone,
        nationalId: tech.nationalId ?? '',
        username: tech.username,
        authUid: tech.authUid,
        accountActive: patch.accountActive ?? tech.accountActive ?? true,
        specialty: tech.specialty,
        governorate: tech.governorate,
        yearsExperience: tech.yearsExperience ?? 0,
        available: patch.available ?? tech.available,
        registrationStatus: patch.registrationStatus ?? tech.registrationStatus,
        commissionRate: tech.commissionRate,
        contractAccepted: tech.contractAccepted,
      };
      await updateTechnicianInFirestore(tech.id, next);
      setTechnicians((prev) =>
        prev.map((t) => (t.id === tech.id ? { ...t, ...next } : t))
      );
    } catch {
      setError('تعذر تحديث بيانات الفني.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteTechnician = async (id: string) => {
    setBusyId(id);
    try {
      const target = technicians.find((t) => t.id === id);
      await deleteTechnicianFromFirestore(id);
      if (target?.username) {
        await bumpUsernameSlot(target.username);
      }
      setTechnicians((prev) => prev.filter((t) => t.id !== id));
      setConfirmDeleteTechId(null);
    } catch {
      setError('تعذر حذف الفني.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyTechCreds = async () => {
    if (!techCredBanner) return;
    const text = `بيانات الدخول لبوابة الفنيين — شركة الماسة للخدمات الفنية\nالاسم: ${techCredBanner.name}\nاسم المستخدم: ${techCredBanner.username}\nكلمة المرور: ${techCredBanner.password}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCred(true);
      setTimeout(() => setCopiedCred(false), 2000);
    } catch {
      // Clipboard may be unavailable
    }
  };

  const ratingStatsByTech = useMemo(() => {
    const map: Record<string, { sum: number; count: number; avg: number }> = {};
    for (const r of reviews) {
      if (!r.technicianId) continue;
      if (!map[r.technicianId]) {
        map[r.technicianId] = { sum: 0, count: 0, avg: 0 };
      }
      map[r.technicianId].sum += r.score;
      map[r.technicianId].count += 1;
      map[r.technicianId].avg =
        Math.round((map[r.technicianId].sum / map[r.technicianId].count) * 10) / 10;
    }
    return map;
  }, [reviews]);

  const approvedTechnicians = useMemo(
    () =>
      technicians.filter(
        (t) =>
          t.registrationStatus === 'approved' && t.accountActive !== false
      ),
    [technicians]
  );

  const stats = useMemo(
    () => ({
      total: orders.length,
      pending: orders.filter((o) => o.status === 'pending').length,
      assigned: orders.filter((o) => o.status === 'assigned').length,
      acceptedByTech: orders.filter((o) => o.acceptedByTech && o.status !== 'cancelled').length,
      completed: orders.filter((o) => o.status === 'completed').length,
      pendingProofs: orders.filter((o) => o.paymentProofStatus === 'submitted').length,
    }),
    [orders]
  );

  const visibleOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return orders.filter((order) => {
      const matchesFilter = filter === 'all' || order.status === filter;
      const matchesSearch =
        q.length === 0 ||
        order.customerName.toLowerCase().includes(q) ||
        order.phone.includes(q) ||
        order.referenceCode.toLowerCase().includes(q) ||
        order.area.toLowerCase().includes(q) ||
        order.serviceTitle.toLowerCase().includes(q) ||
        (order.assignedTechnicianName ?? '').toLowerCase().includes(q);
      return matchesFilter && matchesSearch;
    });
  }, [orders, filter, searchTerm]);

  const activeJobsCountByTech = useMemo(() => {
    const map: Record<string, number> = {};
    for (const order of orders) {
      if (
        order.assignedTechnicianId &&
        order.status !== 'completed' &&
        order.status !== 'cancelled'
      ) {
        map[order.assignedTechnicianId] = (map[order.assignedTechnicianId] ?? 0) + 1;
      }
    }
    return map;
  }, [orders]);

  const getStatusClass = (status: RequestStatus) => {
    if (status === 'completed') return 'text-[#047857]';
    if (status === 'assigned') return 'text-[#0369A1]';
    if (status === 'confirmed') return 'text-[#0A58CA]';
    if (status === 'cancelled') return 'text-[#B91C1C]';
    return 'text-[#B45309]';
  };

  return (
    <main className="flex-1 py-8 sm:py-10 px-4 sm:px-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#526071] hover:text-[#0B192C] cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
            <span>العودة لواجهة العميل</span>
          </button>

          {user && !user.isAnonymous && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowChangePassword(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0A58CA] hover:bg-[#0A58CA]/8 border border-[#0A58CA]/25 bg-white rounded-lg cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                <span>تغيير كلمة المرور</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#526071] hover:text-[#0B192C] border border-[#CBD5E1] bg-white rounded-lg cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>تسجيل خروج</span>
              </button>
            </div>
          )}
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 sm:p-8">
          {!authReady || profileLoading ? (
            <div className="flex items-center justify-center py-16 text-sm text-[#526071] gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-[#0369A1]" />
              <span>جاري التحقق من الحساب...</span>
            </div>
          ) : !user || user.isAnonymous ? (
            <div className="max-w-md mx-auto py-8 space-y-6">
              <div className="text-center space-y-2">
                <h1 className="font-display text-2xl font-extrabold text-[#0B192C]">
                  دخول الإدارة — شركة الماسة
                </h1>
                <p className="text-sm text-[#526071] leading-relaxed">
                  سجّل الدخول باسم المستخدم وكلمة المرور الخاصة بالإدارة أو المشرف
                  الفرعي.
                </p>
              </div>

              {needsProviderSetup && <EmailPasswordSetupBanner />}

              <form onSubmit={(e) => void handleUsernameLogin(e)} className="space-y-4">
                <div>
                  <label
                    htmlFor="admin-username"
                    className="block text-xs font-medium text-[#526071] mb-1.5"
                  >
                    اسم المستخدم
                  </label>
                  <input
                    id="admin-username"
                    type="text"
                    dir="ltr"
                    autoComplete="username"
                    value={loginUsername}
                    onChange={(e) => setLoginUsername(e.target.value)}
                    placeholder={DEFAULT_ADMIN_USERNAME}
                    className="w-full h-11 px-3.5 bg-[#F7F8FA] border border-[#CBD5E1] rounded-lg text-sm text-[#0B192C] text-right focus:bg-white focus:border-[#0369A1]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-password"
                    className="block text-xs font-medium text-[#526071] mb-1.5"
                  >
                    كلمة المرور
                  </label>
                  <div className="relative">
                    <input
                      id="admin-password"
                      type={showLoginPassword ? 'text' : 'password'}
                      dir="ltr"
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full h-11 pr-3.5 pl-10 bg-[#F7F8FA] border border-[#CBD5E1] rounded-lg text-sm text-[#0B192C] text-right focus:bg-white focus:border-[#0369A1]"
                    />
                    <button
                      type="button"
                      aria-label={
                        showLoginPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'
                      }
                      onClick={() => setShowLoginPassword((p) => !p)}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0B192C] cursor-pointer"
                    >
                      {showLoginPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {error && (
                  <p
                    className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2 leading-relaxed"
                    role="alert"
                  >
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full h-11 inline-flex items-center justify-center gap-2 text-sm font-bold text-white bg-[#0369A1] hover:bg-[#075985] rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {authBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>دخول للوحة الإدارة</span>
                </button>
              </form>

              <div className="relative text-center">
                <div className="absolute inset-x-0 top-1/2 border-t border-[#E2E8F0]" />
                <span className="relative px-3 bg-white text-xs text-[#64748B]">أو</span>
              </div>

              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                disabled={authBusy}
                className="w-full h-11 inline-flex items-center justify-center gap-2 text-sm font-semibold text-[#0B192C] bg-[#F7F8FA] hover:bg-[#E9EEF3] border border-[#CBD5E1] rounded-lg cursor-pointer disabled:opacity-60"
              >
                <span>دخول المالك بحساب Google (أول مرة)</span>
              </button>

              <p className="text-center text-xs text-[#526071]">
                هل أنت فني في الشركة؟{' '}
                <button
                  type="button"
                  onClick={onOpenTechnicianPortal}
                  className="font-semibold text-[#0369A1] hover:underline cursor-pointer"
                >
                  ادخل من بوابة الفنيين
                </button>
              </p>
            </div>
          ) : !isAuthorizedAdmin ? (
            <div className="max-w-md mx-auto text-center py-12 space-y-4">
              <h1 className="font-display text-xl font-bold text-[#0B192C]">
                {adminProfile && !adminProfile.active
                  ? 'تم إيقاف هذا الحساب من الإدارة العامة'
                  : 'هذا الحساب غير مصرح له بالدخول للوحة الإدارة'}
              </h1>
              <p className="text-sm text-[#526071]">
                إذا كنت فنياً يمكنك استخدام{' '}
                <button
                  type="button"
                  onClick={onOpenTechnicianPortal}
                  className="font-semibold text-[#0369A1] hover:underline cursor-pointer"
                >
                  بوابة الفنيين
                </button>
                .
              </p>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="px-6 py-2.5 text-sm font-semibold text-white bg-[#0369A1] hover:bg-[#075985] rounded-lg cursor-pointer"
              >
                تبديل الحساب
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Top header + role-filtered tabs */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-[#E2E8F0]">
                <div>
                  <h1 className="font-display text-2xl font-extrabold text-[#0B192C]">
                    لوحة إدارة الماسة
                  </h1>
                  <p className="text-xs sm:text-sm text-[#526071] mt-1">
                    {isSuperAdmin
                      ? `مدير عام${adminProfile ? ` (@${adminProfile.username})` : ''}`
                      : `إدارة فرعية: ${adminProfile?.displayName ?? ''} (@${
                          adminProfile?.username ?? ''
                        })`}{' '}
                    ·{' '}
                    <span className="tabular-nums">
                      {orders.length} طلب · {technicians.length} فني · {partners.length} معرض
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center p-1 bg-[#E9EEF3] rounded-lg overflow-x-auto max-w-full">
                    {canOrders && (
                      <button
                        type="button"
                        onClick={() => setTab('orders')}
                        className={`px-3 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          tab === 'orders'
                            ? 'bg-white text-[#0B192C] shadow-sm'
                            : 'text-[#526071] hover:text-[#0B192C]'
                        }`}
                      >
                        الطلبات
                      </button>
                    )}
                    {canTechnicians && (
                      <button
                        type="button"
                        onClick={() => setTab('technicians')}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          tab === 'technicians'
                            ? 'bg-white text-[#0B192C] shadow-sm'
                            : 'text-[#526071] hover:text-[#0B192C]'
                        }`}
                      >
                        <Users className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>الفنيون والعقود</span>
                      </button>
                    )}
                    {canPartners && (
                      <button
                        type="button"
                        onClick={() => setTab('partners')}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          tab === 'partners'
                            ? 'bg-white text-[#0B192C] shadow-sm'
                            : 'text-[#526071] hover:text-[#0B192C]'
                        }`}
                      >
                        <Store className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>المعارض والشركاء</span>
                      </button>
                    )}
                    {canFinance && (
                      <button
                        type="button"
                        onClick={() => setTab('finance')}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          tab === 'finance'
                            ? 'bg-white text-[#0B192C] shadow-sm'
                            : 'text-[#526071] hover:text-[#0B192C]'
                        }`}
                      >
                        <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>المالية والنسب</span>
                      </button>
                    )}
                    {(canOrders || isSuperAdmin) && (
                      <button
                        type="button"
                        onClick={() => setTab('ai_whatsapp')}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          tab === 'ai_whatsapp'
                            ? 'bg-white text-[#0B192C] shadow-sm'
                            : 'text-[#526071] hover:text-[#0B192C]'
                        }`}
                      >
                        <Bot className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>الـ AI وواتساب</span>
                      </button>
                    )}
                    {isSuperAdmin && (
                      <button
                        type="button"
                        onClick={() => setTab('admins')}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          tab === 'admins'
                            ? 'bg-white text-[#0B192C] shadow-sm'
                            : 'text-[#526071] hover:text-[#0B192C]'
                        }`}
                      >
                        <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>المشرفون</span>
                      </button>
                    )}
                    {isSuperAdmin && (
                      <button
                        type="button"
                        onClick={() => setTab('calculator')}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          tab === 'calculator'
                            ? 'bg-white text-[#0B192C] shadow-sm'
                            : 'text-[#526071] hover:text-[#0B192C]'
                        }`}
                      >
                        <Calculator className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>أسعار الحاسبة</span>
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => void loadAll()}
                    disabled={loading}
                    aria-label="تحديث البيانات"
                    className="h-10 px-3 inline-flex items-center justify-center rounded-lg border border-[#CBD5E1] text-[#0B192C] hover:bg-[#F1F5F9] cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]"
                >
                  {error}
                </div>
              )}

              {tab === 'orders' && canOrders && (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    <div className="p-3.5 rounded-xl bg-[#F7F8FA] border border-[#E2E8F0]">
                      <div className="text-xs text-[#526071]">إجمالي الطلبات</div>
                      <div className="font-display text-2xl font-extrabold text-[#0B192C] tabular-nums mt-0.5">
                        {stats.total}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#F7F8FA] border border-[#E2E8F0]">
                      <div className="text-xs text-[#526071]">جديد</div>
                      <div className="font-display text-2xl font-extrabold text-[#B45309] tabular-nums mt-0.5">
                        {stats.pending}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#F7F8FA] border border-[#E2E8F0]">
                      <div className="text-xs text-[#526071]">قبل الفني الطلب</div>
                      <div className="font-display text-2xl font-extrabold text-[#047857] tabular-nums mt-0.5">
                        {stats.acceptedByTech}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#F7F8FA] border border-[#E2E8F0]">
                      <div className="text-xs text-[#526071]">تم التنفيذ</div>
                      <div className="font-display text-2xl font-extrabold text-[#0A58CA] tabular-nums mt-0.5">
                        {stats.completed}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] col-span-2 sm:col-span-1">
                      <div className="text-xs text-[#92400E]">إيصالات بانتظار المراجعة</div>
                      <div className="font-display text-2xl font-extrabold text-[#B45309] tabular-nums mt-0.5">
                        {stats.pendingProofs}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="inline-flex items-center p-1 bg-[#E9EEF3] rounded-lg overflow-x-auto max-w-full">
                      {(
                        [
                          { id: 'all', label: 'الكل' },
                          { id: 'pending', label: 'جديد' },
                          { id: 'assigned', label: 'موجه لفني' },
                          { id: 'confirmed', label: 'مؤكد' },
                          { id: 'completed', label: 'منفذ' },
                          { id: 'cancelled', label: 'ملغي' },
                        ] as { id: AdminOrderFilter; label: string }[]
                      ).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setFilter(item.id)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                            filter === item.id
                              ? 'bg-white text-[#0B192C] shadow-sm'
                              : 'text-[#526071] hover:text-[#0B192C]'
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>

                    <div className="relative w-full md:w-64">
                      <Search
                        className="w-4 h-4 text-[#64748B] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="بحث بالاسم أو الهاتف أو الفني..."
                        className="w-full h-10 pr-9 pl-3 bg-[#F7F8FA] border border-[#CBD5E1] rounded-lg text-xs sm:text-sm text-[#0B192C] placeholder:text-[#94A3B8] focus:border-[#0369A1]"
                      />
                    </div>
                  </div>

                  {loading && orders.length === 0 ? (
                    <div className="flex items-center justify-center py-12 text-sm text-[#526071] gap-2">
                      <Loader2 className="w-5 h-5 animate-spin text-[#0369A1]" />
                      <span>جاري تحميل الطلبات...</span>
                    </div>
                  ) : visibleOrders.length === 0 ? (
                    <div className="text-center py-12 text-sm text-[#526071]">
                      لا توجد طلبات مطابقة حالياً.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#E2E8F0]">
                      {visibleOrders.map((order) => {
                        const isBusy = busyId === order.id;
                        const hasAssignedTech = Boolean(order.assignedTechnicianName);
                        return (
                          <article key={order.id} className="py-5 first:pt-0 last:pb-0 space-y-4">
                            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                              <div className="space-y-1.5 min-w-0">
                                <div className="flex flex-wrap items-center gap-2 text-xs text-[#526071]">
                                  <span
                                    className="font-semibold tabular-nums text-[#0369A1]"
                                    dir="ltr"
                                  >
                                    {order.referenceCode}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className={`font-semibold ${getStatusClass(order.status)}`}>
                                    {STATUS_LABELS[order.status]}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className="tabular-nums">
                                    {new Date(order.createdAt).toLocaleDateString('ar-EG')}
                                  </span>
                                </div>

                                <h2 className="font-display text-base sm:text-lg font-bold text-[#0B192C]">
                                  {order.customerName} — {order.serviceTitle}
                                </h2>

                                <div className="text-xs sm:text-sm text-[#526071] flex flex-wrap gap-x-2 gap-y-1">
                                  <span className="tabular-nums" dir="ltr">
                                    {order.phone}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>{order.area}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{order.address}</span>
                                </div>

                                <p className="text-xs text-[#526071]">
                                  الموعد: <span className="tabular-nums">{order.preferredDate}</span> ·{' '}
                                  {order.preferredSlot}
                                  {order.estimateSummary ? ` — ${order.estimateSummary}` : ''}
                                </p>

                                {order.notes && (
                                  <p className="text-xs text-[#334155]">ملاحظات: {order.notes}</p>
                                )}

                                {order.acceptedByTech && order.status !== 'cancelled' && (
                                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#047857] bg-[#ECFDF5] border border-[#A7F3D0] rounded-lg px-2.5 py-1">
                                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                    <span>
                                      قبل الفني الطلب
                                      {order.assignedTechnicianName
                                        ? ` (${order.assignedTechnicianName})`
                                        : ''}
                                    </span>
                                  </div>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <select
                                  aria-label={`حالة طلب ${order.customerName}`}
                                  value={order.status}
                                  disabled={isBusy}
                                  onChange={(e) =>
                                    void handleStatusChange(
                                      order,
                                      e.target.value as RequestStatus
                                    )
                                  }
                                  className="h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs font-medium text-[#0B192C] cursor-pointer disabled:opacity-50"
                                >
                                  <option value="pending">قيد المراجعة</option>
                                  <option value="assigned">تم التوجيه لفني</option>
                                  <option value="confirmed">تم التأكيد</option>
                                  <option value="completed">تم التنفيذ</option>
                                  <option value="cancelled">ملغي</option>
                                </select>

                                <a
                                  href={buildCustomerWhatsAppUrl(order.phone, order)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg whitespace-nowrap"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>واتساب العميل</span>
                                </a>

                                {order.status === 'completed' && (
                                  <>
                                    <a
                                      href={buildCustomerRatingWhatsAppUrl({
                                        phone: order.phone,
                                        customerName: order.customerName,
                                        referenceCode: order.referenceCode,
                                        serviceTitle: order.serviceTitle,
                                        technicianName: order.assignedTechnicianName,
                                      })}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-bold text-[#92400E] bg-[#FFFBEB] hover:bg-[#FEF3C7] border border-[#FDE68A] rounded-lg whitespace-nowrap"
                                    >
                                      <Star className="w-3.5 h-3.5 fill-[#B45309] text-[#B45309]" aria-hidden="true" />
                                      <span>طلب تقييم واتساب</span>
                                    </a>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setWarrantyOrder({
                                          customerName: order.customerName,
                                          customerPhone: order.phone,
                                          referenceCode: order.referenceCode,
                                          serviceTitle: order.serviceTitle,
                                          technicianName: order.assignedTechnicianName,
                                          date: order.preferredDate,
                                        })
                                      }
                                      className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-bold text-[#0A58CA] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] rounded-lg whitespace-nowrap cursor-pointer"
                                    >
                                      <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>شهادة ضمان</span>
                                    </button>
                                  </>
                                )}

                                <a
                                  href={`tel:${order.phone}`}
                                  className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#0B192C] border border-[#CBD5E1] hover:bg-[#F1F5F9] rounded-lg whitespace-nowrap"
                                >
                                  <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>اتصال</span>
                                </a>

                                {confirmDeleteOrderId === order.id ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => void handleDeleteOrder(order)}
                                      className="h-9 px-2.5 text-xs font-semibold text-white bg-[#B91C1C] rounded-lg cursor-pointer"
                                    >
                                      حذف
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteOrderId(null)}
                                      className="h-9 px-2 text-xs text-[#526071] cursor-pointer"
                                    >
                                      إلغاء
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    aria-label={`حذف طلب ${order.customerName}`}
                                    onClick={() => setConfirmDeleteOrderId(order.id)}
                                    className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#526071] hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="p-3.5 rounded-xl bg-[#F7F8FA] border border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
                                <UserCheck
                                  className="w-4 h-4 text-[#0369A1] shrink-0"
                                  aria-hidden="true"
                                />
                                <label
                                  htmlFor={`assign-${order.id}`}
                                  className="text-xs font-semibold text-[#0B192C] whitespace-nowrap"
                                >
                                  توجيه إلى فني:
                                </label>
                                {approvedTechnicians.length === 0 ? (
                                  <span className="text-xs text-[#526071]">
                                    لا يوجد فنيون معتمدون حالياً.
                                  </span>
                                ) : (
                                  <select
                                    id={`assign-${order.id}`}
                                    value={order.assignedTechnicianId ?? ''}
                                    disabled={isBusy}
                                    onChange={(e) =>
                                      void handleAssignTechnician(order, e.target.value)
                                    }
                                    className="h-9 px-3 bg-white border border-[#CBD5E1] rounded-lg text-xs font-medium text-[#0B192C] min-w-[210px] cursor-pointer disabled:opacity-50"
                                  >
                                    <option value="">بدون توجيه حالياً</option>
                                    {approvedTechnicians.map((tech) => (
                                      <option key={tech.id} value={tech.id}>
                                        {tech.name} ({tech.governorate} ·{' '}
                                        {tech.available ? 'متاح' : 'مشغول'} · {tech.commissionRate}%)
                                      </option>
                                    ))}
                                  </select>
                                )}
                              </div>

                              {(() => {
                                const assignedTechPhone =
                                  order.assignedTechnicianPhone ||
                                  technicians.find((t) => t.id === order.assignedTechnicianId)?.phone ||
                                  '';
                                if (!hasAssignedTech || !assignedTechPhone) return null;
                                return (
                                  <a
                                    href={buildTechnicianDispatchWhatsAppUrl(
                                      assignedTechPhone,
                                      order.assignedTechnicianName ?? '',
                                      order
                                    )}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="h-9 px-3.5 inline-flex items-center justify-center gap-1.5 text-xs font-bold text-white bg-[#0369A1] hover:bg-[#075985] rounded-lg whitespace-nowrap shrink-0"
                                  >
                                    <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>إرسال الطلب للفني</span>
                                  </a>
                                );
                              })()}
                            </div>

                            {/* Incoming / Accepted Technician Bids */}
                            {(() => {
                              const orderBids = bidsByOrderRef[order.referenceCode] ?? [];
                              if (orderBids.length === 0) return null;
                              const legacyAcceptedBid =
                                order.status === 'pending'
                                  ? orderBids.find((b) => b.status === 'accepted')
                                  : undefined;
                              return (
                                <div className="p-3.5 rounded-xl bg-[#F6F9FD] border border-[#D7E2EE] space-y-2">
                                  {legacyAcceptedBid && (
                                    <div className="p-2.5 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] flex flex-wrap items-center justify-between gap-2 text-xs text-[#92400E]">
                                      <span className="font-bold">
                                        وافق العميل على عرض {legacyAcceptedBid.technicianName} — اضغط لاعتماده وتوجيه الطلب
                                      </span>
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => void handleApproveBid(order, legacyAcceptedBid)}
                                        className="h-8 px-3 text-xs font-bold text-white bg-[#B45309] hover:bg-[#92400E] rounded-lg cursor-pointer disabled:opacity-50"
                                      >
                                        اعتماد وتوجيه الطلب الآن
                                      </button>
                                    </div>
                                  )}
                                  <div className="text-xs font-extrabold text-[#0B2545]">
                                    عروض أسعار الفنيين ({orderBids.length})
                                  </div>
                                  <div className="space-y-2">
                                    {orderBids.map((bid) => {
                                      const bidTech = technicians.find(
                                        (t) => t.id === bid.technicianId
                                      );
                                      const bidRate =
                                        bidTech?.commissionRate ??
                                        order.commissionRate ??
                                        DEFAULT_COMMISSION_RATE;
                                      const { baseAmount: techNet, appShare: addedFee } =
                                        extractBaseAndMarkup(bid.proposedPrice, bidRate);
                                      return (
                                        <div
                                          key={bid.id}
                                          className="flex flex-wrap items-center justify-between gap-2 bg-white border border-[#D7E2EE] rounded-lg px-3 py-2 text-xs"
                                        >
                                          <div className="space-y-0.5">
                                            <div className="font-bold text-[#0B2545]">
                                              {bid.technicianName}
                                              {bid.status === 'accepted' && (
                                                <span className="text-[#047857] mr-2">
                                                  · اختاره العميل
                                                </span>
                                              )}
                                            </div>
                                            {bid.message && (
                                              <div className="text-[#4F637D]">{bid.message}</div>
                                            )}
                                          </div>
                                          <div className="flex flex-wrap items-center gap-2 shrink-0 tabular-nums">
                                            <span className="font-extrabold text-[#0A58CA]">
                                              للعميل: {bid.proposedPrice.toLocaleString('ar-EG')} ج.م
                                            </span>
                                            <span className="text-[#4F637D] font-semibold">
                                              (للفني: {techNet.toLocaleString('ar-EG')} ج.م)
                                            </span>
                                            <span className="text-[#B45309] font-semibold">
                                              (إضافة التطبيق {bidRate}%:{' '}
                                              {addedFee.toLocaleString('ar-EG')} ج.م)
                                            </span>
                                            <button
                                              type="button"
                                              disabled={isBusy}
                                              onClick={() => void handleApproveBid(order, bid)}
                                              className="h-8 px-3 text-xs font-bold text-white bg-[#0A58CA] hover:bg-[#084298] rounded-lg cursor-pointer disabled:opacity-50"
                                            >
                                              اعتماد وتوجيه ({bidRate}%)
                                            </button>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })()}

                            {/* Technician Transfer Proof Review Box */}
                            {order.paymentProofData && (
                              <div className="p-3.5 rounded-xl bg-[#FFFBEB]/60 border border-[#FDE68A] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPreviewProofImage(order.paymentProofData ?? null)
                                    }
                                    className="rounded-lg overflow-hidden border border-[#FCD34D] shrink-0 cursor-pointer"
                                    aria-label={`معاينة إيصال ${order.referenceCode}`}
                                  >
                                    <img
                                      src={order.paymentProofData}
                                      alt={`إيصال تحويل ${order.referenceCode}`}
                                      className="w-16 h-16 object-cover"
                                    />
                                  </button>
                                  <div className="space-y-1 text-xs min-w-0">
                                    <div className="font-extrabold text-[#0B192C]">
                                      إيصال تحويل النسبة —{' '}
                                      <span className="text-[#B45309] tabular-nums">
                                        {(order.companyShare ?? 0).toLocaleString('ar-EG')} ج.م
                                      </span>
                                    </div>
                                    <div className="text-[#526071] font-semibold">
                                      {PAYMENT_PROOF_STATUS_LABELS[
                                        order.paymentProofStatus ?? 'submitted'
                                      ]}
                                    </div>
                                    {order.paymentProofNote && (
                                      <div className="text-[#334155] truncate">
                                        ملاحظة الفني: {order.paymentProofNote}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    disabled={proofAdminBusyId === order.id}
                                    onClick={() => void handleReviewProof(order, 'verified')}
                                    className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-bold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>اعتماد التحويل</span>
                                  </button>
                                  {order.paymentProofStatus !== 'rejected' && (
                                    <button
                                      type="button"
                                      disabled={proofAdminBusyId === order.id}
                                      onClick={() => void handleReviewProof(order, 'rejected')}
                                      className="h-9 px-3 text-xs font-bold text-[#B91C1C] bg-white border border-[#FECACA] hover:bg-[#FEF2F2] rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
                                    >
                                      رفض / إعادة رفع
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {tab === 'technicians' && canTechnicians && (
                <div className="space-y-8">
                  {techNeedsProviderSetup && <EmailPasswordSetupBanner />}

                  {techCredBanner && (
                    <div className="p-4 sm:p-5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-display text-sm font-bold text-[#065F46]">
                          تم تفعيل حساب الدخول للفني ({techCredBanner.name})
                        </div>
                        <button
                          type="button"
                          onClick={() => setTechCredBanner(null)}
                          className="text-xs text-[#047857] hover:underline cursor-pointer"
                        >
                          إخفاء
                        </button>
                      </div>
                      <div className="text-xs sm:text-sm text-[#064E3B] space-y-1">
                        <div>
                          اسم المستخدم:{' '}
                          <strong dir="ltr">{techCredBanner.username}</strong>
                        </div>
                        <div>
                          كلمة المرور:{' '}
                          <strong dir="ltr">{techCredBanner.password}</strong>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopyTechCreds()}
                          className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#065F46] bg-white border border-[#A7F3D0] rounded-lg cursor-pointer"
                        >
                          {copiedCred ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedCred ? 'تم النسخ' : 'نسخ البيانات'}</span>
                        </button>
                        <a
                          href={buildAccountCredentialsWhatsAppUrl(
                            techCredBanner.phone,
                            techCredBanner.name,
                            'فني معتمد',
                            techCredBanner.username,
                            techCredBanner.password
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>إرسال للفني على واتساب</span>
                        </a>
                      </div>
                    </div>
                  )}

                  <form
                    onSubmit={(e) => void handleSaveTechnician(e)}
                    className="p-5 rounded-xl bg-[#F7F8FA] border border-[#E2E8F0] space-y-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-base font-bold text-[#0B192C] inline-flex items-center gap-2">
                        <UserPlus className="w-4 h-4 text-[#0369A1]" aria-hidden="true" />
                        <span>
                          {editingTechId ? 'تعديل بيانات الفني' : 'إضافة فني معتمد وحساب دخول'}
                        </span>
                      </h2>
                      {editingTechId && (
                        <button
                          type="button"
                          onClick={resetTechForm}
                          className="text-xs text-[#526071] hover:text-[#0B192C] cursor-pointer"
                        >
                          إلغاء التعديل
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <input
                        type="text"
                        value={techName}
                        onChange={(e) => setTechName(e.target.value)}
                        placeholder="اسم الفني"
                        className="h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm"
                      />
                      <input
                        type="tel"
                        dir="ltr"
                        value={techPhone}
                        onChange={(e) => setTechPhone(e.target.value)}
                        placeholder="رقم واتساب الفني"
                        className="h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm text-right tabular-nums"
                      />
                      <input
                        type="text"
                        dir="ltr"
                        value={techNationalId}
                        onChange={(e) => setTechNationalId(e.target.value)}
                        placeholder="الرقم القومي للعقد (اختياري)"
                        className="h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm text-right tabular-nums"
                      />
                      <select
                        aria-label="تخصص الفني"
                        value={techSpecialty}
                        onChange={(e) => setTechSpecialty(e.target.value)}
                        className="h-10 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs sm:text-sm cursor-pointer"
                      >
                        {TECHNICIAN_SPECIALTIES.map((sp) => (
                          <option key={sp} value={sp}>
                            {sp}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="محافظة عمل الفني"
                        value={techGovernorate}
                        onChange={(e) =>
                          setTechGovernorate(e.target.value as GovernorateOption)
                        }
                        className="h-10 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs sm:text-sm cursor-pointer"
                      >
                        {GOVERNORATE_OPTIONS.map((gov) => (
                          <option key={gov} value={gov}>
                            {gov}
                          </option>
                        ))}
                      </select>
                      <div className="flex items-center gap-2">
                        <label className="text-xs text-[#526071] whitespace-nowrap">
                          نسبة الشركة %:
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={60}
                          value={techCommissionRate}
                          onChange={(e) =>
                            setTechCommissionRate(Number(e.target.value) || 0)
                          }
                          className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm tabular-nums"
                        />
                      </div>

                      {!editingTechId && (
                        <>
                          <input
                            type="text"
                            dir="ltr"
                            autoComplete="off"
                            value={techUsername}
                            onChange={(e) => setTechUsername(e.target.value)}
                            placeholder="اسم مستخدم الفني (مثال: ali_tech)"
                            className="h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm text-right"
                          />
                          <input
                            type="password"
                            dir="ltr"
                            autoComplete="new-password"
                            value={techPassword}
                            onChange={(e) => setTechPassword(e.target.value)}
                            placeholder="كلمة المرور (8+ أحرف)"
                            className="h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm text-right"
                          />
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm text-[#334155]">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={techAvailable}
                            onChange={(e) => setTechAvailable(e.target.checked)}
                            className="w-4 h-4 accent-[#0369A1]"
                          />
                          <span>متاح للطلبات</span>
                        </label>
                        <select
                          aria-label="حالة اعتماد الفني"
                          value={techRegStatus}
                          onChange={(e) =>
                            setTechRegStatus(e.target.value as RegistrationStatus)
                          }
                          className="h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs cursor-pointer"
                        >
                          <option value="approved">معتمد</option>
                          <option value="pending_review">قيد المراجعة</option>
                          <option value="rejected">مرفوض</option>
                        </select>
                      </div>

                      <button
                        type="submit"
                        disabled={techBusy}
                        className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0369A1] hover:bg-[#075985] rounded-lg cursor-pointer disabled:opacity-60"
                      >
                        {techBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                        <span>{editingTechId ? 'حفظ التعديلات' : 'تسجيل الفني'}</span>
                      </button>
                    </div>

                    {techFormError && (
                      <p className="text-xs text-[#B91C1C]" role="alert">
                        {techFormError}
                      </p>
                    )}
                  </form>

                  {technicians.length === 0 ? (
                    <div className="text-center py-10 text-sm text-[#526071]">
                      لا يوجد فنيون مسجلون حتى الآن.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#E2E8F0]">
                      {technicians.map((tech) => {
                        const activeJobs = activeJobsCountByTech[tech.id] ?? 0;
                        const rStat = ratingStatsByTech[tech.id];
                        const isBusy = busyId === tech.id;
                        const isActivating = activatingTechId === tech.id;
                        return (
                          <div
                            key={tech.id}
                            className="py-4 first:pt-0 last:pb-0 space-y-3"
                          >
                            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2 text-xs text-[#526071]">
                                  <span
                                    className={`font-semibold ${
                                      tech.registrationStatus === 'approved'
                                        ? 'text-[#047857]'
                                        : tech.registrationStatus === 'rejected'
                                          ? 'text-[#B91C1C]'
                                          : 'text-[#B45309]'
                                    }`}
                                  >
                                    {REGISTRATION_STATUS_LABELS[tech.registrationStatus]}
                                  </span>
                                  <span>·</span>
                                  <span>{tech.available ? 'متاح' : 'مشغول'}</span>
                                  <span>·</span>
                                  <span>{tech.governorate}</span>
                                  <span>·</span>
                                  <span className="tabular-nums">
                                    النسبة: {tech.commissionRate}%
                                  </span>
                                  <span>·</span>
                                  <span className="tabular-nums">
                                    طلبات نشطة: {activeJobs}
                                  </span>
                                  {tech.username && (
                                    <>
                                      <span>·</span>
                                      <span className="font-semibold text-[#0369A1]" dir="ltr">
                                        @{tech.username}
                                      </span>
                                    </>
                                  )}
                                  {tech.accountActive === false && (
                                    <>
                                      <span>·</span>
                                      <span className="font-semibold text-[#B91C1C]">
                                        الحساب موقوف
                                      </span>
                                    </>
                                  )}
                                  {rStat && (
                                    <>
                                      <span>·</span>
                                      <span className="inline-flex items-center gap-1 font-semibold text-[#B45309] tabular-nums">
                                        <Star className="w-3.5 h-3.5 fill-[#F59E0B] text-[#F59E0B]" />
                                        {rStat.avg} ({rStat.count})
                                      </span>
                                    </>
                                  )}
                                </div>
                                <div className="flex items-center gap-2.5">
                                  {techPhotos[tech.id] ? (
                                    <img
                                      src={techPhotos[tech.id]}
                                      alt={tech.name}
                                      className="w-11 h-11 rounded-xl object-cover border border-[#CBD5E1] shrink-0"
                                    />
                                  ) : (
                                    <div className="w-11 h-11 rounded-xl bg-[#0A58CA]/10 text-[#0A58CA] font-extrabold text-sm flex items-center justify-center shrink-0">
                                      {tech.name.trim().slice(0, 1) || 'ف'}
                                    </div>
                                  )}
                                  <div>
                                    <h3 className="font-display text-base font-bold text-[#0B192C]">
                                      {tech.name}
                                    </h3>
                                    <p className="text-xs sm:text-sm text-[#526071]">
                                      {tech.specialty} ·{' '}
                                      <span className="tabular-nums" dir="ltr">
                                        {tech.phone}
                                      </span>
                                      {tech.contractAccepted ? ' · موافق على العقد' : ''}
                                    </p>
                                  </div>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                {tech.registrationStatus === 'pending_review' && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleQuickApproveOrToggle(tech, {
                                        registrationStatus: 'approved',
                                        available: true,
                                      })
                                    }
                                    className="h-9 px-3 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
                                  >
                                    اعتماد وتفعيل
                                  </button>
                                )}

                                {!tech.authUid && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setActivatingTechId(isActivating ? null : tech.id);
                                      setActivateUsername('');
                                      setActivatePassword('');
                                      setActivateError(null);
                                    }}
                                    className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B192C] bg-[#FEF9C3] hover:bg-[#FEF08A] border border-[#FDE047] rounded-lg cursor-pointer"
                                  >
                                    <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>تفعيل حساب دخول</span>
                                  </button>
                                )}

                                {tech.authUid && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleQuickApproveOrToggle(tech, {
                                        accountActive: tech.accountActive === false,
                                      })
                                    }
                                    className="h-9 px-3 text-xs font-medium text-[#0B192C] border border-[#CBD5E1] hover:bg-[#F1F5F9] rounded-lg cursor-pointer"
                                  >
                                    {tech.accountActive === false
                                      ? 'إعادة تفعيل الدخول'
                                      : 'إيقاف الدخول'}
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => setContractTech(tech)}
                                  className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0369A1] border border-[#BAE6FD] bg-[#F0F9FF] hover:bg-[#E0F2FE] rounded-lg cursor-pointer"
                                >
                                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>العقد</span>
                                </button>

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleQuickApproveOrToggle(tech, {
                                      available: !tech.available,
                                    })
                                  }
                                  className="h-9 px-3 text-xs font-medium text-[#0B192C] border border-[#CBD5E1] hover:bg-[#F1F5F9] rounded-lg cursor-pointer"
                                >
                                  {tech.available ? 'لمشغول' : 'لمتاح'}
                                </button>

                                <button
                                  type="button"
                                  aria-label={`تعديل ${tech.name}`}
                                  onClick={() => startEditTechnician(tech)}
                                  className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#526071] hover:text-[#0369A1] hover:bg-[#EFF6FF] cursor-pointer"
                                >
                                  <Pencil className="w-4 h-4" aria-hidden="true" />
                                </button>

                                {confirmDeleteTechId === tech.id ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => void handleDeleteTechnician(tech.id)}
                                      className="h-9 px-2.5 text-xs font-semibold text-white bg-[#B91C1C] rounded-lg cursor-pointer"
                                    >
                                      حذف
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteTechId(null)}
                                      className="h-9 px-2 text-xs text-[#526071] cursor-pointer"
                                    >
                                      إلغاء
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    aria-label={`حذف ${tech.name}`}
                                    onClick={() => setConfirmDeleteTechId(tech.id)}
                                    className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#526071] hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {isActivating && (
                              <div className="p-3.5 rounded-xl bg-[#F7F8FA] border border-[#CBD5E1] flex flex-col sm:flex-row sm:items-center gap-2.5">
                                <input
                                  type="text"
                                  dir="ltr"
                                  value={activateUsername}
                                  onChange={(e) => setActivateUsername(e.target.value)}
                                  placeholder="اسم المستخدم (إنجليزي)"
                                  className="h-9 px-3 bg-white border border-[#CBD5E1] rounded-lg text-xs text-right flex-1"
                                />
                                <input
                                  type="password"
                                  dir="ltr"
                                  value={activatePassword}
                                  onChange={(e) => setActivatePassword(e.target.value)}
                                  placeholder="كلمة المرور (8+ أحرف)"
                                  className="h-9 px-3 bg-white border border-[#CBD5E1] rounded-lg text-xs text-right flex-1"
                                />
                                <button
                                  type="button"
                                  disabled={activateBusy}
                                  onClick={() => void handleActivateTechAccount(tech)}
                                  className="h-9 px-4 text-xs font-semibold text-white bg-[#0369A1] hover:bg-[#075985] rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-60"
                                >
                                  {activateBusy ? 'جاري التفعيل...' : 'حفظ وتفعيل'}
                                </button>
                                {activateError && (
                                  <span className="text-xs text-[#B91C1C]">
                                    {activateError}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {reviews.length > 0 && (
                    <div className="space-y-3 pt-4 border-t border-[#E2E8F0]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="font-display text-base font-bold text-[#0B192C]">
                          أحدث تقييمات العملاء للفنيين
                        </h2>
                        <button
                          type="button"
                          disabled={syncingRatings}
                          onClick={() => void handleSyncRatings()}
                          className="h-8 px-3 text-xs font-bold text-[#0A58CA] bg-[#0A58CA]/8 border border-[#0A58CA]/25 rounded-lg cursor-pointer disabled:opacity-50"
                        >
                          {syncingRatings ? 'جاري التحديث...' : 'تحديث متوسط تقييم الفنيين'}
                        </button>
                      </div>
                      <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-xl px-4">
                        {reviews.map((rev) => (
                          <div key={rev.id} className="py-3 space-y-1 text-xs sm:text-sm">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-[#0B192C]">
                                {rev.technicianName}{' '}
                                <span
                                  className="font-normal text-[#526071] tabular-nums"
                                  dir="ltr"
                                >
                                  ({rev.referenceCode})
                                </span>
                              </span>
                              <span className="inline-flex items-center gap-1 font-bold text-[#B45309] tabular-nums">
                                <Star className="w-3.5 h-3.5 fill-[#F59E0B] text-[#F59E0B]" />
                                {rev.score} / 5
                              </span>
                            </div>
                            {rev.comment && (
                              <p className="text-xs text-[#526071]">{rev.comment}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {tab === 'partners' && canPartners && (
                <PartnersTab
                  partners={partners}
                  partnerSales={partnerSales}
                  partnerInvoices={partnerInvoices}
                  merchantReviews={merchantReviews}
                  storeOrders={storeOrders}
                  isSuperAdmin={isSuperAdmin}
                  onPartnersChanged={setPartners}
                  onPartnerSalesChanged={setPartnerSales}
                  onPartnerInvoicesChanged={setPartnerInvoices}
                  onStoreOrdersChanged={setStoreOrders}
                  storefrontVisible={storefrontVisible}
                  storefrontToggleBusy={storefrontToggleBusy}
                  onToggleStorefront={async (nextVisible) => {
                    setStorefrontToggleBusy(true);
                    setError(null);
                    try {
                      const saved = await saveStorefrontVisibility(nextVisible);
                      setStorefrontVisible(saved);
                    } catch {
                      setError('تعذر تحديث حالة ظهور المعارض للعملاء حالياً.');
                    } finally {
                      setStorefrontToggleBusy(false);
                    }
                  }}
                />
              )}

              {tab === 'finance' && canFinance && (
                <FinanceTab
                  orders={orders}
                  technicians={technicians}
                  partnerSales={partnerSales}
                  storeOrders={storeOrders}
                  onOrderFinancialUpdated={handleOrderFinancialUpdated}
                />
              )}

              {tab === 'ai_whatsapp' && (canOrders || isSuperAdmin) && (
                <AdminAIWhatsAppTab
                  orders={orders}
                  customerRatings={customerRatings}
                  onOrderCreated={(newOrder) =>
                    setOrders((prev) => [newOrder, ...prev])
                  }
                  onOpenOrdersTab={() => setTab('orders')}
                />
              )}

              {tab === 'admins' && isSuperAdmin && user && (
                <AdminsTab
                  admins={admins}
                  isOwnerGoogle={isOwnerGoogle}
                  currentUid={user.uid}
                  onAdminsChanged={setAdmins}
                />
              )}

              {tab === 'calculator' && isSuperAdmin && <CalculatorPricingTab />}
            </div>
          )}
        </div>
      </div>

      {contractTech && (
        <ContractModal
          isOpen={Boolean(contractTech)}
          party={{
            name: contractTech.name,
            phone: contractTech.phone,
            nationalId: contractTech.nationalId,
            specialty: contractTech.specialty,
            governorate: contractTech.governorate,
            commissionRate: contractTech.commissionRate,
          }}
          onClose={() => setContractTech(null)}
        />
      )}

      {previewProofImage && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="معاينة إيصال التحويل"
          onClick={() => setPreviewProofImage(null)}
        >
          <div
            className="relative max-w-2xl w-full bg-white rounded-2xl p-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPreviewProofImage(null)}
              aria-label="إغلاق المعاينة"
              className="absolute left-4 top-4 w-9 h-9 rounded-full bg-white/90 text-[#0B192C] inline-flex items-center justify-center shadow cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={previewProofImage}
              alt="إيصال تحويل النسبة بالحجم الكامل"
              className="w-full max-h-[82vh] object-contain rounded-xl"
            />
          </div>
        </div>
      )}
      <ChangePasswordModal
        isOpen={showChangePassword}
        onClose={() => setShowChangePassword(false)}
      />
      <PricesAndWarrantyModal
        isOpen={warrantyOrder !== null}
        initialTab="certificate"
        initialWarranty={warrantyOrder}
        onClose={() => setWarrantyOrder(null)}
      />
    </main>
  );
}
