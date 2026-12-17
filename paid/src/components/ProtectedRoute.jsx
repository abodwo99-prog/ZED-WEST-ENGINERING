import React from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export default function ProtectedRoute({ children, roles, flag }) {
  const { session, profile, loading } = useAuth()

  if (loading) return <div style={{ padding: 40 }}>جارِ التحميل...</div>
  if (!session) return <Navigate to="/login" replace />
  if (roles && profile && !roles.includes(profile.role) && !(flag && profile[flag])) {
    return <div style={{ padding: 40 }}>ليس لديك صلاحية للوصول إلى هذه الصفحة.</div>
  }
  return children
}
