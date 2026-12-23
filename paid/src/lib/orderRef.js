// الرقم المعروض للطلب: SR NO لو موجود، وإلا الرقم القديم (#1001)
export const refOf = o => (o?.order_ref || (o?.order_number != null ? '#' + o.order_number : ''))
// نسخة تصلح لاسم ملف
export const fileRef = o => String(refOf(o)).replace(/[^\w\u0600-\u06FF-]+/g, '')
