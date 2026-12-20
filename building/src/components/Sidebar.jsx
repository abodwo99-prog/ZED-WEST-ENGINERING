import React from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import Icon from './icons'
import { ROLES, STAFF, DISPATCH } from '../lib/roles'

// ضيف شاشات القسم هنا: { to, label, icon, roles }
export const LINKS = [
  { to: '/start', label: 'ابدأ من هنا', icon: 'bell', roles: STAFF },
  { to: '/', label: 'لوحة التحكم', icon: 'home', roles: STAFF },
  { to: '/command', label: 'مركز التشغيل', icon: 'reports', roles: STAFF },
  { to: '/alarms', label: 'التنبيهات', icon: 'clock', roles: STAFF },
  { to: '/buildings', label: 'المباني', icon: 'orders', roles: STAFF, also: ['/master', '/maintenance', '/monitoring'] },
  { to: '/inventory', label: 'حركة المستهلكات', icon: 'workers', roles: STAFF },
  { to: '/snaglist', label: 'قائمة العيوب', icon: 'log', roles: ROLES },
  { to: '/contractors', label: 'المقاولين', icon: 'specialties', roles: STAFF },
  { to: '/leakages', label: 'تعويضات التسريبات', icon: 'capacity', roles: STAFF },
  { to: '/payments', label: 'متابعة الدفع', icon: 'accounts', roles: DISPATCH },
  { to: '/dlp-pqa', label: 'الضمان والجودة', icon: 'specialties', roles: STAFF },
  { to: '/service-requests', label: 'طلبات الخدمة', icon: 'bell', roles: STAFF },
  { to: '/csat', label: 'رضا العملاء', icon: 'attendance', roles: STAFF },
  { to: '/reports', label: 'التقارير', icon: 'reports', roles: STAFF },
  { to: '/accounts', label: 'الحسابات', icon: 'accounts', roles: ['admin'] },
]

export function linksForRole(role) { return LINKS.filter(l => l.roles.includes(role)) }

export function linkActive(link, pathname) {
  const hit = p => (p === '/' ? pathname === '/' : pathname === p || pathname.startsWith(p + '/'))
  return hit(link.to) || (link.also || []).some(hit)
}

export function NavItem({ link, size = 16, short = false, onClick, i = 0 }) {
  const { pathname } = useLocation()
  return (
    <NavLink to={link.to} end={link.to === '/'} className={linkActive(link, pathname) ? 'active' : ''} onClick={onClick} style={{ '--i': Math.min(i, 16) }}>
      <Icon name={link.icon} size={size} />
      <span className={short ? 'nav-short' : undefined}>{link.label}</span>
    </NavLink>
  )
}

export default function Sidebar({ links }) {
  return <nav className="sidebar">{links.map((l, i) => <NavItem key={l.to} link={l} i={i} />)}</nav>
}
