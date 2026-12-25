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
import ScreenReports from './ScreenReports'
import MonthlyReport from './MonthlyReport'
import Building360 from './Building360'
import Forecast from './Forecast'
import ExportData from './ExportData'
import { Aging, Engineer360, TomorrowAssignment, ClosureQuality, RepeatWatch, DecisionQueue, Unit360, Readiness } from './CommandCenter'
import Quotations from './Quotations'
import Tracker from './Tracker'
import { MasterForm, MasterPrint } from './MasterEntry'
import { ExceptionInbox, MaterialLedger, PipelineView, BreachReasons, ReviewQueue, AuditHistory, ActivityInvoices } from './Batch3'

export const BuildingMaintenance = ({ embedded = false }) => (
  <ScreenShell
    embedded={embedded}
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
      { key: 'all', label: 'تقارير الشاشات', render: () => <ScreenReports /> },
      { key: 'fm', label: 'التقرير الشهري', render: () => <MonthlyReport /> },
      { key: 'ex', label: 'تصدير البيانات', render: () => <ExportData /> },
    ]}
  />
)

export const Contractors = () => <ContractorsPage />
export const Monitoring = () => <MonitoringPage />

// شاشة المباني: بتلم الإدخال الموحد وصيانة المباني والمرور اليومي جوا بعض
export const BuildingsHub = ({ start }) => (
  <ScreenShell
    title="المباني"
    subtitle="الإدخال الموحد وصيانة المباني والمرور اليومي"
    initial={start}
    tabs={[
      { key: 'master', label: 'إدخال موحد', render: () => <MasterScreen embedded /> },
      { key: 'maint', label: 'صيانة المباني', render: () => <BuildingMaintenance embedded /> },
      { key: 'walk', label: 'المرور اليومي', render: () => <MonitoringPage embedded /> },
    ]}
  />
)
export const InventoryScreen = () => <InventoryPage />
export const AlarmsScreen = () => <AlarmsPage />
export const LeakagesCompensations = () => <CaseTracker kinds={['leak']} title="تعويضات التسريبات" subtitle="طلبات إصلاح أماكن التسريبات ومتابعتها" />
export const PaymentTracking = () => (
  <ScreenShell
    title="متابعة الدفع"
    subtitle="طلبات الدفع وعروض الأسعار والتراكر"
    tabs={[
      { key: 'pay', label: 'طلبات الدفع', render: () => <PaymentsPage /> },
      { key: 'quotes', label: 'عروض الأسعار', render: () => <Quotations /> },
      { key: 'tracker', label: 'التراكر', render: () => <Tracker /> },
    ]}
  />
)

export const MasterScreen = ({ embedded = false }) => (
  <ScreenShell
    embedded={embedded}
    title="إدخال موحد"
    subtitle="سجّل مرة واحدة والنظام يوديها مكانها"
    tabs={[
      { key: 'entry', label: 'إدخال موحد ولصق ذكي', render: () => <MasterForm /> },
      { key: 'print', label: 'طباعة موحدة', render: () => <MasterPrint /> },
    ]}
  />
)
export const DlpPqa = () => <CaseTracker kinds={['dlp', 'pqa']} title="الضمان والجودة" subtitle="طلبات DLP و PQA من الأقسام التانية" />
export const ServiceRequests = () => <CaseTracker kinds={['sr']} title="طلبات الخدمة" subtitle="طلبات الخدمة من العملاء والأقسام التانية" />

const Stack = ({ children }) => <div style={{ display: 'grid', gap: 16 }}>{children}</div>

export const CommandCenter = () => (
  <ScreenShell
    title="مركز التشغيل"
    subtitle="أعمار الشغل وأداء الفريق وخطة بكرة"
    tabs={[
      { key: 'aging', label: 'أعمار الشغل والتأخير', render: () => <Stack><Aging /><PipelineView /><BreachReasons /></Stack> },
      { key: 'team', label: 'المهندسين والفنيين', render: () => <Engineer360 /> },
      { key: 'plan', label: 'خطة بكرة وتوقع المخاطر', render: () => <Stack><Forecast /><TomorrowAssignment /></Stack> },
      { key: 'quality', label: 'جودة القفل', render: () => <ClosureQuality /> },
      { key: 'repeat', label: 'الأماكن المتكررة', render: () => <RepeatWatch /> },
      { key: 'dec', label: 'قرارات ومراجعة الحالات', render: () => <Stack><DecisionQueue /><ReviewQueue /></Stack> },
      { key: 'unit', label: 'ملف وحدة', render: () => <Unit360 /> },
      { key: 'b360', label: 'ملف المباني', render: () => <Building360 /> },
      { key: 'exc', label: 'جودة البيانات', render: () => <Stack><ExceptionInbox /><Readiness /></Stack> },
      { key: 'mat', label: 'دفتر الخامات', render: () => <MaterialLedger /> },
      { key: 'act', label: 'النشاط وتقادم الفواتير', render: () => <ActivityInvoices /> },
      { key: 'audit', label: 'سجل التعديلات', render: () => <AuditHistory /> },
    ]}
  />
)
