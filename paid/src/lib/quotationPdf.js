// تحويل عرض السعر لـ PDF أفقي (A4 Landscape).
// بناخد نسخة من العنصر ونحطها برّه الشاشة من غير أي transform/scale — الـ transform كان بيلزّق الحروف في الصورة
export async function elementToPdfBlob(el) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')])
  const holder = document.createElement('div')
  holder.style.cssText = 'position:fixed;left:-20000px;top:0;transform:none;zoom:1;background:#fff;'
  const clone = el.cloneNode(true)
  holder.appendChild(clone)
  document.body.appendChild(holder)
  let canvas
  try {
    if (document.fonts?.ready) await document.fonts.ready
    canvas = await html2canvas(clone, { scale: 2, backgroundColor: '#ffffff', useCORS: true, width: clone.offsetWidth, height: clone.offsetHeight, windowWidth: clone.offsetWidth + 40 })
  } finally { holder.remove() }
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' })
  const pageW = 297, pageH = 210
  let w = pageW, h = (canvas.height * w) / canvas.width
  if (h > pageH) { h = pageH; w = (canvas.width * h) / canvas.height }
  pdf.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', (pageW - w) / 2, 0, w, h)
  return pdf.output('blob')
}
