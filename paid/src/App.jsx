import React, { lazy, Suspense } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import ProtectedRoute from './components/ProtectedRoute'
import AppShell from './components/AppShell'
import ErrorBoundary from './components/ErrorBoundary'

import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Orders from './pages/Orders'
import OrderDetail from './pages/OrderDetail'
import Units from './pages/Units'
import UnitDebts from './pages/UnitDebts'
import UnpaidReport from './pages/UnpaidReport'
const ReportsEntry = () => (['fm_dispatcher', 'fm_admin'].includes(useAuth().profile?.role) ? <UnpaidReport /> : <Reports />)
import Capacity from './pages/Capacity'
import Attendance from './pages/Attendance'
import Workers from './pages/Workers'
import Contractors from './pages/Contractors'
import Specialties from './pages/Specialties'
import Accounts from './pages/Accounts'
import OrderLog from './pages/OrderLog'
import Holidays from './pages/Holidays'
const Reports = lazy(() => import('./pages/Reports'))
import PublicRating from './pages/PublicRating'
import UploadByLink from './pages/UploadByLink'
import Leakage from './pages/Leakage'
import ZoneOwner from './pages/ZoneOwner'

function Layout({ children }) {
  return <AppShell>{children}</AppShell>
}

function AppRoutes() {
  return (
    <Suspense fallback={<div className="muted" style={{ padding: 20 }}>جارِ التحميل...</div>}>
      <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/rate/:token" element={<PublicRating />} />
      <Route path="/upload/:token" element={<UploadByLink />} />
      <Route path="/" element={<ProtectedRoute><Layout><Dashboard /></Layout></ProtectedRoute>} />
      <Route path="/orders" element={<ProtectedRoute><Layout><Orders /></Layout></ProtectedRoute>} />
      <Route path="/orders/:id" element={<ProtectedRoute><Layout><OrderDetail /></Layout></ProtectedRoute>} />
      <Route path="/unpaid-report" element={<Navigate to="/reports" replace />} />
      <Route path="/leakage" element={<ProtectedRoute><Layout><Leakage /></Layout></ProtectedRoute>} />
      <Route path="/zone" element={<ProtectedRoute roles={['admin', 'zone_owner']} flag="zone_access"><Layout><ZoneOwner /></Layout></ProtectedRoute>} />
      <Route path="/units" element={<ProtectedRoute roles={['admin', 'viewer', 'fm_dispatcher', 'fm_admin', 'opm_site_eng']}><Layout><Units /></Layout></ProtectedRoute>} />
      <Route path="/unit-debts" element={<ProtectedRoute roles={['admin', 'viewer', 'fm_dispatcher', 'fm_admin', 'opm_site_eng']}><Layout><UnitDebts /></Layout></ProtectedRoute>} />
      <Route path="/capacity" element={<ProtectedRoute roles={['admin', 'viewer', 'fm_dispatcher', 'provider_dispatcher', 'provider_admin']}><Layout><Capacity /></Layout></ProtectedRoute>} />
      <Route path="/attendance" element={<ProtectedRoute roles={['admin', 'provider_admin']}><Layout><Attendance /></Layout></ProtectedRoute>} />
      <Route path="/workers" element={<ProtectedRoute roles={['admin', 'viewer', 'provider_dispatcher', 'provider_admin']}><Layout><Workers /></Layout></ProtectedRoute>} />
      <Route path="/contractors" element={<ProtectedRoute roles={['admin', 'viewer']}><Layout><Contractors /></Layout></ProtectedRoute>} />
      <Route path="/specialties" element={<ProtectedRoute roles={['admin']}><Layout><Specialties /></Layout></ProtectedRoute>} />
      <Route path="/reports" element={<ProtectedRoute roles={['admin', 'viewer', 'opm_site_eng', 'fm_dispatcher', 'fm_admin', 'provider_dispatcher']}><Layout><ReportsEntry /></Layout></ProtectedRoute>} />
      <Route path="/order-log" element={<ProtectedRoute roles={['admin', 'viewer', 'fm_dispatcher', 'fm_admin', 'opm_site_eng']}><Layout><OrderLog /></Layout></ProtectedRoute>} />
      <Route path="/holidays" element={<ProtectedRoute roles={['admin']}><Layout><Holidays /></Layout></ProtectedRoute>} />
      <Route path="/accounts" element={<ProtectedRoute roles={['admin']}><Layout><Accounts /></Layout></ProtectedRoute>} />
    </Routes>
    </Suspense>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </ErrorBoundary>
  )
}
