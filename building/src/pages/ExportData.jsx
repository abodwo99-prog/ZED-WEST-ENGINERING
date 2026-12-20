import React, { useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { downloadCsv } from '../lib/csv'
import { STATUS_LABEL } from '../lib/cases'
import { useAuth } from '../context/AuthContext'
import { DISPATCH } from '../lib/roles'

const WO = { open: 'مفتوح', in_progress: 'شغال', closed: 'مقفول' }
const CM = { open: 'مفتوح', in_progress: 'شغال', closed: 'مقفول' }
const STAGE = { not_submitted: 'لم يُقدَّم', pr: 'طلب شراء (PR)', po_draft: 'أمر شراء مسودة', po_confirmed: 'أمر شراء مؤكد', invoiced: 'فاتورة', submitted: 'مُقدَّم للدفع', paid: 'مدفوع' }
const KIND = { leak: 'تسريب', sr: 'طلب خدمة', dlp: 'DLP', pqa: 'PQA' }

const EXPORTS = [
  { key: 'wo', label: 'أوامر الشغل للمقاولين', table: 'work_orders', file: 'work-orders', cols: [
    { label: 'رقم الأمر', key: 'wo_no' }, { label: 'المرحلة', key: 'phase' }, { label: 'المبنى', key: 'building' }, { label: 'المكان', key: 'location' },
    { label: 'الشغل المطلوب', key: 'scope' }, { label: 'الموعد المطلوب', key: 'required_by' }, { label: 'الانتهاء المتوقع', key: 'expected_end' },
    { label: 'الحالة', get: r => WO[r.status] || r.status }, { label: 'تاريخ الفتح', get: r => String(r.created_at).slice(0, 10) }, { label: 'تاريخ القفل', get: r => (r.closed_at ? String(r.closed_at).slice(0, 10) : '') } ] },
  { key: 'cm', label: 'شغلانات الصيانة التصحيحية CM', table: 'cm_requests', file: 'cm-jobs', cols: [
    { label: 'الأولوية', key: 'priority' }, { label: 'المرحلة', key: 'phase' }, { label: 'المبنى', key: 'building' }, { label: 'المكان', key: 'location' },
    { label: 'المشكلة', key: 'problem' }, { label: 'الصيانة المطلوبة', key: 'maintenance' }, { label: 'صاحب الطلب', key: 'requester' },
    { label: 'الحالة', get: r => CM[r.status] || r.status }, { label: 'تاريخ الفتح', get: r => String(r.created_at).slice(0, 16).replace('T', ' ') },
    { label: 'الموعد (SLA)', get: r => (r.due_at ? String(r.due_at).slice(0, 16).replace('T', ' ') : '') }, { label: 'تاريخ القفل', get: r => (r.closed_at ? String(r.closed_at).slice(0, 16).replace('T', ' ') : '') },
    { label: 'تكلفة الخامات قبل الضريبة', key: 'material_cost_before' }, { label: 'تكلفة الخامات بعد الضريبة', key: 'material_cost_after' } ] },
  { key: 'cases', label: 'الحالات (تسريبات / طلبات خدمة / DLP / PQA)', table: 'fm_cases', file: 'cases', cols: [
    { label: 'النوع', get: r => KIND[r.kind] || r.kind }, { label: 'الرقم', key: 'case_no' }, { label: 'الحالة', get: r => STATUS_LABEL[r.status] || r.status },
    { label: 'المرحلة', key: 'phase' }, { label: 'المبنى', key: 'building' }, { label: 'الدور', key: 'floor' }, { label: 'الوحدة', key: 'unit' },
    { label: 'التصنيف', key: 'category' }, { label: 'المصدر', key: 'source' }, { label: 'مركز التكلفة', key: 'cost_center' }, { label: 'الوصف', key: 'description' },
    { label: 'الإجراء الجاي', key: 'next_action' }, { label: 'مستني', key: 'awaiting' }, { label: 'تاريخ الإجراء الجاي', key: 'next_date' },
    { label: 'تاريخ الفتح', get: r => String(r.created_at).slice(0, 10) } ] },
  { key: 'pay', label: 'المدفوعات', table: 'pay_requests', file: 'payments', cols: [
    { label: 'الرقم', key: 'ref_no' }, { label: 'البيان', key: 'description' }, { label: 'الجهة', key: 'party' }, { label: 'مركز التكلفة', key: 'cost_center' },
    { label: 'قبل الضريبة', key: 'amount_before' }, { label: 'بعد الضريبة', key: 'amount_after' }, { label: 'المرحلة', get: r => STAGE[r.stage] || r.stage },
    { label: 'PR', key: 'pr_number' }, { label: 'PO', key: 'po_number' }, { label: 'الفاتورة', key: 'invoice_number' }, { label: 'ملاحظات', key: 'notes' } ] },
  { key: 'inv', label: 'المخزون', table: 'inv_items', file: 'inventory', cols: [
    { label: 'الصنف', key: 'name' }, { label: 'التصنيف', key: 'category' }, { label: 'المخزن', key: 'store' }, { label: 'الوحدة', key: 'uom' },
    { label: 'الرصيد', key: 'qty' }, { label: 'الحد الأدنى', key: 'min_qty' }, { label: 'تكلفة الوحدة', key: 'unit_cost' }, { label: 'المورد', key: 'supplier' } ] },
]

export default function ExportData() {
  const { role } = useAuth()
  const [busy, setBusy] = useState('')
  async function run(x) {
    setBusy(x.key)
    const { data, error } = await supabase.from(x.table).select('*').order('created_at', { ascending: false }).limit(5000)
    setBusy('')
    if (error) { alert('خطأ: ' + error.message); return }
    downloadCsv(`${x.file}-${new Date().toISOString().slice(0, 10)}.csv`, x.cols, data || [])
  }
  return (
    <div>
      <div className="muted" style={{ fontSize: 12, marginBottom: 10 }}>بيتحمّل ملف بيفتح في Excel بكل البيانات الحالية من النظام.</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 10 }}>
        {EXPORTS.filter(x => x.key !== 'pay' || DISPATCH.includes(role)).map(x => (
          <div key={x.key} className="card card-pad" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <b>{x.label}</b>
            <button className="btn btn-primary btn-sm" disabled={!!busy} onClick={() => run(x)}>{busy === x.key ? 'بيحمّل...' : 'تحميل'}</button>
          </div>
        ))}
      </div>
    </div>
  )
}
