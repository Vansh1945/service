import { useState, useEffect, useMemo } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  FiMenu, FiX, FiHome, FiCheckCircle, FiUsers, FiCalendar,
  FiDollarSign, FiTag, FiAlertCircle, FiChevronDown,
  FiLogOut, FiUser, FiSettings, FiCreditCard, FiActivity,
  FiMessageSquare, FiHelpCircle, FiLayers, FiLayout, FiPhoneCall, FiShield, FiTerminal,
  FiMapPin, FiMail, FiSend, FiClock, FiAward, FiFileText, FiSliders
} from 'react-icons/fi';
import { useAuth } from '../context/auth';
import { useAdminFilter } from '../context/AdminFilterContext';
import NotificationBell from '../components/NotificationBell';
import AdminSearchBar from '../components/AdminSearchBar';
import AdminFilterBar, { getRouteFilterConfig } from '../components/AdminFilterBar';

const MENU_GROUPS = [
  {
    id: 'dashboard',
    title: 'Dashboard & Analytics',
    items: [
      { name: 'Dashboard', path: '/admin/dashboard', icon: FiHome },
      { name: 'Live Map Dashboard', path: '/admin/live-map', icon: FiMapPin },
    ],
  },
  {
    id: 'users',
    title: 'User Management',
    items: [
      { name: 'Approved Providers', path: '/admin/approve-providers', icon: FiCheckCircle },
      { name: 'Pending Providers', path: '/admin/providers', icon: FiUsers },
      { name: 'All Customers', path: '/admin/customers', icon: FiUser },
    ],
  },
  {
    id: 'bookings',
    title: 'Bookings & Zones',
    items: [
      { name: 'Bookings', path: '/admin/bookings', icon: FiCalendar },
      { name: 'Add Services', path: '/admin/add-services', icon: FiLayers },
      { name: 'Category & Banner', path: '/admin/category-banner', icon: FiLayout },
      { name: 'Zone Management', path: '/admin/zone-management', icon: FiLayers },
    ],
  },
  {
    id: 'financials',
    title: 'Financials & Operations',
    items: [
      { name: 'Finance Dashboard', path: '/admin/finance-dashboard', icon: FiHome },
      { name: 'Payment Management', path: '/admin/payments', icon: FiCreditCard },
      { name: 'Transactions Ledger', path: '/admin/transactions', icon: FiActivity },
      { name: 'Refund Management', path: '/admin/refunds', icon: FiDollarSign },
      { name: 'Cash Payments', path: '/admin/cash-payments', icon: FiDollarSign },
      { name: 'Customer Wallets', path: '/admin/customer-wallets', icon: FiUser },
      { name: 'Provider Wallets', path: '/admin/provider-wallets', icon: FiUsers },
      { name: 'Provider Earnings', path: '/admin/provider-earnings', icon: FiActivity },
      { name: 'Withdrawals / Payout', path: '/admin/payout', icon: FiCreditCard },
      { name: 'Settlements', path: '/admin/settlements', icon: FiLayers },
      { name: 'Commission Settings', path: '/admin/commission', icon: FiDollarSign },
      { name: 'Razorpay Management', path: '/admin/razorpay', icon: FiTerminal },
      { name: 'Failed Payments', path: '/admin/failed-payments', icon: FiAlertCircle },
      { name: 'Financial Reports', path: '/admin/earning-reports', icon: FiFileText },
      { name: 'Audit Logs', path: '/admin/audit-logs', icon: FiShield },
      { name: 'Coupons', path: '/admin/coupons', icon: FiTag },
      { name: 'Surge Surcharges', path: '/admin/surge', icon: FiAlertCircle },
      { name: 'Referrals & Rewards', path: '/admin/referrals', icon: FiAward },
    ],
  },
  {
    id: 'support',
    title: 'Support & Interaction',
    items: [
      { name: 'Complaint', path: '/admin/complaints', icon: FiAlertCircle },
      { name: 'Feedback', path: '/admin/feedback', icon: FiMessageSquare },
      { name: 'User Contacts', path: '/admin/user-contacts', icon: FiPhoneCall },
      { name: 'Chat Monitor', path: '/admin/chat-monitor', icon: FiMessageSquare },
    ],
  },
  {
    id: 'notifications',
    title: 'Notifications',
    items: [
      { name: 'Compose Notification', path: '/admin/compose-notification', icon: FiSend },
      { name: 'Rule-Based Event Templates', path: '/admin/event-templates', icon: FiLayers },
      { name: 'Broadcast History', path: '/admin/broadcast-history', icon: FiClock },
    ],
  },
  {
    id: 'system',
    title: 'System & Security',
    items: [
      { name: 'Fraud Detection', path: '/admin/fraud', icon: FiShield },
      { name: 'System Logs', path: '/admin/system-logs', icon: FiTerminal },
      { name: 'Provider Test', path: '/admin/add-questions', icon: FiHelpCircle },
    ],
  },
  {
    id: 'setup',
    title: 'Configuration',
    items: [
      { name: 'Settings', path: '/admin/settings', icon: FiSettings },
      { name: 'Branding Management', path: '/admin/branding', icon: FiLayout },
      { name: 'App Analytics & User Activity', path: '/admin/app-analytics', icon: FiActivity },
      { name: 'Email Templates', path: '/admin/email-templates', icon: FiMail },
      { name: 'PDF Templates', path: '/admin/pdf-templates', icon: FiFileText },
    ],
  },
];

