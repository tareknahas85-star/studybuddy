// اختبارات المحرّك الذكي، البحث العربي، الكتاب التجريبي، وعدّاد الطلبات.
import assert from 'node:assert/strict'
import { test } from 'node:test'

const mem = new Map<string, string>()
const fake = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
}
Object.defineProperty(globalThis, 'localStorage', { value: fake, configurable: true })

const search = await import('../src/lib/search.ts')
const ai = await import('../src/lib/ai.ts')
const starter = await import('../src/lib/starter.ts')
const usage = await import('../src/lib/usage.ts')
const tts = await import('../src/lib/tts.ts')
const exam = await import('../src/lib/exam.ts')
const flash = await import('../src/lib/flash.ts')
const rewards = await import('../src/lib/rewards.ts')
const store = await import('../src/lib/store.ts')

test('التطبيع والبحث العربي بيطابق الهمزات والتاء المربوطة وأل التعريف', () => {
  assert.equal(search.normalizeArabic('الأَرضُ الجميلةُ'), 'الارض الجميله')
  assert.ok(search.matchesQuery('دورة الماء في الطبيعة', 'طبيعه مائيه') === false)
  assert.ok(search.matchesQuery('دورة الماء في الطبيعة', 'الدورة الطبيعه'))
  assert.ok(search.matchesQuery('لغز الكسور بالبيتزا', 'كسور بيتزا'))
})

test('ترتيب صفحات الكتاب لـ «اسأل الكتاب» بيلاقي الدرس #١٨ وما بيضيعو بقطع أول ١٢', () => {
  const pages = Array.from({ length: 20 }, (_, i) => ({
    title: i === 17 ? 'أهمية الجهاز الهضمي' : `درس عام رقم ${i + 1}`,
    facts: i === 17 ? 'المعدة والأمعاء الدقيقة بتهضم الأكل وبتوصل الغذاء للدم.' : 'معلومات عامة عن موضوع آخر تماماً.',
  }))
  const top = search.rankBookPages('كيف المعدة بتهضم الأكل بالجهاز الهضمي؟', pages, 12)
  assert.equal(top.length, 12)
  assert.equal(top[0].title, 'أهمية الجهاز الهضمي')
})

test('تنظيف JSON وتنقية مسودة الدرس من مخرجات الذكاء المشوّهة', () => {
  const messy = 'أكيد تفضل:\n```json\n{"title":"الكسور","steps":["خطوة ١","خطوة ٢"],"quiz":[{"q":"سؤال؟","options":["أ","ب"],"answer":99,"why":"سبب"}],"spot":{"lines":["١","٢","٣"],"bad":5,"why":"خطأ"}}\n``` وهاد كل شي.'
  const obj = ai.cleanJsonObject(messy)
  assert.ok(obj !== null)
  const draft = ai.parseLessonDraft(obj, 'افتراضي', 'رياضيات')
  assert.ok(draft !== null)
  assert.equal(draft.title, 'الكسور')
  assert.equal(draft.quiz.length, 1)
  assert.equal(draft.quiz[0].answer, 1, 'رقم الجواب بيتقيّد بحدود الخيارات')
  assert.equal(draft.spot, undefined, 'spot خارج الحدود بيتصفّى بأمان')
})

test('الكتاب التجريبي المدمج متكامل وصالح أوفلاين', () => {
  const bundle = starter.createStarterBundle()
  assert.equal(bundle.book.id, starter.STARTER_BOOK_ID)
  assert.equal(bundle.lessons.length, 3)
  assert.ok(starter.hasStarterBook([bundle.book]))
  for (const l of bundle.lessons) {
    assert.ok(l.steps.length >= 3)
    assert.ok(l.quiz.length >= 2)
    for (const q of l.quiz) {
      assert.ok(q.answer >= 0 && q.answer < q.options.length)
    }
    assert.ok(l.spot && l.spot.bad >= 0 && l.spot.bad < l.spot.lines.length)
  }
})

test('عدّاد الطلبات بيحسب طلبات الذكاء والصوت بشكل منفصل ومجموع صحيح', () => {
  fake.clear()
  assert.equal(usage.getUsage().count, 0)
  usage.bumpUsage('ai')
  usage.bumpUsage('ai')
  usage.bumpUsage('tts')
  const st = usage.getUsage()
  assert.equal(st.aiCount, 2)
  assert.equal(st.ttsCount, 1)
  assert.equal(st.count, 3)
})

