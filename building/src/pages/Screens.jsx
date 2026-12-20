import React from 'react'
import ScreenShell from './ScreenShell'
import PpmDaily from './PpmDaily'
import CmRequests from './CmRequests'
import WorkOrders from './WorkOrders'
import ContractorsPage from './Contractors'
import MonitoringPage from './Monitoring'
import InventoryPage from './Inventory'
import AlarmsPage from './Alarms'

export const BuildingMaintenance = () => (
  <ScreenShell
    title="صيانة المباني"
    subtitle="الصيانة الدورية والتصحيحية"
    tabs={[
      { key: 'ppm', label: 'الصيانة الدورية', render: () => <PpmDaily /> },
      { key: 'cm', label: 'الصيانة التصحيحية', render: () => <CmRequests /> },
    ]}
  />
)

export const Snaglist = () => (
  <ScreenShell
    title="قائمة العيوب"
    subtitle="أوامر الشغل للمقاول"
    tabs={[{ key: 'wo', label: 'أوامر الشغل', render: () => <WorkOrders /> }]}
  />
)

export const LeakagesCompensations = () => (
  <ScreenShell
    title="تعويضات التسريبات"
    subtitle="طلبات إصلاح أماكن التسريبات"
    note="بنود الطلب بيملاها مستخدمين معينين — الأدوار والبنود هنتفق عليها بعدين."
  />
)

export const PaymentTracking = () => (
  <ScreenShell
    title="متابعة طلبات وأوامر الدفع"
    subtitle="طلبات وأوامر الدفع"
    note="متابعة طلبات وأوامر الدفع — البنود والحالات هنحددها بعدين."
  />
)

export const DlpPqa = () => (
  <ScreenShell
    title="الضمان والجودة"
    subtitle="طلبات خارجية من أقسام تانية"
    note="هيجيلها طلبات من أقسام تانية، وممكن نطبق فيها فكرة «الخدمات الجانبية» اللي في Zed West / Soft Service — هنحدد النقل بعدين."
  />
)

export const Reports = () => (
  <ScreenShell
    title="التقارير"
    subtitle="تقارير الشاشات والتقرير الشهري"
    tabs={[
      { key: 'all', label: 'تقارير الشاشات', note: 'تقرير لكل شاشة من الشاشات دي.' },
      { key: 'fm', label: 'تقرير FM الشهري', note: 'تقرير FM الشهري (موجود في Zed West / Soft Service) — هنتفق على مصدر بياناته هنا بعدين.' },
    ]}
  />
)

export const ServiceRequests = () => (
  <ScreenShell
    title="طلبات الخدمة"
    subtitle="متابعة طلبات الخدمة"
    note="هنتفق على شغل الشاشة دي بعدين."
  />
)

export const Contractors = () => <ContractorsPage />
export const Monitoring = () => <MonitoringPage />
export const InventoryScreen = () => <InventoryPage />
export const AlarmsScreen = () => <AlarmsPage />
