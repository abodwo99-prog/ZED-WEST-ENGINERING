import React from 'react'
import { NavLink } from 'react-router-dom'
import Icon from './icons'

export const LINKS = [
  { to: '/', label: 'لوحة التحكم', icon: 'home', roles: ['admin', 'contractor', 'viewer'] },
  { to: '/orders', label: 'طلبات الخدمة المدفوعة', icon: 'orders', roles: ['admin', 'contractor', 'viewer'] },
  { to: '/capacity', label: 'الطاقة الاستيعابية', icon: 'capacity', roles: ['admin', 'viewer'] },
  { to: '/attendance', label: 'الحضور اليومي', icon: 'attendance', roles: ['admin', 'contractor'] },
  { to: '/workers', label: 'العمال', icon: 'workers', roles: ['admin', 'contractor', 'viewer'] },
  { to: '/contractors', label: 'المقاولون', icon: 'contractors', roles: ['admin', 'viewer'] },
  { to: '/reports', label: 'التقارير', icon: 'reports', roles: ['admin', 'viewer'] },
  { to: '/order-log', label: 'سجل الطلبات', icon: 'log', roles: ['admin', 'viewer'] },
  { to: '/specialties', label: 'التخصصات', icon: 'specialties', roles: ['admin'] },
  { to: '/holidays', label: 'الإجازات الرسمية', icon: 'attendance', roles: ['admin'] },
  { to: '/accounts', label: 'الحسابات', icon: 'accounts', roles: ['admin'] },
]

export function linksForRole(role) {
  return LINKS.filter(l => l.roles.includes(role))
}

const cls = ({ isActive }) => (isActive ? 'active' : '')

export function NavItem({ link, size = 16, short = false, onClick, i = 0 }) {
  // الاختصار بقى بالـ CSS (عشان الترجمة تشتغل على الاسم الكامل)
  const label = link.label
  return (
    <NavLink to={link.to} end={link.to === '/'} className={cls} onClick={onClick} style={{ '--i': Math.min(i, 16) }}>
      <Icon name={link.icon} size={size} />
      <span className={short ? 'nav-short' : undefined}>{label}</span>
    </NavLink>
  )
}

export default function Sidebar({ links }) {
  return (
    <nav className="sidebar">
      {links.map((l, i) => <NavItem key={l.to} link={l} i={i} />)}
    </nav>
  )
}
