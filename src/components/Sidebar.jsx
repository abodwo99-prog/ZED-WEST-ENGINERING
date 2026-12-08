import React from 'react'
import { NavLink } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

const LINKS = [
  { to: '/', label: 'لوحة التحكم', roles: ['admin', 'contractor', 'viewer'] },
  { to: '/orders', label: 'طلبات الإصلاح', roles: ['admin', 'contractor', 'viewer'] },
  { to: '/capacity', label: 'الطاقة الاستيعابية', roles: ['admin', 'viewer'] },
  { to: '/attendance', label: 'الحضور اليومي', roles: ['admin', 'contractor'] },
  { to: '/workers', label: 'العمال', roles: ['admin', 'contractor', 'viewer'] },
  { to: '/contractors', label: 'المقاولون', roles: ['admin', 'viewer'] },
  { to: '/reports', label: 'التقارير', roles: ['admin', 'viewer'] },
  { to: '/order-log', label: 'سجل الطلبات', roles: ['admin', 'viewer'] },
  { to: '/specialties', label: 'التخصصات', roles: ['admin'] },
  { to: '/accounts', label: 'الحسابات', roles: ['admin'] },
]

export default function Sidebar() {
  const { profile, signOut } = useAuth()
  const role = profile?.role

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        نظام إصلاح الوحدات
        <span>إدارة الصيانة والعمالة</span>
      </div>
      <nav>
        {LINKS.filter(l => l.roles.includes(role)).map(l => (
          <NavLink
            key={l.to}
            to={l.to}
            end={l.to === '/'}
            className={({ isActive }) => 'nav-link' + (isActive ? ' active' : '')}
          >
            {l.label}
          </NavLink>
        ))}
      </nav>
      <div className="sidebar-footer">
        <div>{profile?.full_name}</div>
        <div style={{ opacity: 0.7 }}>
          {role === 'admin' ? 'مدير النظام' : role === 'contractor' ? `مقاول${profile?.contractors?.name ? ' — ' + profile.contractors.name : ''}` : 'مشاهد'}
        </div>
        <button onClick={signOut}>تسجيل الخروج</button>
      </div>
    </aside>
  )
}
