import React from 'react'
import opmLogo from '../assets/quote-opm.png'
import oraLogo from '../assets/quote-ora.png'

// بيانات التحويل البنكي — ثابتة في عرض السعر
export const BANK_DETAILS = [
  'Account Name: Ora For Property Management',
  'Bank Name: Emirates NBD',
  'Bank Branch: Nile City',
  'Account No: 0499895915702',
  'IBAN: EG980014001300000499895915702',
]
export const DELEGATION = [
  'I delegate OPM (Ora for property Management) to work inside my unit till completion of repairs',
  'I agreed to use my unit\'s utilities "Water, Electricity, …etc" if needed - to finish the repairs/installation works properly',
]

export const num = n => Number(n || 0)
export const fmt = n => num(n).toFixed(2)
export const fmtInt = n => { const v = num(n); return Number.isInteger(v) ? String(v) : v.toFixed(2) }

export function calcQuote(q) {
  const lines = (q.items || []).map(it => {
    const total = num(it.qty) * num(it.price)
    const tax = total * num(it.taxPct) / 100
    return { ...it, total, tax }
  })
  const total = lines.reduce((a, l) => a + l.total, 0)
  const tax = lines.reduce((a, l) => a + l.tax, 0)
  return { lines, total, tax, after: total + tax }
}

const B = '1.5px solid #555'
const cell = { border: '1px solid #aaa', padding: '8px 6px', textAlign: 'center', verticalAlign: 'middle', color: '#222', background: '#fff' }

// شكل عرض السعر — دايمًا فاتح وLTR (بيتحوّل لـ PDF)
export default function QuotationDoc({ q, innerRef }) {
  const c = calcQuote(q)
  const notes = (q.notes || '').split('\n').map(s => s.trim()).filter(Boolean)
  return (
    <div ref={innerRef} dir="ltr" style={{ width: 1123, background: '#fff', color: '#111', fontFamily: 'Arial, Helvetica, sans-serif', fontVariantNumeric: 'normal', fontFeatureSettings: 'normal', fontKerning: 'none', textRendering: 'auto', letterSpacing: 'normal', wordSpacing: 'normal', padding: '34px 46px 40px', boxSizing: 'border-box', fontSize: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 22 }}>
        <img src={opmLogo} alt="OPM" style={{ height: 40 }} />
        <div style={{ fontSize: 20, fontWeight: 600, color: '#555' }}>Quotation</div>
        <img src={oraLogo} alt="ORA" style={{ height: 44 }} />
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse', border: B, tableLayout: 'fixed' }}>
        <colgroup><col style={{ width: 50 }} /><col /><col style={{ width: 80 }} /><col style={{ width: 70 }} /><col style={{ width: 130 }} /><col style={{ width: 85 }} /><col style={{ width: 130 }} /><col style={{ width: 140 }} /></colgroup>
        <tbody>
          <tr><td colSpan={2} style={{ ...cell, fontWeight: 600, fontSize: 17, color: '#555', height: 52, textAlign: 'left', paddingLeft: 16 }}>Unit No. :</td><td colSpan={6} style={{ ...cell, textAlign: 'left', paddingLeft: 12, fontWeight: 600 }}>{q.unitNo}</td></tr>
          <tr style={{ fontWeight: 600, fontSize: 13, color: '#555' }}>
            <td style={cell}>#</td><td style={cell}>Item</td><td style={cell}>Unit</td><td style={cell}>QTY</td>
            <td style={cell}>Service Price</td><td style={cell}>TAX %</td><td style={cell}>TAX Amount</td><td style={cell}>Total Price</td>
          </tr>
          {c.lines.map((l, i) => (
            <tr key={i} style={{ fontSize: 13 }}>
              <td style={cell}>{i + 1}</td>
              <td style={{ ...cell, textAlign: 'left', padding: '10px 14px', lineHeight: 1.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word', unicodeBidi: 'plaintext' }}>{l.item}</td>
              <td style={cell}>{l.unit}</td><td style={cell}>{fmtInt(l.qty)}</td><td style={cell}>{fmt(l.price)}</td>
              <td style={cell}>{fmtInt(l.taxPct)}%</td><td style={cell}>{fmt(l.tax)}</td><td style={cell}>{fmt(l.total)}</td>
            </tr>
          ))}
          {[['Total Price', fmt(c.total)], ['Taxes', fmtInt(c.tax.toFixed(2))], ['Total After Taxes', fmtInt(c.after.toFixed(2))]].map(([k, v]) => (
            <tr key={k} style={{ fontWeight: 600, fontSize: 17, color: '#444' }}>
              <td colSpan={7} style={{ ...cell, height: 40 }}>{k}</td><td style={{ ...cell, fontSize: 15 }}>{v}</td>
            </tr>
          ))}
          <tr><td colSpan={2} style={{ ...cell, fontWeight: 600, fontSize: 17, color: '#555', height: 76 }}>Notes:</td>
            <td colSpan={6} style={{ ...cell, textAlign: 'left', fontWeight: 400, fontSize: 12.5 }}>
              <ul style={{ margin: 0, paddingLeft: 22 }}>{notes.map((n, i) => <li key={i} style={{ margin: '3px 0', unicodeBidi: 'plaintext' }}>{n}</li>)}</ul>
            </td></tr>
          <tr><td colSpan={2} style={{ ...cell, fontWeight: 600, fontSize: 17, color: '#555', height: 100 }}>Bank Transfer Details</td>
            <td colSpan={6} style={{ ...cell, textAlign: 'left', fontWeight: 400, fontSize: 12.5 }}>
              <ul style={{ margin: 0, paddingLeft: 22 }}>{BANK_DETAILS.map(n => <li key={n} style={{ margin: '3px 0' }}>{n}</li>)}</ul>
            </td></tr>
          {DELEGATION.map(t => (
            <tr key={t}><td colSpan={8} style={{ ...cell, textAlign: 'left', fontWeight: 400, fontSize: 12, padding: '14px 12px' }}>
              <ul style={{ margin: 0, paddingLeft: 22 }}><li>{t}</li></ul>
            </td></tr>
          ))}
        </tbody>
      </table>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 26, fontWeight: 600, fontSize: 14, color: '#555', paddingRight: 190 }}>
        <span>Client Signature:</span><span>FM Representative:</span>
      </div>
    </div>
  )
}