test('تغليف صوت PCM الخام بترويسة WAV قياسية ٢٤ كيلوهرتز مع الحفاظ على WAV الجاهز', () => {
  const pcm = new Uint8Array([1, 2, 3, 4, 5, 6])
  const wav = tts.wrapPcm16ToWav(pcm, 24000)
  const view = new DataView(wav)
  assert.equal(wav.byteLength, 44 + 6)
  const riff = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3))
  const wave = String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11))
  assert.equal(riff, 'RIFF')
  assert.equal(wave, 'WAVE')
  assert.equal(view.getUint32(24, true), 24000)
  // لو الملف أصلاً RIFF ما ينلف مرة تانية
  const same = tts.wrapPcm16ToWav(new Uint8Array(wav), 24000)
  assert.equal(same.byteLength, wav.byteLength)
})

test('امتحان الإتقان: خلط الأسئلة والخيارات بيحافظ على الجواب الصح ١٠٠٪ وبيدعم الدروس القديمة', () => {
  const bundle = starter.createStarterBundle()
  for (const l of bundle.lessons) {
    assert.ok(l.exam && l.exam.length >= 3, 'كل درس تجريبي فيه امتحان صعب')
    for (const q of l.exam) {
      assert.equal(q.options.length, 4)
      assert.ok(q.focus.trim().length > 5)
    }
    const run = exam.prepareExamRun(l)
    assert.equal(run.length, l.exam.length)
    for (const item of run) {
      const orig = l.exam.find((e) => e.q === item.q)
      assert.ok(orig)
      assert.equal(item.options[item.answer], orig.options[orig.answer])
    }
  }
  const legacy = {
    title: 'درس قديم',
    steps: ['خطوة ١'],
    quiz: [{ q: 'سؤال قديم؟', options: ['أ', 'ب', 'ج'], answer: 1, why: 'لأن' }],
  }
  const fallback = exam.prepareExamRun(legacy)
  assert.equal(fallback.length, 1)
  assert.equal(fallback[0].options[fallback[0].answer], 'ب')
})

test('تحدّي البرق: بيكمّل من الكتاب التجريبي عند الحاجة وبيحافظ على الإجابة الصح بعد الخلط', () => {
  const emptyDeck = flash.buildFlashDeck([])
  assert.ok(emptyDeck.length >= 4)
  for (const item of emptyDeck) {
    assert.ok(item.options.length >= 2)
    assert.ok(item.answer >= 0 && item.answer < item.options.length)
  }

  const bundle = starter.createStarterBundle()
  const deck = flash.buildFlashDeck(bundle.lessons)
  assert.ok(deck.length >= 9)
  const allOrig = bundle.lessons.flatMap((l) => [...l.quiz, ...(l.exam ?? [])])
  for (const item of deck) {
    const orig = allOrig.find((x) => x.q === item.q)
    assert.ok(orig)
    assert.equal(item.options[item.answer], orig.options[orig.answer])
  }
})

test('خريطة الرحلة: بترتّب الدروس زمنياً وبتفتح محطة وحدة بس بعد المنجز', () => {
  const mk = (id: string, createdAt: number, done: boolean) =>
    ({
      id,
      bookId: 'b1',
      title: id,
      subject: 'علوم',
      summary: '',
      steps: [],
      hints: [],
      quiz: [],
      videoQuery: '',
      imageId: '',
      createdAt,
      done,
      right: 0,
      total: 0,
    })
  const nodes = flash.computeMapNodes([mk('L3', 300, false), mk('L2', 200, false), mk('L1', 100, true)])
  assert.deepEqual(
    nodes.map((n) => [n.lesson.id, n.status]),
    [
      ['L1', 'done'],
      ['L2', 'current'],
      ['L3', 'locked'],
    ],
  )
})

test('مهمّة بطل البرق بتفتح سلحفوش بعد ٣ جولات ناجحة', () => {
  const res = rewards.claimMissions({ ...store.DEFAULT_PROGRESS, counts: { flash: 3 } })
  assert.ok(res.progress.unlocked.includes('comp:turtle'))
})
