import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { validateCalls } from '../server/tools.js'
import { createRun } from '../server/budget.js'
import { execute } from '../server/workflow.js'
import { patterns, situation, contextualMemory } from '../src/services/patterns.js'
import { preferences } from '../src/services/store.js'
import { fixtures, score, summarize } from '../evals/score.js'
import { sample } from '../server/metrics.js'

beforeEach(() => {
  Object.assign(process.env, {
    AI_PROVIDER: 'deepseek',
    DEEPSEEK_API_KEY: 'dummy',
    AGENT_MODE: 'hybrid',
    MAX_LLM_CALLS_PER_TASK: '2',
    DAILY_INSTANCE_CALLS: '300',
    DAILY_CLIENT_CALLS: '30',
    TASK_OUTPUT_LIMIT: '3200'
  })
  delete process.env.OPENAI_API_KEY
})
const pick = {
  key: 'balanced',
  dish: '蒸南瓜',
  title: '午餐',
  budget: '20元',
  reason: '方便',
  time: '15分钟'
}
const tool = (name, args) => ({ name, arguments: JSON.stringify(args) })
const response = (data) =>
  Response.json({
    choices: [
      Array.isArray(data)
        ? {
            finish_reason: 'tool_calls',
            message: { tool_calls: data.map((f) => ({ type: 'function', function: f })) }
          }
        : { finish_reason: 'stop', message: { content: JSON.stringify(data) } }
    ],
    usage: { total_tokens: 30 }
  })
test('native DeepSeek tools, bounded arguments, no diary copied for nutrition', async (t) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const body = JSON.parse(options.body)
    calls.push(body)
    return calls.length === 1
      ? response([tool('memory', { limit: 1 }), tool('nutrition', { meals: 2 })])
      : response({ picks: [pick] })
  })
  const run = createRun('recommend', 'ds', true)
  const fixture = fixtures()[2]
  const result = await execute('recommend', fixture.payload, run)
  assert.equal(calls.length, 2)
  assert.equal(calls[0].tools[0].type, 'function')
  assert.equal(calls[0].response_format, undefined)
  const data = JSON.parse(calls[1].messages[1].content)
  assert.equal(data.memory.length, 1)
  assert.ok(data.nutrition)
  assert.equal(data.recentDiary, undefined)
  assert.equal(score(fixture, result, run.snapshot()).toolExact, true)
  assert.equal(run.snapshot().used, 60)
})
test('second planning round sees search failure and never enlarges search radius', async (t) => {
  Object.assign(process.env, {
    AI_PROVIDER: 'openai',
    OPENAI_API_KEY: 'dummy',
    GOOGLE_PLACES_API_KEY: 'fake',
    MAX_LLM_CALLS_PER_TASK: '3'
  })
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, o) => {
    calls.push(JSON.parse(o.body))
    if (url.includes('googleapis')) return Response.json({ places: [] })
    const f = calls.length === 1 ? tool('nearby', { radiusMeters: 2000 }) : tool('recent', { meals: 1 })
    return Response.json({
      status: 'completed',
      output:
        calls.length < 4
          ? [{ type: 'function_call', ...f }]
          : [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ picks: [pick] }) }] }]
    })
  })
  const payload = {
    ...fixtures()[2].payload,
    todayContext: { scene: '餐厅', personalNote: '附近500米，如果没有就结合最近饮食' },
    location: { lat: 30, lng: 120 }
  }
  const run = createRun('recommend', 'oa', true)
  const result = await execute('recommend', payload, run)
  assert.equal(calls[1].locationRestriction.circle.radius, 500)
  assert.equal(JSON.parse(calls[2].input[0].content[0].text).observations.nearby, 0)
  assert.ok(!calls[2].tools.some((x) => x.name === 'nearby'))
  assert.equal(JSON.parse(calls[3].input[0].content[0].text).recentDiary.length, 1)
  assert.equal(result.source, 'openai')
  assert.equal(run.snapshot().calls, 3)
  assert.equal(run.snapshot().places, 1)
})
test('tool arguments cannot override location or invoke unknown functions', () => {
  for (const f of [
    tool('other', {}),
    tool('nearby', { radiusMeters: 500, lat: 1 }),
    tool('nearby', { radiusMeters: 4000 }),
    tool('recent', { meals: 1.5 })
  ])
    assert.throws(() => validateCalls([f], ['nearby', 'recent']))
})
test('clarify missing location or budget before any provider request; answer resumes', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => response({ picks: [pick] }))
  const run = createRun('recommend', 'ask', false)
  const p = { todayContext: { personalNote: '查附近餐厅，不能超预算' } }
  assert.equal((await execute('recommend', p, run)).data.clarify, 'location')
  p.turns = ['只推荐菜品']
  assert.equal((await execute('recommend', p, run)).data.clarify, 'budget')
  assert.equal(fetch.mock.callCount(), 0)
  p.refineHint = '预算25元'
  assert.equal((await execute('recommend', p, run)).data.picks[0].dish, pick.dish)
  assert.equal(fetch.mock.callCount(), 1)
})
const now = Date.now()
const ctx = situation(
  { mood: '疲惫', scene: '在家做', personalNote: '健身后，我家地址' },
  new Date(2026, 0, 5, 12)
)
const entries = [0, 1].map((n) => ({
  situation: ctx,
  meal: '午餐',
  items: [{ name: '南瓜' }],
  feedback: { score: 5 },
  createdAt: now - n * 86400000
}))
const settings = { enabled: true, edits: [] }
test('context learning requires repeated evidence, forget and disable are respected', () => {
  assert.equal(ctx.activity, '运动后')
  assert.doesNotMatch(JSON.stringify(ctx), /地址/)
  assert.equal(patterns(entries.slice(1), settings, now).length, 0)
  assert.equal(patterns(entries, { enabled: false, edits: [] }, now).length, 0)
  assert.equal(patterns(entries, { enabled: true, edits: [{ name: '南瓜', weight: 0 }] }, now).length, 0)
  assert.equal(patterns(entries, settings, now + 120 * 86400000).length, 0)
  const learned = patterns(entries, settings, now)
  assert.equal(learned.length, 4)
  const general = preferences(entries, settings, now)
  assert.equal(contextualMemory(general, learned, ctx)[0].context, '工作日午餐')
  assert.equal(contextualMemory(general, learned, { day: '周末', meal: '晚餐' })[0].context, undefined)
  assert.equal(patterns([...entries, { ...entries[0], feedback: { score: 1 } }], settings, now).length, 0)
})
test('offline fallback is never counted as a live success and sample omits raw data', () => {
  const trace = createRun('recommend', 'test', false).snapshot()
  const mock = { source: 'mock', data: { picks: [pick] } }
  const rows = fixtures().map((f) => score(f, mock, trace))
  assert.equal(summarize(rows).passed, 0)
  assert.equal(summarize(rows).preferenceReciprocalRankDelta, null)
  assert.doesNotMatch(JSON.stringify(sample(trace, mock)), /南瓜|20元/)
})

