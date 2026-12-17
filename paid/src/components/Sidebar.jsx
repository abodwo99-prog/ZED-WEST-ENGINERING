import React from 'react'
import { NavLink } from 'react-router-dom'
import Icon from './icons'
import { ROLES } from '../lib/roles'

export const LINKS = [
  { to: '/', label: 'لوحة التحكم', icon: 'home', roles: ROLES },
  { to: '/orders', label: 'طلبات الخدمة المدفوعة', icon: 'orders', roles: ROLES },
  { to: '/leakage', label: 'Leakage Compensations', icon: 'capacity', roles: ['admin', 'viewer', 'fm_dispatcher', 'fm_admin', 'provider_dispatcher', 'provider_admin', 'opm_site_eng', 'zone_owner'] },
  { to: '/zone', label: 'شاشة Zone Owner', icon: 'workers', roles: ['admin', 'zone_owner'] },
  { to: '/units', label: 'سجل الوحدات', icon: 'home', roles: ['admin', 'viewer', 'fm_dispatcher', 'fm_admin', 'opm_site_eng'] },
  { to: '/unpaid-report', label: 'تقرير غير المدفوع', icon: 'reports', roles: ['admin', 'viewer', 'fm_dispatcher', 'fm_admin'] },
  { to: '/sr', label: 'SR', icon: 'log', roles: ['admin', 'viewer', 'fm_dispatcher', 'fm_admin', 'opm_site_eng'] },
  { to: '/capacity', label: 'الطاقة الاستيعابية', icon: 'capacity', roles: ['admin', 'viewer', 'fm_dispatcher', 'provider_dispatcher', 'provider_admin'] },
  { to: '/attendance', label: 'الحضور اليومي', icon: 'attendance', roles: ['admin', 'provider_admin'] },
  { to: '/workers', label: 'العمال', icon: 'workers', roles: ['admin', 'viewer', 'provider_dispatcher', 'provider_admin'] },
  { to: '/contractors', label: 'المقاولون', icon: 'contractors', roles: ['admin', 'viewer'] },
  { to: '/reports', label: 'التقارير', icon: 'reports', roles: ['admin', 'viewer', 'opm_site_eng'] },
  { to: '/order-log', label: 'سجل الطلبات', icon: 'log', roles: ['admin', 'viewer', 'fm_dispatcher', 'fm_admin', 'opm_site_eng'] },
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
