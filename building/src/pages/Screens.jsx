import React from 'react'
import ScreenShell from './ScreenShell'

export const BuildingMaintenance = () => (
  <ScreenShell
    title="صيانة المباني"
    subtitle="الصيانة الدورية والتصحيحية"
    tabs={[
      { key: 'ppm', label: 'الصيانة الدورية', note: 'الصيانة الوقائية المجدولة (Preventive Maintenance) — الجداول والبنود هنحددها بعدين.' },
      { key: 'cm', label: 'الصيانة التصحيحية', note: 'الصيانة التصحيحية (Corrective Maintenance) — الطلبات ودورة الشغل هنحددها بعدين.' },
    ]}
  />
)

export const Snaglist = () => (
  <ScreenShell
    title="قائمة العيوب"
    subtitle="أوامر الشغل للمقاول"
    tabs={[{ key: 'wo', label: 'أوامر الشغل', note: 'أوامر الشغل للمقاول — الشكل والبنود هنتفق عليهم بعدين.' }]}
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
