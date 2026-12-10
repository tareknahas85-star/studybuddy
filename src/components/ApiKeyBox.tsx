import { useState } from 'react'
import { checkKey } from '../lib/ai.ts'
import { openExternal } from '../lib/external.ts'
import { getUsage } from '../lib/usage.ts'
import { AR, Icon } from './ui.tsx'

const AI_STUDIO_URL = 'https://aistudio.google.com/app/apikey'

interface Props {
  apiKey: string
  onSave: (key: string) => void
  /** بوضع التحضير الأول منخلي حقل الإدخال مفتوح علطول بدون بطاقة الاستخدام اليومي. */
  setupMode?: boolean
}

/** مربع مفتاح جيميني الشخصي (مجاني أو مدفوع) مع شرح خطوة بخطوة ورابط مباشر لتوليد المفتاح. */
export default function ApiKeyBox({ apiKey, onSave, setupMode = false }: Props) {
  const [key, setKey] = useState('')
  const [edit, setEdit] = useState(setupMode || apiKey === '')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [ok, setOk] = useState(false)
  const usage = getUsage()
  const masked = apiKey.length > 4 ? `${'•'.repeat(14)}${apiKey.slice(-4)}` : ''

  const paste = async () => {
    try {
      const txt = await navigator.clipboard?.readText()
      if (txt && txt.trim() !== '') {
        setKey(txt.trim())
        setMsg('')
      } else {
        setOk(false)
        setMsg('الحافظة فاضية. انسخ المفتاح من Google AI Studio أولاً.')
      }
    } catch {
      setOk(false)
      setMsg('اضغط مطوّلاً جوّا الخانة واختار لصق.')
    }
  }

  const test = async () => {
    setBusy(true)
    setMsg('')
    const res = await checkKey(key)
    setBusy(false)
    if (!res.ok) {
      setOk(false)
      setMsg(res.error)
      return
    }
    onSave(key.trim())
    setOk(true)
    if (!setupMode) setEdit(false)
    setKey('')
    setMsg(`المفتاح شغّال (${res.data}) وانحفظ على هالجهاز.`)
  }

  if (!setupMode && !edit && apiKey !== '') {
    return (
      <>
        <div className="report" aria-label="المفتاح محفوظ" style={{ textAlign: 'center', direction: 'ltr', letterSpacing: 2, fontWeight: 800 }}>
          {masked}
        </div>
        <p className="muted bold" style={{ margin: 0 }}>
          طلبات اليوم: {AR(usage.count)} (دروس ومحادثة: {AR(usage.aiCount)}، صوت: {AR(usage.ttsCount)})
        </p>
        <button type="button" className="btn small" onClick={() => openExternal(AI_STUDIO_URL)}>
          <Icon name="key" size={18} /> فتح Google AI Studio / الحدود
        </button>
        <div className="row">
          <button type="button" className="btn small grow" onClick={() => setEdit(true)}>
            غيّر المفتاح
          </button>
          <button
            type="button"
            className="btn small ghost"
            onClick={() => {
              onSave('')
              setKey('')
              setEdit(true)
              setMsg('انمسح المفتاح.')
              setOk(true)
            }}
          >
            امسح المفتاح
          </button>
        </div>
        {msg && (
          <p className={ok ? 'ok' : 'error'} role="status">
            {msg}
          </p>
        )}
      </>
    )
  }

  return (
    <>
      <p className="muted bold" style={{ margin: 0, lineHeight: 1.7 }}>
        كل مستخدم بيحط مفتاح حسابو الشخصي بجوجل (مجاني أو مدفوع) — حصتك وإستهلاكك إلك لحالك، والمفتاح بينحفظ على هالجهاز بس.
      </p>

      <div className="row">
        <input
          className="input ltr grow"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder="AIza..."
          autoComplete="off"
          aria-label="مفتاح جيميني"
        />
        <button type="button" className="btn small" onClick={() => void paste()} aria-label="لصق المفتاح">
          <Icon name="copy" size={18} /> لصق
        </button>
      </div>

      {msg && (
        <p className={ok ? 'ok' : 'error'} role="status">
          {msg}
        </p>
      )}

      <div className="row">
        <button type="button" className="btn mint grow" disabled={busy || key.trim().length < 20} onClick={() => void test()}>
          {busy ? 'عم نفحص…' : 'افحص واحفظ'}
        </button>
        {!setupMode && apiKey !== '' && (
          <button type="button" className="btn" onClick={() => setEdit(false)}>
            إلغاء
          </button>
        )}
      </div>

      <div className="key-guide" role="region" aria-label="طريقة توليد المفتاح">
        <div className="row">
          <Icon name="bulb" size={20} />
          <b>ما عندك مفتاح؟ هيك بتولّدو بدقيقة:</b>
        </div>
        <ol className="guide-steps">
          <li>اضغط الزر تحت لتفتح صفحة Google AI Studio وسجّل بحسابك بجوجل.</li>
          <li>اضغط على زر «Create API key» (إنشاء مفتاح جديد).</li>
          <li>انسخ الكود اللي بيبلّش بـ AIza، وارجع الصقو بالخانة فوق واضغط «افحص واحفظ».</li>
        </ol>
        <button type="button" className="btn yellow" onClick={() => openExternal(AI_STUDIO_URL)}>
          <Icon name="key" size={20} /> افتح صفحة توليد المفتاح (Google AI Studio)
        </button>
        <div className="warn-box" role="note">
          <b>حساب مجاني أو مدفوع:</b>
          <span>
            كل شخص بيستفيد حسب نوع حسابو بجوجل — الحساب المجاني شغّال بحدود يومية مجانية، والحساب المدفوع بيعطيك حدود أعلى بكتير وخصوصية كاملة بدون استخدام الصور لتدريب الموديلات.
          </span>
        </div>
      </div>
    </>
  )
}