test('usual budget requires three good meals in the same day type and meal slot', async () => {
  const { usualBudget } = await import('../src/services/patterns.js')
  const meals = [...entries, entries[0]].map((x) => ({ ...x, situation: { ...ctx, budget: '20~40 元' } }))
  assert.equal(usualBudget(meals, settings, ctx, now), '20~40 元')
  assert.equal(usualBudget(meals.slice(1), settings, ctx, now), undefined)
  assert.equal(usualBudget(meals, settings, { ...ctx, day: '周末' }, now), undefined)
  assert.equal(usualBudget(meals, { ...settings, enabled: false }, ctx, now), undefined)
})
test('diagnose exclusions without leaking rejected content or accepting declared risks', async () => {
  const { select } = await import('../shared/decision.js')
  const safe = { ...pick, reason: '做法简单，不含花生和猪肉。' }
  const invalid = [
    { ...pick, dish: '花生饭' },
    { ...pick, reason: '可能含花生和猪肉' },
    { ...pick, reason: '不含花生，但可能有花生油' },
    { ...pick, howto: '加花生油' },
    { ...pick, allergens: ['花生'] },
    { ...pick, budget: '待确认' },
    { ...pick, budget: '40元' },
    safe
  ]
  const errors = []
  const kept = select([safe, ...invalid], fixtures()[0].payload, (k) => errors.push(k))
  assert.deepEqual(kept, [safe])
  assert.deepEqual(errors, [
    'dish',
    'reason',
    'reason',
    'howto',
    'allergens',
    'price_unknown',
    'price_range',
    'duplicate'
  ])
})

test('same candidate pool changes order with learned context but cannot undo allergies', async () => {
  const { select } = await import('../shared/decision.js')
  const [base, context] = fixtures()
  const pool = ['花生南瓜饼', '牛肉饭', '清蒸南瓜', '小米粥'].map((dish) => ({ ...pick, dish }))
  assert.deepEqual(
    select(pool, base.payload).map((x) => x.dish),
    ['牛肉饭', '清蒸南瓜', '小米粥']
  )
  assert.deepEqual(
    select(pool, context.payload).map((x) => x.dish),
    ['清蒸南瓜', '牛肉饭', '小米粥']
  )
})
