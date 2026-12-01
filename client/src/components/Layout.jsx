import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Wrench,
  Car,
  CalendarClock,
  ClipboardCheck,
  Receipt,
  Gift,
  TrendingUp,
  MessageSquare,
  Star,
  Settings,
  UserCircle,
  LogOut,
  Menu,
  X,
  AlertTriangle,
  ShoppingBag,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const NAV_BY_ROLE = {
  admin: [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/services', label: 'Service Catalog', icon: Wrench },
    { to: '/store', label: 'Parts & Accessories', icon: ShoppingBag },
    { to: '/bookings', label: 'Bookings', icon: CalendarClock },
    { to: '/job-cards', label: 'Job Cards & Workflow', icon: ClipboardCheck },
    { to: '/invoices', label: 'Invoices & Payments', icon: Receipt },
    { to: '/vehicles', label: 'Vehicles & Passports', icon: Car },
    { to: '/loyalty', label: 'Loyalty & Offers', icon: Gift },
    { to: '/insights', label: 'Insights & Reminders', icon: TrendingUp },
    { to: '/support', label: 'Support & Chat', icon: MessageSquare },
    { to: '/feedback', label: 'Feedback & Ratings', icon: Star },
    { to: '/admin/management', label: 'Users & Settings', icon: Settings },
    { to: '/profile', label: 'Profile', icon: UserCircle },
  ],
  mechanic: [
    { to: '/dashboard', label: 'Mechanic Dashboard', icon: LayoutDashboard },
    { to: '/job-cards', label: 'Assigned Jobs', icon: ClipboardCheck },
    { to: '/vehicles', label: 'Vehicle Passports', icon: Car },
    { to: '/profile', label: 'Profile', icon: UserCircle },
  ],
  customer: [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/services', label: 'Browse Services', icon: Wrench },
    { to: '/store', label: 'Parts & Accessories', icon: ShoppingBag },
    { to: '/vehicles', label: 'My Vehicles & Passport', icon: Car },
    { to: '/bookings', label: 'Appointments', icon: CalendarClock },
    { to: '/job-cards', label: 'Live Service & Estimates', icon: ClipboardCheck },
    { to: '/invoices', label: 'Invoices & Payments', icon: Receipt },
    { to: '/loyalty', label: 'Rewards & Offers', icon: Gift },
    { to: '/insights', label: 'Insights & Reminders', icon: TrendingUp },
    { to: '/support', label: 'Support & Chat', icon: MessageSquare },
    { to: '/feedback', label: 'Feedback', icon: Star },
    { to: '/profile', label: 'Profile', icon: UserCircle },
  ],
  support: [
    { to: '/dashboard', label: 'Support Dashboard', icon: LayoutDashboard },
    { to: '/bookings', label: 'Bookings Lookup', icon: CalendarClock },
    { to: '/job-cards', label: 'Job Cards & Workflow', icon: ClipboardCheck },
    { to: '/support', label: 'Tickets & Live Chat', icon: MessageSquare },
    { to: '/feedback', label: 'Service Reviews', icon: Star },
    { to: '/profile', label: 'Profile', icon: UserCircle },
  ],
};

const ROLE_LABELS = {
  admin: 'Garage Admin',
  mechanic: 'Mechanic',
  customer: 'Customer',
  support: 'Support Agent',
};

export default function Layout() {
  const { user, logout, garageSettings } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const navigate = useNavigate();

  const navItems = NAV_BY_ROLE[user?.role] || [];

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex">
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-slate-900 border-r border-slate-800 flex flex-col transform transition-transform duration-200 lg:static lg:translate-x-0 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center font-bold text-sm">
                AA
              </div>
              <span className="font-bold text-white tracking-tight">
                {garageSettings?.garageName?.split(' ')[0] || 'ApexAuto'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">Car Service & Maintenance</p>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-slate-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition ${isActive
                  ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                  : 'text-slate-300 hover:bg-slate-800/80 hover:text-white border border-transparent'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-800">
          <div className="mb-3">
            <p className="text-sm font-semibold text-white truncate">{user?.name}</p>
            <p className="text-xs text-slate-400 truncate">{user?.email}</p>
            <span className="inline-block mt-1.5 text-[11px] px-2 py-0.5 rounded bg-slate-800 text-amber-400 border border-slate-700 font-medium">
              {ROLE_LABELS[user?.role] || user?.role}
            </span>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full btn-secondary text-xs justify-center"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 bg-slate-900/70 backdrop-blur border-b border-slate-800 px-4 lg:px-6 flex items-center justify-between sticky top-0 z-20">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden text-slate-300 hover:text-white"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-medium text-slate-300 hidden sm:inline">
              {garageSettings?.garageName || 'ApexAuto Service Centre'}
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs">
            {user?.role === 'customer' && (
              <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 font-medium">
                {user.loyaltyPoints || 0} Reward Pts
              </span>
            )}
          </div>
        </header>

        {user?.role === 'customer' && !user?.isVerified && (
          <div className="bg-amber-500/10 border-b border-amber-500/30 px-4 lg:px-6 py-2 flex items-center justify-between gap-3 text-xs text-amber-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Your account email is not OTP-verified yet.</span>
            </div>
            <NavLink to="/profile" className="font-semibold text-amber-400 hover:underline shrink-0">
              Verify via OTP →
            </NavLink>
          </div>
        )}

        <main className="flex-1 p-4 lg:p-6 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}