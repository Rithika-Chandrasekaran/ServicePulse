import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import AdminLayout from './layouts/AdminLayout.jsx';
import PublicLayout from './layouts/PublicLayout.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/AdminDashboard.jsx';
import Services from './pages/Services.jsx';
import ServiceDetails from './pages/ServiceDetails.jsx';
import Incidents from './pages/Incidents.jsx';
import IncidentDetails from './pages/IncidentDetails.jsx';
import Team from './pages/Team.jsx';
import Analytics from './pages/Analytics.jsx';
import PublicStatus from './pages/PublicStatus.jsx';
import NotFound from './pages/NotFound.jsx';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Public */}
          <Route element={<PublicLayout />}>
            <Route path="/status" element={<PublicStatus />} />
          </Route>

          <Route path="/login" element={<Login />} />

          {/* Authenticated */}
          <Route
            element={
              <ProtectedRoute>
                <AdminLayout />
              </ProtectedRoute>
            }
          >
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/services" element={<Services />} />
            <Route path="/services/:id" element={<ServiceDetails />} />
            <Route path="/incidents" element={<Incidents />} />
            <Route path="/incidents/:id" element={<IncidentDetails />} />
            <Route
              path="/team"
              element={
                <ProtectedRoute roles={['admin']}>
                  <Team />
                </ProtectedRoute>
              }
            />
            <Route path="/analytics" element={<Analytics />} />
          </Route>

          {/* Redirects */}
          <Route path="/" element={<Navigate to="/status" replace />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
