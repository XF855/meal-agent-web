import test from 'node:test'
import assert from 'node:assert/strict'
import { addTerms, budgetError } from '../src/services/form.js'
import { alternatives, questions } from '../src/services/detail.js'
import { matchLabels } from '../shared/decision.js'
import { refine } from '../src/services/agent.js'
import {
  appendDiary,
  getDiary,
  mealPlans,
  preferences,
  reminderDelay,
  resolvePlan
} from '../src/services/store.js'

test('only the selected and confirmed plan updates history and preferences', () => {
  const map = new Map()
  globalThis.localStorage = {
    getItem: (k) => map.get(k),
    setItem: (k, v) => map.set(k, v),
    removeItem: (k) => map.delete(k)
  }
  try {
    for (const id of [1, 2]) appendDiary({ id, awaitingFeedback: true, items: [{ name: '面' + id }] })
    appendDiary({ id: 3, items: [{ name: '饭' }], feedback: { feel: '舒服' } })
    assert.equal(getDiary().length, 1)
    assert.equal(preferences().length, 0)
    const now = Date.now()
    assert.ok(resolvePlan(2, 'later'))
    assert.ok(mealPlans()[0].remindAt >= now + reminderDelay)
    assert.equal(resolvePlan(1, 'ate', {}), false)
    assert.ok(resolvePlan(1, 'ate', { score: 5 }))
    assert.equal(resolvePlan(1, 'ate', { score: 1 }), false)
    assert.ok(resolvePlan(2, 'skip'))
    assert.equal(mealPlans().length, 0)
    assert.equal(getDiary().length, 2)
    assert.deepEqual(preferences(), [{ name: '面1', weight: 1 }])
  } finally {
    delete globalThis.localStorage
  }
})

test('form drafts split and deduplicate restrictions and reject invalid price ranges', () => {
  const list = ['花生']
  addTerms(list, '花生、虾， 芝麻 ')
  assert.deepEqual(list, ['花生', '虾', '芝麻'])
  assert.ok(budgetError(40, 20))
  assert.ok(budgetError(-1, 30))
  assert.equal(budgetError('', 30), '')
  assert.equal(budgetError(20, ''), '')
})

const pool = [
  { dish: '鸡肉饭', budget: '35元' },
  { dish: '麻辣面', budget: '20元' },
  { dish: '清蒸鱼', budget: '25元' }
]
test('local shortcuts sort by lightness and price, evidence requires a match', () => {
  assert.equal(refine(pool, { refineHint: '吃得清淡点' }).data.picks[0].dish, '清蒸鱼')
  assert.equal(refine(pool, { refineHint: '便宜一点' }).data.picks[0].dish, '麻辣面')
  assert.deepEqual(matchLabels(pool[0], {}), [])
  const p = { todayContext: { budget: '20~30 元' }, memory: [{ name: '鱼', weight: 1 }] }
  assert.deepEqual(matchLabels(pool[2], p), ['口味记忆 · 鱼', '符合预算'])
})

test('follow-up choices respect profile, price, confirmed ingredients and menu', () => {
  const p = { userText: '更便宜', profile: { prefer: { spicy: 0 }, basic: { allergies: ['海鲜'] } } }
  const labels = questions(pool[1], p).map((x) => x[0])
  assert.ok(labels.includes('换成米饭') && !labels.includes('更辣一点'))
  assert.deepEqual(alternatives(pool, pool[0], p), [pool[1]])
  const items = [{ name: '白菜', portion: '15元' }]
  assert.deepEqual(alternatives(pool, pool[0], { ...p, photo: { kind: 'fridge', items } }), [])
  assert.equal(alternatives(pool, pool[0], { ...p, photo: { kind: 'menu', items } })[0].dish, '白菜')
})

test('staple and restaurant switches only offer the requested alternatives', () => {
  const rows = pool.map((x, i) => ({ ...x, placeId: i === 1 ? 'B' : 'A' }))
  assert.deepEqual(alternatives(rows, rows[1], { userText: '换成米饭' }), [rows[0]])
  assert.deepEqual(alternatives(rows, rows[0], { userText: '换一家店' }), [rows[1]])
})
