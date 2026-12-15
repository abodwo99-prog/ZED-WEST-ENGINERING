import React, { Suspense } from 'react'
import { Routes, Route } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import ProtectedRoute from './components/ProtectedRoute'
import AppShell from './components/AppShell'
import ErrorBoundary from './components/ErrorBoundary'

import Login from './pages/Login'
import Dashboard from './pages/Dashboard'

function Layout({ children }) { return <AppShell>{children}</AppShell> }

function AppRoutes() {
  return (
    <Suspense fallback={<div className="muted" style={{ padding: 20 }}>جارِ التحميل...</div>}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<ProtectedRoute><Layout><Dashboard /></Layout></ProtectedRoute>} />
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
