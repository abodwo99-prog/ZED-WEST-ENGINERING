import React, { Suspense } from 'react'
import { Routes, Route } from 'react-router-dom'
import { Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import Start from './pages/Start'
import Csat from './pages/Csat'
import { STAFF, DISPATCH } from './lib/roles'
import ProtectedRoute from './components/ProtectedRoute'
import AppShell from './components/AppShell'
import ErrorBoundary from './components/ErrorBoundary'

import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Accounts from './pages/Accounts'
import { MasterScreen, CommandCenter, Contractors, Monitoring, InventoryScreen, AlarmsScreen } from './pages/Screens'
import SearchPage from './pages/SearchPage'
import { BuildingMaintenance, Snaglist, LeakagesCompensations, PaymentTracking, DlpPqa, Reports, ServiceRequests, BuildingsHub } from './pages/Screens'

function Layout({ children }) { return <AppShell>{children}</AppShell> }

function Home() {
  const { profile } = useAuth()
  if (profile?.role === 'contractor') return <Navigate to="/snaglist" replace />
  return <Dashboard />
}

function AppRoutes() {
  return (
    <Suspense fallback={<div className="muted" style={{ padding: 20 }}>جارِ التحميل...</div>}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<ProtectedRoute><Layout><Home /></Layout></ProtectedRoute>} />
        <Route path="/buildings" element={<ProtectedRoute roles={STAFF}><Layout><BuildingsHub /></Layout></ProtectedRoute>} />
        <Route path="/maintenance" element={<ProtectedRoute roles={STAFF}><Layout><BuildingsHub start="maint" /></Layout></ProtectedRoute>} />
        <Route path="/snaglist" element={<ProtectedRoute><Layout><Snaglist /></Layout></ProtectedRoute>} />
        <Route path="/contractors" element={<ProtectedRoute roles={STAFF}><Layout><Contractors /></Layout></ProtectedRoute>} />
        <Route path="/alarms" element={<ProtectedRoute roles={STAFF}><Layout><AlarmsScreen /></Layout></ProtectedRoute>} />
        <Route path="/monitoring" element={<ProtectedRoute roles={STAFF}><Layout><BuildingsHub start="walk" /></Layout></ProtectedRoute>} />
        <Route path="/inventory" element={<ProtectedRoute roles={STAFF}><Layout><InventoryScreen /></Layout></ProtectedRoute>} />
        <Route path="/leakages" element={<ProtectedRoute roles={STAFF}><Layout><LeakagesCompensations /></Layout></ProtectedRoute>} />
        <Route path="/payments" element={<ProtectedRoute roles={DISPATCH}><Layout><PaymentTracking /></Layout></ProtectedRoute>} />
        <Route path="/dlp-pqa" element={<ProtectedRoute roles={STAFF}><Layout><DlpPqa /></Layout></ProtectedRoute>} />
        <Route path="/service-requests" element={<ProtectedRoute roles={STAFF}><Layout><ServiceRequests /></Layout></ProtectedRoute>} />
        <Route path="/command" element={<ProtectedRoute roles={STAFF}><Layout><CommandCenter /></Layout></ProtectedRoute>} />
        <Route path="/start" element={<ProtectedRoute roles={STAFF}><Layout><Start /></Layout></ProtectedRoute>} />
        <Route path="/csat" element={<ProtectedRoute roles={STAFF}><Layout><Csat /></Layout></ProtectedRoute>} />
        <Route path="/search" element={<ProtectedRoute roles={STAFF}><Layout><SearchPage /></Layout></ProtectedRoute>} />
        <Route path="/master" element={<ProtectedRoute roles={STAFF}><Layout><BuildingsHub start="master" /></Layout></ProtectedRoute>} />
        <Route path="/reports" element={<ProtectedRoute roles={STAFF}><Layout><Reports /></Layout></ProtectedRoute>} />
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
