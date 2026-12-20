// تصدير جدول لملف CSV بيفتح في Excel بالعربي (BOM)
export function downloadCsv(name, columns, rows) {
  const esc = v => {
    const t = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)
    return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t
  }
  const lines = [columns.map(c => esc(c.label)).join(',')]
  rows.forEach(r => lines.push(columns.map(c => esc(c.get ? c.get(r) : r[c.key])).join(',')))
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
