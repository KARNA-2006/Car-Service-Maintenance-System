import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import ServicesPage from './pages/ServicesPage';
import VehiclesPage from './pages/VehiclesPage';
import BookingsPage from './pages/BookingsPage';
import JobCardsPage from './pages/JobCardsPage';
import InvoicesPaymentsPage from './pages/InvoicesPaymentsPage';
import LoyaltyOffersPage from './pages/LoyaltyOffersPage';
import InsightsRemindersPage from './pages/InsightsRemindersPage';
import SupportChatPage from './pages/SupportChatPage';
import FeedbackPage from './pages/FeedbackPage';
import AdminManagementPage from './pages/AdminManagementPage';
import ProfilePage from './pages/ProfilePage';
import StorePage from './pages/StorePage';

function ProtectedRoute({ children, allowedRoles }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-sm text-slate-400">
        Loading ApexAuto...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}

function PublicOnlyRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user) return <Navigate to="/dashboard" replace />;
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route
            path="/login"
            element={
              <PublicOnlyRoute>
                <LoginPage />
              </PublicOnlyRoute>
            }
          />

          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route path="dashboard" element={<DashboardPage />} />

            <Route
              path="services"
              element={
                <ProtectedRoute allowedRoles={['admin', 'customer']}>
                  <ServicesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="vehicles"
              element={
                <ProtectedRoute allowedRoles={['admin', 'customer', 'mechanic']}>
                  <VehiclesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="bookings"
              element={
                <ProtectedRoute allowedRoles={['admin', 'customer', 'support']}>
                  <BookingsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="job-cards"
              element={
                <ProtectedRoute allowedRoles={['admin', 'mechanic', 'customer', 'support']}>
                  <JobCardsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="store"
              element={
                <ProtectedRoute allowedRoles={['admin', 'customer']}>
                  <StorePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="invoices"
              element={
                <ProtectedRoute allowedRoles={['admin', 'customer']}>
                  <InvoicesPaymentsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="loyalty"
              element={
                <ProtectedRoute allowedRoles={['admin', 'customer']}>
                  <LoyaltyOffersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="insights"
              element={
                <ProtectedRoute allowedRoles={['admin', 'customer']}>
                  <InsightsRemindersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="support"
              element={
                <ProtectedRoute allowedRoles={['admin', 'customer', 'support']}>
                  <SupportChatPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="feedback"
              element={
                <ProtectedRoute allowedRoles={['admin', 'customer', 'support']}>
                  <FeedbackPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="admin/management"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <AdminManagementPage />
                </ProtectedRoute>
              }
            />
            <Route path="profile" element={<ProfilePage />} />
          </Route>

          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}