const SidebarNav = ({
  collapsedGroups,
  toggleGroup,
  currentPath,
  isDashboardActive,
  onNavigate,
}) => (
  <nav className="flex-1 px-3 py-4 space-y-3 overflow-y-auto min-h-0" aria-label="Admin sidebar navigation">
    {MENU_GROUPS.map((group) => {
      const isCollapsed = collapsedGroups[group.id];
      return (
        <div key={group.id} className="space-y-1">
          <button
            type="button"
            onClick={() => toggleGroup(group.id)}
            aria-expanded={!isCollapsed}
            className="flex items-center justify-between w-full px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-500 hover:text-neutral-900 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-primary/20"
          >
            <span>{group.title}</span>
            <FiChevronDown
              aria-hidden="true"
              className={`w-3.5 h-3.5 transition-transform duration-200 ${
                isCollapsed ? '-rotate-90' : ''
              }`}
            />
          </button>
          {!isCollapsed && (
            <div className="space-y-0.5 pl-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive =
                  currentPath === item.path ||
                  (item.name === 'Dashboard' && isDashboardActive);
                return (
                  <Link
                    key={item.name}
                    to={item.path}
                    onClick={onNavigate}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex items-center px-3 py-2 text-sm rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-primary/20 ${
                      isActive
                        ? 'bg-primary text-white font-semibold shadow-sm'
                        : 'text-secondary font-medium hover:bg-neutral-100 hover:text-neutral-900'
                    }`}
                  >
                    <Icon className="w-4 h-4 mr-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.name}</span>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      );
    })}
  </nav>
);

const AdminLayout = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logoutUser, systemSettings: authSystemSettings = {}, activeBranding = {} } = useAuth();
  const { showGlobalFilterBar, setShowGlobalFilterBar } = useAdminFilter();
  const hasFilterConfig = !!getRouteFilterConfig(location.pathname);

  const logo = activeBranding?.logo || authSystemSettings?.logo || null;
  const companyName = authSystemSettings?.companyName || 'Raj Electrical Services';
  const appName = activeBranding?.appName || 'Admin Panel';

  const [collapsedGroups, setCollapsedGroups] = useState({
    dashboard: false,
    users: false,
    bookings: false,
    financials: true,
    support: false,
    notifications: true,
    system: true,
    setup: true,
  });

  const toggleGroup = (groupId) => {
    setCollapsedGroups((prev) => ({
      ...prev,
      [groupId]: !prev[groupId],
    }));
  };

  const isDashboardActive =
    location.pathname === '/admin' || location.pathname === '/admin/dashboard';

  // Auto-expand group containing current active route
  useEffect(() => {
    MENU_GROUPS.forEach((group) => {
      const hasActiveChild = group.items.some(
        (item) =>
          location.pathname === item.path ||
          (item.name === 'Dashboard' && isDashboardActive)
      );
      if (hasActiveChild) {
        setCollapsedGroups((prev) =>
          prev[group.id] ? { ...prev, [group.id]: false } : prev
        );
      }
    });
  }, [location.pathname, isDashboardActive]);

  const searchMenuGroups = useMemo(
    () =>
      MENU_GROUPS.map((g) => ({
        ...g,
        items: g.items.map((i) => ({
          ...i,
          icon: <i.icon className="w-4 h-4" />,
        })),
      })),
    []
  );

  const currentPageTitle = useMemo(() => {
    if (isDashboardActive) return 'Dashboard';
    const found = MENU_GROUPS.flatMap((g) => g.items).find(
      (item) => item.path === location.pathname
    );
    return found?.name || 'Admin';
  }, [location.pathname, isDashboardActive]);

  const handleLogout = () => {
    logoutUser();
    setProfileDropdownOpen(false);
    navigate('/login');
  };

  const getUserInitials = () => {
    if (!user?.name) return 'A';
    return user.name
      .split(' ')
      .map((name) => name[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  return (
    <div className="flex h-screen bg-neutral-100/60 overflow-hidden">
      {/* Mobile sidebar overlay */}
      <div
        className={`fixed inset-0 z-50 lg:hidden transition-opacity duration-200 ${
          sidebarOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div
          className="fixed inset-0 bg-black/40"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />

        <div
          className={`relative flex flex-col w-72 max-w-[calc(100vw-3rem)] h-full bg-white shadow-xl transform transition-transform duration-200 ease-out ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="flex items-center justify-between h-16 px-4 border-b border-neutral-200 shrink-0">
            <div className="flex items-center flex-1 min-w-0 pr-2">
              {logo && (
                <img
                  src={logo}
                  alt={companyName}
                  loading="eager"
                  decoding="async"
                  className="h-8 w-auto object-contain mr-2.5 shrink-0"
                />
              )}
              <div className="flex flex-col min-w-0">
                <span className="text-sm font-bold text-neutral-900 truncate leading-tight">
                  {companyName}
                </span>
                <span className="text-[11px] font-semibold text-primary truncate">
                  {appName}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close sidebar"
              className="p-1.5 shrink-0 rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-secondary transition-colors"
            >
              <FiX className="w-5 h-5" />
            </button>
          </div>

          <SidebarNav
            collapsedGroups={collapsedGroups}
            toggleGroup={toggleGroup}
            currentPath={location.pathname}
            isDashboardActive={isDashboardActive}
            onNavigate={() => setSidebarOpen(false)}
          />
        </div>
      </div>

      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:shrink-0">
        <div className="flex flex-col w-64 h-full bg-white border-r border-neutral-200">
          <div className="flex items-center h-16 px-5 border-b border-neutral-200 shrink-0">
            <div className="flex items-center min-w-0">
              {logo && (
                <img
                  src={logo}
                  alt={companyName}
                  loading="eager"
                  decoding="async"
                  className="h-8 w-auto object-contain mr-3 shrink-0"
                />
              )}
              <div className="flex flex-col min-w-0">
                <span className="text-sm font-bold text-neutral-900 truncate leading-tight">
                  {companyName}
                </span>
                <span className="text-[11px] font-semibold text-primary truncate">
                  {appName}
                </span>
              </div>
            </div>
          </div>

          <SidebarNav
            collapsedGroups={collapsedGroups}
            toggleGroup={toggleGroup}
            currentPath={location.pathname}
            isDashboardActive={isDashboardActive}
          />
        </div>
      </aside>

      {/* Main content area */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <header className="bg-white border-b border-neutral-200 z-30 shrink-0 h-16 flex items-center px-4 lg:px-6">
          <div className="flex items-center justify-between w-full gap-4">
            <div className="flex items-center flex-1 min-w-0 gap-3">
              <button
                type="button"
                aria-label="Open navigation menu"
                className="p-2 rounded-lg text-secondary lg:hidden hover:bg-neutral-100 transition-colors shrink-0"
                onClick={() => setSidebarOpen(true)}
              >
                <FiMenu className="w-5 h-5" />
              </button>

              <h1 className="text-base font-bold text-neutral-900 lg:hidden truncate shrink-0">
                {currentPageTitle}
              </h1>

              <div className="hidden lg:flex items-center flex-1 max-w-xl gap-3">
                <div className="flex-1 min-w-0">
                  <AdminSearchBar
                    isGlobal={true}
                    menuGroups={searchMenuGroups}
                    placeholder="Search customers, providers, bookings, payments..."
                  />
                </div>
                {hasFilterConfig && (
                  <button
                    type="button"
                    onClick={() => setShowGlobalFilterBar(!showGlobalFilterBar)}
                    title={showGlobalFilterBar ? 'Hide Global Filters' : 'Show Global Filters'}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors shrink-0 ${
                      showGlobalFilterBar
                        ? 'bg-primary text-white border-primary'
                        : 'bg-white border-neutral-200 text-neutral-600 hover:bg-neutral-50 hover:text-secondary'
                    }`}
                  >
                    <FiSliders className="w-3.5 h-3.5" />
                    <span>Global Filters</span>
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center space-x-3 shrink-0">
              <NotificationBell />

              <div className="relative">
                {profileDropdownOpen && (
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setProfileDropdownOpen(false)}
                  />
                )}
                <button
                  type="button"
                  aria-expanded={profileDropdownOpen}
                  className="flex items-center space-x-2.5 p-1.5 rounded-lg hover:bg-neutral-100 transition-colors focus:outline-none focus:ring-2 focus:ring-primary/30 relative z-40"
                  onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
                >
                  {user?.profilePicUrl ? (
                    <img
                      src={user.profilePicUrl}
                      alt="Admin Profile"
                      loading="lazy"
                      decoding="async"
                      className="w-8 h-8 rounded-full object-cover ring-1 ring-neutral-200 shrink-0"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-white font-semibold text-xs shrink-0">
                      {getUserInitials()}
                    </div>
                  )}
                  <div className="hidden md:block text-left min-w-0 max-w-[150px]">
                    <p className="text-sm font-semibold text-neutral-900 truncate leading-tight">
                      {user?.name || 'Admin'}
                    </p>
                    <p className="text-[11px] text-neutral-500 truncate leading-tight">
                      {user?.email || 'admin@example.com'}
                    </p>
                  </div>
                  <FiChevronDown
                    className={`w-4 h-4 text-neutral-500 shrink-0 transition-transform duration-200 ${
                      profileDropdownOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {profileDropdownOpen && (
                  <div className="absolute right-0 mt-2 w-56 bg-white rounded-xl shadow-lg py-1.5 z-40 border border-neutral-200">
                    <div className="px-4 py-2.5 border-b border-neutral-100">
                      <p className="text-sm font-semibold text-neutral-900 truncate">
                        {user?.name || 'Admin'}
                      </p>
                      <p className="text-xs text-neutral-500 truncate">
                        {user?.email || 'admin@example.com'}
                      </p>
                    </div>

                    <Link
                      to="/admin/profile"
                      className="flex items-center px-4 py-2 text-sm text-secondary hover:bg-neutral-50 hover:text-primary transition-colors"
                      onClick={() => setProfileDropdownOpen(false)}
                    >
                      <FiUser className="w-4 h-4 mr-3 text-neutral-400" />
                      <span>Profile Settings</span>
                    </Link>

                    <Link
                      to="/admin/settings"
                      className="flex items-center px-4 py-2 text-sm text-secondary hover:bg-neutral-50 hover:text-primary transition-colors"
                      onClick={() => setProfileDropdownOpen(false)}
                    >
                      <FiSettings className="w-4 h-4 mr-3 text-neutral-400" />
                      <span>Account Settings</span>
                    </Link>

                    <hr className="my-1 border-neutral-100" />

                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full flex items-center px-4 py-2 text-sm text-danger hover:bg-danger/10 transition-colors"
                    >
                      <FiLogOut className="w-4 h-4 mr-3" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto overflow-x-hidden bg-neutral-100/60 min-h-0 min-w-0">
          <div className="block lg:hidden sticky top-0 px-4 py-3 bg-white border-b border-neutral-200 z-20">
            <AdminSearchBar
              isGlobal={true}
              menuGroups={searchMenuGroups}
              placeholder="Search admin pages..."
            />
          </div>
          <div className="px-4 sm:px-6 py-5 space-y-4">
            <AdminFilterBar />
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
};

export default AdminLayout;
