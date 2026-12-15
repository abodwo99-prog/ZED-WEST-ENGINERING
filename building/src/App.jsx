import React, { Suspense } from 'react'
import { Routes, Route } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import ProtectedRoute from './components/ProtectedRoute'
import AppShell from './components/AppShell'
import ErrorBoundary from './components/ErrorBoundary'

import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Accounts from './pages/Accounts'
import { BuildingMaintenance, Snaglist, LeakagesCompensations, PaymentTracking, DlpPqa, Reports, ServiceRequests } from './pages/Screens'

function Layout({ children }) { return <AppShell>{children}</AppShell> }

function AppRoutes() {
  return (
    <Suspense fallback={<div className="muted" style={{ padding: 20 }}>جارِ التحميل...</div>}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<ProtectedRoute><Layout><Dashboard /></Layout></ProtectedRoute>} />
        <Route path="/maintenance" element={<ProtectedRoute><Layout><BuildingMaintenance /></Layout></ProtectedRoute>} />
        <Route path="/snaglist" element={<ProtectedRoute><Layout><Snaglist /></Layout></ProtectedRoute>} />
        <Route path="/leakages" element={<ProtectedRoute><Layout><LeakagesCompensations /></Layout></ProtectedRoute>} />
        <Route path="/payments" element={<ProtectedRoute><Layout><PaymentTracking /></Layout></ProtectedRoute>} />
        <Route path="/dlp-pqa" element={<ProtectedRoute><Layout><DlpPqa /></Layout></ProtectedRoute>} />
        <Route path="/service-requests" element={<ProtectedRoute><Layout><ServiceRequests /></Layout></ProtectedRoute>} />
        <Route path="/reports" element={<ProtectedRoute><Layout><Reports /></Layout></ProtectedRoute>} />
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
