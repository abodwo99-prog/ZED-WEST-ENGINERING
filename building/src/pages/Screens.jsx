import React from 'react'
import ScreenShell from './ScreenShell'
import PpmDaily from './PpmDaily'
import CmRequests from './CmRequests'
import WorkOrders from './WorkOrders'
import ContractorsPage from './Contractors'
import MonitoringPage from './Monitoring'
import InventoryPage from './Inventory'
import AlarmsPage from './Alarms'
import CaseTracker from './CaseTracker'
import PaymentsPage from './Payments'
import MonthlyReport from './MonthlyReport'
import Building360 from './Building360'
import Forecast from './Forecast'
import ExportData from './ExportData'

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

export const Reports = () => (
  <ScreenShell
    title="التقارير"
    subtitle="تقارير الشاشات والتقرير الشهري"
    tabs={[
      { key: 'all', label: 'تقارير الشاشات', note: 'تقرير لكل شاشة من الشاشات دي.' },
      { key: 'fm', label: 'التقرير الشهري', render: () => <MonthlyReport /> },
      { key: 'b360', label: 'ملف المباني', render: () => <Building360 /> },
      { key: 'ex', label: 'تصدير البيانات', render: () => <ExportData /> },
      { key: 'fc', label: 'توقع المخاطر وخطة بكرة', render: () => <Forecast /> },
    ]}
  />
)

export const Contractors = () => <ContractorsPage />
export const Monitoring = () => <MonitoringPage />
export const InventoryScreen = () => <InventoryPage />
export const AlarmsScreen = () => <AlarmsPage />
export const LeakagesCompensations = () => <CaseTracker kinds={['leak']} title="تعويضات التسريبات" subtitle="طلبات إصلاح أماكن التسريبات ومتابعتها" />
export const PaymentTracking = () => <PaymentsPage />
export const DlpPqa = () => <CaseTracker kinds={['dlp', 'pqa']} title="الضمان والجودة" subtitle="طلبات DLP و PQA من الأقسام التانية" />
export const ServiceRequests = () => <CaseTracker kinds={['sr']} title="طلبات الخدمة" subtitle="طلبات الخدمة من العملاء والأقسام التانية" />
