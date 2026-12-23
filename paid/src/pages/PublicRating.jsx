import React, { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { refOf } from '../lib/orderRef'

export default function PublicRating() {
  const { token } = useParams()
  const [orderInfo, setOrderInfo] = useState(null)
  const [loading, setLoading] = useState(true)
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    supabase.rpc('get_order_for_rating', { p_token: token }).then(({ data, error }) => {
      if (error || !data || data.length === 0) setError('رابط التقييم غير صالح أو الطلب لم يُنجز بعد.')
      else setOrderInfo(data[0])
      setLoading(false)
    })
  }, [token])

  async function submit() {
    if (!rating) return
    const { data, error } = await supabase.rpc('submit_order_rating', { p_token: token, p_rating: rating, p_comment: comment || null })
    if (error || !data) setError('حدث خطأ أثناء إرسال التقييم، حاول مرة أخرى.')
    else setSubmitted(true)
  }

  return (
    <div style={{ minHeight: '100vh', background: '#12161d', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, fontFamily: "'IBM Plex Sans Arabic', sans-serif" }} dir="rtl">
      <div style={{ width: '100%', maxWidth: 380, background: '#fff', borderRadius: 14, padding: '30px 26px', boxShadow: '0 20px 60px rgba(0,0,0,.35)' }}>
        {loading && <div style={{ textAlign: 'center', color: '#6b7280' }}>جارِ التحميل...</div>}

        {!loading && error && (
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 32, marginBottom: 10 }}>⚠️</div>
            <div style={{ color: '#d0453a', fontSize: 14 }}>{error}</div>
          </div>
        )}

        {!loading && orderInfo && orderInfo.already_rated && !submitted && (
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 32, marginBottom: 10 }}>✅</div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>تم تقييم هذا الطلب من قبل</div>
            <div style={{ color: '#6b7280', fontSize: 13, marginTop: 6 }}>شكراً لتعاونكم معنا.</div>
          </div>
        )}

        {!loading && orderInfo && !orderInfo.already_rated && !submitted && (
          <>
            <div style={{ fontFamily: "'Cairo', sans-serif", fontWeight: 800, fontSize: 17 }}>تقييم الخدمة</div>
            <div style={{ color: '#6b7280', fontSize: 13, marginTop: 4, marginBottom: 20 }}>
              طلب رقم {refOf(orderInfo)} — وحدة {orderInfo.unit_number}
            </div>

            <div style={{ textAlign: 'center', marginBottom: 18 }}>
              {[1, 2, 3, 4, 5].map(n => (
                <button
                  key={n}
                  onClick={() => setRating(n)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 32, color: n <= rating ? '#e8871e' : '#e0e3e9', padding: 2 }}
                  aria-label={`${n} نجوم`}
                >★</button>
              ))}
            </div>

            <textarea
              placeholder="ملاحظات إضافية (اختياري)"
              rows={3}
              value={comment}
              onChange={e => setComment(e.target.value)}
              style={{ width: '100%', border: '1px solid #e0e3e9', borderRadius: 8, padding: 10, marginBottom: 16, fontFamily: 'inherit', fontSize: 13.5, boxSizing: 'border-box' }}
            />

            <button
              onClick={submit}
              disabled={!rating}
              style={{ width: '100%', padding: '11px', borderRadius: 8, border: 'none', background: rating ? '#1b4b5a' : '#c8ccd2', color: '#fff', fontWeight: 700, fontSize: 14, cursor: rating ? 'pointer' : 'not-allowed' }}
            >
              إرسال التقييم
            </button>
          </>
        )}

        {submitted && (
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 32, marginBottom: 10 }}>🙏</div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>شكراً لتقييمكم</div>
            <div style={{ color: '#6b7280', fontSize: 13, marginTop: 6 }}>رأيكم يساعدنا على تحسين الخدمة.</div>
          </div>
        )}
      </div>
    </div>
  )
}
