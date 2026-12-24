import React, { useEffect, useRef, useState } from 'react'
import QuotationDoc, { calcQuote, fmt } from './QuotationDoc'
import { elementToPdfBlob } from '../lib/quotationPdf'
import { buildWhatsAppLink } from '../lib/whatsapp'
import { logAction } from '../lib/supabaseClient'
import { refOf, fileRef } from '../lib/orderRef'

// عرض سعر للعميل: معاينة + تعديل البنود + إرسال واتساب (PDF)
export default function QuotationModal({ order, specialtyName, actorId, estimatedCost, customerPhone, unitNumber, customerName, onClose }) {
  const docRef = useRef(null)
  const cost = Number(estimatedCost || 0)
  // حاسبة التكلفة (داخلية — مش بتظهر في عرض السعر): التكلفة الواصلة +10% Provider (إجباري) ثم + العمالة ثم +14% VAT ثم +15% OPM
  const saved = (() => { try { return JSON.parse(localStorage.getItem('calc-' + order.id) || '{}') } catch { return {} } })()
  const [calc, setCalc] = useState({ useLabor: true, labor: '', useVat: true, useOpm: true, ...saved })
  const setC = (k, v) => setCalc(c => { const n = { ...c, [k]: v }; try { localStorage.setItem('calc-' + order.id, JSON.stringify(n)) } catch { /* ignore */ } return n })
  const r2 = n => Math.round(n * 100) / 100
  const steps = (() => {
    const out = [{ label: 'التكلفة الواصلة (من Provider)', value: r2(cost) }]
    let v = cost
    v = v * 1.10; out.push({ label: '+ Provider Margin 10% (إجباري)', value: r2(v) })
    if (calc.useLabor) { v = v + Number(calc.labor || 0); out.push({ label: '+ تكلفة العمالة', value: r2(v) }) }
    if (calc.useVat) { v = v * 1.14; out.push({ label: '+ VAT 14%', value: r2(v) }) }
    if (calc.useOpm) { v = v * 1.15; out.push({ label: '+ OPM Margin 15%', value: r2(v) }) }
    return out
  })()
  const finalCost = steps[steps.length - 1].value
  const [q, setQ] = useState({
    unitNo: unitNumber || '',
    items: [{ item: [specialtyName, order.problem_description].filter(Boolean).join(' — ').slice(0, 160), unit: 'LS', qty: 1, price: cost, taxPct: 14 }],
    notes: `Order ${refOf(order)}\nDuration to finish the work - Working days from payment receipt date`,
  })
  const [phone, setPhone] = useState(customerPhone || '')
  const [busy, setBusy] = useState(false)
  const it = q.items[0]
  const setIt = (k, v) => setQ({ ...q, items: [{ ...it, [k]: v }] })

  // سعر العرض = الناتج النهائي للحاسبة (الهوامش مخفية). الضريبة 14% بتظهر في عمود TAX بس، والإجمالي بعد الضريبة = الناتج
  useEffect(() => {
    const pct = calc.useVat ? 14 : 0
    setQ(prev => ({ ...prev, items: [{ ...prev.items[0], taxPct: pct, price: r2(finalCost / (1 + pct / 100)) }] }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finalCost, calc.useVat])

  const c = calcQuote(q)
  const message = `مرحباً ${customerName || ''}،\nمرفق عرض السعر لطلب الخدمة رقم ${refOf(order)} (وحدة ${q.unitNo}).\nالإجمالي بعد الضريبة: ${fmt(c.after)} ج.م.\nبيانات التحويل البنكي موجودة في العرض. بعد التحويل ابعتلنا إثبات الدفع.`

  async function send() {
    setBusy(true)
    try {
      const blob = await elementToPdfBlob(docRef.current)
      const file = new File([blob], `Quotation-${fileRef(order)}.pdf`, { type: 'application/pdf' })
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
      a.href = URL.createObjectURL(blob); a.download = `Quotation-${fileRef(order)}.pdf`; a.click()
    } finally { setBusy(false) }
  }

  const fld = (label, el) => <div className="field"><label>{label}</label>{el}</div>
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal wide" style={{ maxWidth: 900 }} onClick={e => e.stopPropagation()}>
        <div className="modal-header"><h3>عرض سعر — طلب {refOf(order)}</h3><button type="button" className="modal-close" onClick={onClose}>×</button></div>
        <div className="modal-body">
          <div className="form-grid">
            {fld('Unit No.', <input value={q.unitNo} onChange={e => setQ({ ...q, unitNo: e.target.value })} />)}
            {fld('هاتف العميل (واتساب)', <input value={phone} onChange={e => setPhone(e.target.value)} />)}
          </div>
          {fld('Item (البند)', <input value={it.item} onChange={e => setIt('item', e.target.value)} />)}
          <div className="form-grid">
            {fld('Unit', <input value={it.unit} onChange={e => setIt('unit', e.target.value)} />)}
            {fld('QTY', <input type="number" min="0" step="any" value={it.qty} onChange={e => setIt('qty', e.target.value)} />)}
            {fld('Service Price (قبل الضريبة — من الحاسبة)', <input type="number" min="0" step="any" value={it.price} readOnly />)}
            {fld('TAX %', <input type="number" value={it.taxPct} readOnly />)}
          </div>
          <div className="card card-pad" style={{ marginBottom: 12, borderColor: 'var(--amber)' }}>
            <div className="section-title" style={{ marginTop: 0 }}>حاسبة التكلفة <span className="muted" style={{ fontSize: 12 }}>(داخلية — مش بتظهر للعميل)</span></div>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
              <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input type="checkbox" style={{ width: 'auto' }} checked={calc.useLabor} onChange={e => setC('useLabor', e.target.checked)} /> تكلفة العمالة
              </label>
              {calc.useLabor && <input type="number" min="0" step="any" placeholder="المبلغ (ج.م)" style={{ width: 150 }} value={calc.labor} onChange={e => setC('labor', e.target.value)} />}
              <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" style={{ width: 'auto' }} checked disabled /> Provider Margin 10% (إجباري)</label>
              <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" style={{ width: 'auto' }} checked={calc.useVat} onChange={e => setC('useVat', e.target.checked)} /> VAT 14%</label>
              <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" style={{ width: 'auto' }} checked={calc.useOpm} onChange={e => setC('useOpm', e.target.checked)} /> OPM Margin 15%</label>
            </div>
            <table style={{ width: '100%', fontSize: 13 }}><tbody>
              {steps.map((st, i) => <tr key={i} style={i === steps.length - 1 ? { fontWeight: 800 } : undefined}><td>{st.label}</td><td style={{ textAlign: 'left' }}>{st.value.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td></tr>)}
            </tbody></table>
            <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>الإجمالي ده هو «Total After Taxes» في عرض السعر. الهوامش والعمالة مش بتظهر للعميل.</div>
          </div>
          {fld('Notes (كل سطر نقطة)', <textarea rows={3} value={q.notes} onChange={e => setQ({ ...q, notes: e.target.value })} />)}
          <FitPreview><QuotationDoc q={q} innerRef={docRef} /></FitPreview>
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

// معاينة بتتصغّر لعرض الشاشة كله (من غير قص) — التصغير للعرض بس، الـ PDF بيتاخد من نسخة بحجمها الأصلي
function FitPreview({ children }) {
  const outer = useRef(null)
  const inner = useRef(null)
  const [scale, setScale] = useState(0.5)
  const [h, setH] = useState(0)
  useEffect(() => {
    const fit = () => {
      const w = outer.current?.clientWidth || 600
      const sc = Math.min(1, w / 1123)
      setScale(sc)
      setH((inner.current?.offsetHeight || 0) * sc)
    }
    fit()
    const ro = new ResizeObserver(fit)
    if (outer.current) ro.observe(outer.current)
    if (inner.current) ro.observe(inner.current)
    return () => ro.disconnect()
  }, [])
  return (
    <div ref={outer} style={{ border: '1px solid var(--line)', borderRadius: 8, background: '#fff', marginTop: 10, overflow: 'hidden', height: h || 'auto' }}>
      <div ref={inner} style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: 1123 }}>{children}</div>
    </div>
  )
}
