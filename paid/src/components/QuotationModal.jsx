import React, { useRef, useState } from 'react'
import QuotationDoc, { calcQuote, fmt } from './QuotationDoc'
import { elementToPdfBlob } from '../lib/quotationPdf'
import { buildWhatsAppLink } from '../lib/whatsapp'
import { logAction } from '../lib/supabaseClient'

// عرض سعر للعميل: معاينة + تعديل البنود + إرسال واتساب (PDF)
export default function QuotationModal({ order, specialtyName, actorId, estimatedCost, customerPhone, unitNumber, customerName, onClose }) {
  const docRef = useRef(null)
  const cost = Number(estimatedCost || 0)
  const [taxIncluded, setTaxIncluded] = useState(false)
  const [q, setQ] = useState({
    unitNo: unitNumber || '',
    items: [{ item: [specialtyName, order.problem_description].filter(Boolean).join(' — ').slice(0, 160), unit: 'LS', qty: 1, price: cost, taxPct: 14 }],
    notes: `Order #${order.order_number}\nDuration to finish the work - Working days from payment receipt date`,
  })
  const [phone, setPhone] = useState(customerPhone || '')
  const [busy, setBusy] = useState(false)
  const it = q.items[0]
  const setIt = (k, v) => setQ({ ...q, items: [{ ...it, [k]: v }] })

  // لو التكلفة المدخلة شاملة الضريبة بنرجع للسعر قبل الضريبة
  function toggleTax(v) {
    setTaxIncluded(v)
    const base = v ? cost / (1 + Number(it.taxPct || 0) / 100) : cost
    setIt('price', Math.round(base * 100) / 100)
  }

  const c = calcQuote(q)
  const message = `مرحباً ${customerName || ''}،\nمرفق عرض السعر لطلب الخدمة رقم #${order.order_number} (وحدة ${q.unitNo}).\nالإجمالي بعد الضريبة: ${fmt(c.after)} ج.م.\nبيانات التحويل البنكي موجودة في العرض. بعد التحويل ابعتلنا إثبات الدفع.`

  async function send() {
    setBusy(true)
    try {
      const blob = await elementToPdfBlob(docRef.current)
      const file = new File([blob], `Quotation-${order.order_number}.pdf`, { type: 'application/pdf' })
      logAction(actorId, 'quotation_sent', { total_after_tax: Number(c.after.toFixed(2)) }, order.id)
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], text: message }); onClose(); return } catch (e) { if (e?.name === 'AbortError') return }
      }
      // كمبيوتر: بنحمّل الـPDF ونفتح واتساب برسالة جاهزة — المستخدم يرفق الملف
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob); a.download = file.name; a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 10000)
      const link = buildWhatsAppLink(phone, message)
      if (link) window.open(link, '_blank')
      else alert('اتحمّل ملف عرض السعر. أدخل رقم العميل لفتح واتساب.')
    } catch (e) {
      alert('تعذّر إنشاء الملف: ' + e.message)
    } finally { setBusy(false) }
  }

  async function download() {
    setBusy(true)
    try {
      const blob = await elementToPdfBlob(docRef.current)
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob); a.download = `Quotation-${order.order_number}.pdf`; a.click()
    } finally { setBusy(false) }
  }

  const fld = (label, el) => <div className="field"><label>{label}</label>{el}</div>
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal wide" style={{ maxWidth: 900 }} onClick={e => e.stopPropagation()}>
        <div className="modal-header"><h3>عرض سعر — طلب #{order.order_number}</h3><button type="button" className="modal-close" onClick={onClose}>×</button></div>
        <div className="modal-body">
          <div className="form-grid">
            {fld('Unit No.', <input value={q.unitNo} onChange={e => setQ({ ...q, unitNo: e.target.value })} />)}
            {fld('هاتف العميل (واتساب)', <input value={phone} onChange={e => setPhone(e.target.value)} />)}
          </div>
          {fld('Item (البند)', <input value={it.item} onChange={e => setIt('item', e.target.value)} />)}
          <div className="form-grid">
            {fld('Unit', <input value={it.unit} onChange={e => setIt('unit', e.target.value)} />)}
            {fld('QTY', <input type="number" min="0" step="any" value={it.qty} onChange={e => setIt('qty', e.target.value)} />)}
            {fld('Service Price (قبل الضريبة)', <input type="number" min="0" step="any" value={it.price} onChange={e => setIt('price', e.target.value)} />)}
            {fld('TAX %', <input type="number" min="0" step="any" value={it.taxPct} onChange={e => setIt('taxPct', e.target.value)} />)}
          </div>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
            <input type="checkbox" checked={taxIncluded} onChange={e => toggleTax(e.target.checked)} style={{ width: 'auto' }} />
            التكلفة المدخلة في الطلب ({cost.toLocaleString('ar-EG')}) شاملة الضريبة
          </label>
          {fld('Notes (كل سطر نقطة)', <textarea rows={3} value={q.notes} onChange={e => setQ({ ...q, notes: e.target.value })} />)}
          <div style={{ overflow: 'auto', border: '1px solid var(--line)', borderRadius: 8, background: '#fff', marginTop: 10 }}>
            <div style={{ transform: 'scale(.82)', transformOrigin: 'top left', width: 794, height: 'auto' }}>
              <QuotationDoc q={q} innerRef={docRef} />
            </div>
          </div>
          <div className="muted" style={{ marginTop: 8, fontSize: 13 }}>على الموبايل: بيفتح قائمة المشاركة وتختار واتساب والملف بيتبعت مرفق. على الكمبيوتر: بينزّل الـPDF ويفتح واتساب برسالة جاهزة وانت ترفق الملف.</div>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>إغلاق</button>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={download}>تحميل PDF</button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={send}>{busy ? 'جارِ التجهيز...' : 'إرسال للعميل واتساب'}</button>
        </div>
      </div>
    </div>
  )
}
