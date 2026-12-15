import React from 'react'
import ScreenShell from './ScreenShell'

export const BuildingMaintenance = () => (
  <ScreenShell
    title="Building Maintenance"
    subtitle="صيانة المباني"
    tabs={[
      { key: 'ppm', label: "PPM's", note: 'الصيانة الوقائية المجدولة (Preventive Maintenance) — الجداول والبنود هنحددها بعدين.' },
      { key: 'cm', label: "CM's", note: 'الصيانة التصحيحية (Corrective Maintenance) — الطلبات ودورة الشغل هنحددها بعدين.' },
    ]}
  />
)

export const Snaglist = () => (
  <ScreenShell
    title="Snaglist"
    subtitle="أوامر الشغل للمقاول"
    tabs={[{ key: 'wo', label: 'Work Orders', note: 'أوامر الشغل للمقاول — الشكل والبنود هنتفق عليهم بعدين.' }]}
  />
)

export const LeakagesCompensations = () => (
  <ScreenShell
    title="Leakages Compensations"
    subtitle="طلبات إصلاح أماكن التسريبات"
    note="بنود الطلب بيملاها مستخدمين معينين — الأدوار والبنود هنتفق عليها بعدين."
  />
)

export const PaymentTracking = () => (
  <ScreenShell
    title="متابعة طلبات وأوامر الدفع"
    subtitle="Payment Requests & Orders Tracking"
    note="متابعة طلبات وأوامر الدفع — البنود والحالات هنحددها بعدين."
  />
)

export const DlpPqa = () => (
  <ScreenShell
    title="DLP & PQA"
    subtitle="طلبات خارجية من أقسام تانية"
    note="هيجيلها طلبات من أقسام تانية، وممكن نطبق فيها فكرة «الخدمات الجانبية» اللي في Zed West / Soft Service — هنحدد النقل بعدين."
  />
)

export const Reports = () => (
  <ScreenShell
    title="التقارير"
    subtitle="Reports"
    tabs={[
      { key: 'all', label: 'تقارير الشاشات', note: 'تقرير لكل شاشة من الشاشات دي.' },
      { key: 'fm', label: 'FM Monthly Report', note: 'تقرير FM الشهري (موجود في Zed West / Soft Service) — هنتفق على مصدر بياناته هنا بعدين.' },
    ]}
  />
)

export const ServiceRequests = () => (
  <ScreenShell
    title="Service Requests (SR's)"
    subtitle="طلبات الخدمة"
    note="هنتفق على شغل الشاشة دي بعدين."
  />
)
