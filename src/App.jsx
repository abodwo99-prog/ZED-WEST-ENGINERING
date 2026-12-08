import React, { lazy, Suspense } from 'react'
import { Routes, Route } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import ProtectedRoute from './components/ProtectedRoute'
import Sidebar from './components/Sidebar'
import NotificationBell from './components/NotificationBell'

import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Orders from './pages/Orders'
import OrderDetail from './pages/OrderDetail'
import Capacity from './pages/Capacity'
import Attendance from './pages/Attendance'
import Workers from './pages/Workers'
import Contractors from './pages/Contractors'
import Specialties from './pages/Specialties'
import Accounts from './pages/Accounts'
import OrderLog from './pages/OrderLog'
const Reports = lazy(() => import('./pages/Reports'))
import PublicRating from './pages/PublicRating'

function Layout({ children }) {
  return (
    <div className="app-shell">
      <Sidebar />
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <div className="topbar">
          <NotificationBell />
        </div>
        <main className="main" style={{ flex: 1 }}>{children}</main>
      </div>
    </div>
  )
}

function AppRoutes() {
  return (
    <Suspense fallback={<div className="muted" style={{ padding: 20 }}>جارِ التحميل...</div>}>
      <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/rate/:token" element={<PublicRating />} />
      <Route path="/" element={<ProtectedRoute><Layout><Dashboard /></Layout></ProtectedRoute>} />
      <Route path="/orders" element={<ProtectedRoute><Layout><Orders /></Layout></ProtectedRoute>} />
      <Route path="/orders/:id" element={<ProtectedRoute><Layout><OrderDetail /></Layout></ProtectedRoute>} />
      <Route path="/capacity" element={<ProtectedRoute roles={['admin', 'viewer']}><Layout><Capacity /></Layout></ProtectedRoute>} />
      <Route path="/attendance" element={<ProtectedRoute roles={['admin', 'contractor']}><Layout><Attendance /></Layout></ProtectedRoute>} />
      <Route path="/workers" element={<ProtectedRoute><Layout><Workers /></Layout></ProtectedRoute>} />
      <Route path="/contractors" element={<ProtectedRoute roles={['admin', 'viewer']}><Layout><Contractors /></Layout></ProtectedRoute>} />
      <Route path="/specialties" element={<ProtectedRoute roles={['admin']}><Layout><Specialties /></Layout></ProtectedRoute>} />
      <Route path="/reports" element={<ProtectedRoute roles={['admin', 'viewer']}><Layout><Reports /></Layout></ProtectedRoute>} />
      <Route path="/order-log" element={<ProtectedRoute roles={['admin', 'viewer']}><Layout><OrderLog /></Layout></ProtectedRoute>} />
      <Route path="/accounts" element={<ProtectedRoute roles={['admin']}><Layout><Accounts /></Layout></ProtectedRoute>} />
    </Routes>
    </Suspense>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  )
}
