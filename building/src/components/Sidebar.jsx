import React from 'react'
import { NavLink } from 'react-router-dom'
import Icon from './icons'
import { ROLES } from '../lib/roles'

// ضيف شاشات القسم هنا: { to, label, icon, roles }
export const LINKS = [
  { to: '/', label: 'لوحة التحكم', icon: 'home', roles: ROLES },
  { to: '/maintenance', label: 'صيانة المباني', icon: 'orders', roles: ROLES },
  { to: '/snaglist', label: 'قائمة العيوب', icon: 'log', roles: ROLES },
  { to: '/leakages', label: 'تعويضات التسريبات', icon: 'capacity', roles: ROLES },
  { to: '/payments', label: 'متابعة الدفع', icon: 'accounts', roles: ROLES },
  { to: '/dlp-pqa', label: 'الضمان والجودة', icon: 'specialties', roles: ROLES },
  { to: '/service-requests', label: 'طلبات الخدمة', icon: 'bell', roles: ROLES },
  { to: '/reports', label: 'التقارير', icon: 'reports', roles: ROLES },
  { to: '/accounts', label: 'الحسابات', icon: 'accounts', roles: ['admin'] },
]

export function linksForRole(role) { return LINKS.filter(l => l.roles.includes(role)) }

const cls = ({ isActive }) => (isActive ? 'active' : '')

export function NavItem({ link, size = 16, short = false, onClick, i = 0 }) {
  return (
    <NavLink to={link.to} end={link.to === '/'} className={cls} onClick={onClick} style={{ '--i': Math.min(i, 16) }}>
      <Icon name={link.icon} size={size} />
      <span className={short ? 'nav-short' : undefined}>{link.label}</span>
    </NavLink>
  )
}

export default function Sidebar({ links }) {
  return <nav className="sidebar">{links.map((l, i) => <NavItem key={l.to} link={l} i={i} />)}</nav>
}
