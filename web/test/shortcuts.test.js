import test from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { select } from '../shared/decision.js'
import { refine } from '../src/services/agent.js'
import { suggestions, useShortcuts, updatePool } from '../src/services/shortcuts.js'

const rows = [
  { dish: '牛肉面', budget: '25~30元', time: '20分钟' },
  { dish: '清蒸鱼', budget: '35元', time: '10~15分钟' },
  { dish: '麻辣凉拌菜', budget: '32元', time: '10~25分钟' }
]

test('filtering changes membership, recalculates suggestions and supports undo', () => {
  const picks = ref(rows)
  const { options, active, adjust, filters, context } = useShortcuts(picks)
  context.value = { todayContext: { scene: '在家做', budget: '20~40 元' } }
  assert.deepEqual(
    options.value.map((x) => x.key),
    ['light', 'cap']
  )
  assert.equal(options.value[1].value, 22)
  adjust(options.value[0])
  const payload = { filters: filters.value, refineHint: '调整条件' }
  picks.value = refine(rows, payload, rows).data.picks
  assert.deepEqual(
    picks.value.map((x) => x.dish),
    ['清蒸鱼']
  )
  assert.deepEqual(
    options.value.map((x) => x.key),
    ['cap', 'veg']
  )
  adjust(active.value[0])
  assert.equal(refine(rows, payload).data.picks.length, 3)
})

test('lower price requires cheaper dishes and respects party minimum and allergies', () => {
  const context = { party: { budget: '24~40 元' }, members: [{ allergies: ['虾'] }] }
  const option = suggestions(rows, context, {}).find((x) => x.key === 'cap')
  assert.equal(option.value, 24)
  const p = { ...context, filters: { cap: 24, light: true }, refineHint: '调整条件' }
  assert.equal(refine(rows, p), undefined)
  const fresh = ['清蒸虾', '清炒青菜', '香辣面'].map((dish) => ({ dish, budget: '24元' }))
  const pool = updatePool(rows, fresh, p)
  assert.deepEqual(select(pool, p), [fresh[1]])
  assert.equal(
    suggestions([fresh[1]], context, p.filters).some((o) => o.key === 'cap'),
    false
  )
  assert.equal(
    suggestions([{ dish: '面' }], context, {}).some((o) => o.key === 'cap'),
    false
  )
})

test('time and vegetables require explicit evidence, menu options must be feasible', () => {
  assert.deepEqual(select(rows, { filters: { quick: true } }), [rows[1]])
  assert.deepEqual(select(rows, { filters: { veg: true } }), [])
  const menu = { photo: { kind: 'menu', items: [{ name: '牛肉面', portion: '25元' }] } }
  assert.deepEqual(suggestions([rows[0]], menu, {}), [])
})
