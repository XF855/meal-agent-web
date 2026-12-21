import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import handler from '../api/agent.js'
import { preferences } from '../src/services/store.js'
import { refine } from '../src/services/agent.js'
import { select, localResult, constraints, allowed } from '../shared/decision.js'

const pick = (dish, budget = '25元') => ({
  key: 'balanced',
  title: '午餐',
  dish,
  budget,
  time: '20分钟',
  reason: '方便'
})
const home = { scene: '在家做', budget: '20~40 元' }
const profile = { basic: { allergies: ['花生'], taboos: ['不吃猪肉'] } }
const complex = {
  profile,
  todayContext: { ...home, scene: '餐厅', personalNote: '结合最近饮食，附近500米' },
  location: { lat: 30, lng: 120 },
  recentDiary: [{ items: [{ name: '米饭' }] }],
  memory: [{ name: '牛肉', weight: 1 }]
}

beforeEach(() => {
  Object.assign(process.env, {
    AI_PROVIDER: 'openai',
    OPENAI_API_KEY: 'fake',
    GOOGLE_PLACES_API_KEY: 'fake',
    MAX_LLM_CALLS_PER_TASK: '2',
    DAILY_CLIENT_CALLS: '50',
    DAILY_INSTANCE_CALLS: '300',
    AGENT_MODE: 'hybrid',
    TASK_OUTPUT_LIMIT: '3200'
  })
})
async function request(payload, action = 'recommend') {
  let response
  await handler(
    { method: 'POST', body: { action, payload } },
    {
      setHeader() {},
      status(status) {
        assert.equal(status, 200)
        return this
      },
      json(data) {
        response = data
      }
    }
  )
  return response
}
function transport(t, results) {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    calls.push(JSON.parse(opts.body))
    const value = results.shift()
    if (!value) return new Response(null, { status: 503 })
    if (url.includes('googleapis')) return Response.json(value)
    return Response.json({
      status: 'completed',
      usage: { total_tokens: 200 },
      output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(value) }] }]
    })
  })
  return calls
}
const input = (c) => JSON.parse(c.input[0].content[0].text)
test('planner uses authorized tools once, excludes coordinates and skips unrequested history', async (t) => {
  const calls = transport(t, [
    { tools: ['nutrition', 'nearby', 'nearby', 'memory'] },
    { places: [] },
    { picks: [pick('面条')] }
  ])
  const r = await request(complex)
  assert.equal(calls.length, 3)
  assert.equal(calls[1].locationRestriction.circle.radius, 500)
  const result = input(calls[2])
  assert.ok(result.nutrition)
  assert.deepEqual(result.memory, complex.memory)
  assert.equal(result.recentDiary, undefined)
  assert.equal(result.location, undefined)
  assert.match(r.data.notice, /没有查到/)
  assert.doesNotMatch(JSON.stringify(r), /elapsed|tokens|calls/i)
})
test('invalid plan cannot invoke external tool without location', async (t) => {
  const calls = transport(t, [{ tools: ['danger'] }, { picks: [pick('牛肉面')] }])
  await request({ ...complex, todayContext: { ...home, personalNote: '结合最近三餐' }, location: null })
  assert.equal(calls.length, 2)
  assert.ok(input(calls[1]).recentDiary)
})
test('places timeout falls back to dish suggestions, no retry', async (t) => {
  const calls = transport(t, [null, { picks: [pick('豆腐')] }])
  const r = await request({ ...complex, todayContext: { scene: '餐厅' } })
  assert.equal(calls.length, 2)
  assert.match(r.data.notice, /没有查到/)
})
test('restaurant links only attached to matching open restaurants', async (t) => {
  const place = {
    id: 'a',
    displayName: { text: '面馆' },
    location: { latitude: 30, longitude: 120 },
    rating: 4,
    userRatingCount: 10
  }
  transport(t, [
    { places: [place, { ...place, id: 'b', currentOpeningHours: { openNow: false } }] },
    { picks: [pick('面馆 · 青菜面'), pick('不存在 · 米饭')] }
  ])
  const r = await request({ ...complex, todayContext: { scene: '餐厅' } })
  assert.equal(r.meta.nearbyPlacesCount, 1)
  assert.equal(r.data.picks.length, 1)
  assert.match(r.data.picks[0].mapsUrl, /google.com/)
})
test('one bounded repair, never release rejected results', async (t) => {
  const calls = transport(t, [{ picks: [pick('花生酱')] }, { picks: [pick('培根饭')] }])
  const r = await request({ profile })
  assert.deepEqual(r.data.picks, [])
  assert.equal(calls.length, 2)
  assert.ok(input(calls[1]).repair)
})
test('a rejected option can be repaired', async (t) => {
  transport(t, [{ picks: [pick('鸡肉饭', '60元')] }, { picks: [pick('青菜面')] }])
  const r = await request({ todayContext: home })
  assert.equal(r.data.picks[0].dish, '青菜面')
})
test('one-call limit, skip optional planning', async (t) => {
  process.env.MAX_LLM_CALLS_PER_TASK = '1'
  const calls = transport(t, [{ picks: [pick('豆腐')] }])
  const r = await request({
    ...complex,
    todayContext: { ...home, personalNote: '结合最近三餐' },
    location: null
  })
  assert.equal(calls.length, 1)
  assert.equal(r.source, 'openai')
  assert.ok(input(calls[0]).recentDiary)
})
test('zero daily budget also blocks places and photo recognition', async (t) => {
  process.env.DAILY_CLIENT_CALLS = '0'
  const calls = transport(t, [])
  await request(complex)
  assert.deepEqual(
    (await request({ imageDataUrl: 'data:image/png;base64,AA==' }, 'recognizeMeal')).data.items,
    []
  )
  assert.equal(calls.length, 0)
})
test('identical in-flight tasks share one provider request', async (t) => {
  const calls = transport(t, [{ picks: [pick('豆腐')] }])
  await Promise.all([request({ profile }), request({ profile })])
  assert.equal(calls.length, 1)
})
test('local mode never fetches even with keys', async (t) => {
  process.env.AGENT_MODE = 'local'
  const calls = transport(t, [])
  for (const action of ['recommend', 'party', 'dailyNutrition', 'chat', 'recognizeMeal'])
    await request(complex, action)
  assert.equal(calls.length, 0)
})
test('menu and fridge tasks use distinct instructions, omit unrelated diary', async (t) => {
  const calls = transport(t, [
    { items: [{ name: '鸡蛋', portion: '3元' }] },
    { items: [{ name: '鸡蛋', portion: '' }] }
  ])
  for (const kind of ['menu', 'fridge'])
    await request({ ...complex, kind, imageDataUrl: 'data:image/png;base64,AA==' }, 'recognizeMeal')
  assert.match(input(calls[0]).task, /菜单/)
  assert.match(input(calls[1]).task, /食材/)
  assert.equal(input(calls[0]).profile, undefined)
})
test('menu respects confirmed prices, restrictions and previous turns locally', () => {
  const photo = {
    kind: 'menu',
    items: ['花生饭', '培根饭', '鸡肉饭', '青菜面', '豆腐', '牛肉面'].map((name, i) => ({
      name,
      portion: ['15', '16', '18', '22', '28', ''][i]
    }))
  }
  const p = { photo, profile, turns: ['预算25元', '不要鸡肉'], refineHint: '便宜一点' }
  assert.deepEqual(
    refine([], p).data.picks.map((x) => x.dish),
    ['青菜面']
  )
})
test('all members contribute exclusions and lowest satisfaction breaks ties', () => {
  const members = [
    { spicy: 3, cuisines: ['川菜'] },
    { spicy: 0, cuisines: ['粤菜'], allergies: ['大豆'] }
  ]
  const picks = select([pick('川菜麻辣锅'), pick('粤菜肠粉'), pick('豆腐')], { members })
  assert.deepEqual(
    picks.map((x) => x.dish),
    ['粤菜肠粉', '川菜麻辣锅']
  )
})
test('decay, manual override, forgotten entries and opt out', () => {
  const diary = [{ createdAt: 0, feedback: { score: 5, willAgain: '愿意' }, items: [{ name: '牛肉面' }] }]
  const read = (enabled, edits = [], age = 0) => preferences(diary, { enabled, edits }, age * 86400000)
  assert.ok(read(true)[0].weight > read(true, [], 30)[0].weight)
  assert.deepEqual(read(false), [])
  assert.deepEqual(read(true, [{ name: '牛肉面', weight: 0 }]), [])
  assert.equal(read(true, [{ name: '牛肉面', weight: -3 }])[0].weight, -3)
})
test('local alternatives respect constraints and never invent fridge contents', () => {
  const p = { profile, todayContext: home }
  const result = localResult('recommend', p)
  assert.ok(result.picks.length)
  assert.ok(result.picks.every((x) => allowed(x, constraints(p))))
  assert.deepEqual(localResult('recommend', { ...p, photo: { kind: 'fridge', items: [] } }).picks, [])
})

test('fridge suggestions must use confirmed ingredients and stay in home context', async (t) => {
  const calls = transport(t, [{ picks: [pick('牛肉面'), pick('番茄鸡蛋面')] }])
  const r = await request({ ...complex, photo: { kind: 'fridge', items: [{ name: '番茄', portion: '' }] } })
  assert.equal(calls.length, 1)
  assert.equal(input(calls[0]).todayContext.scene, '在家做')
  assert.deepEqual(
    r.data.picks.map((x) => x.dish),
    ['番茄鸡蛋面']
  )
})
test('local adjustments cost zero requests and retain preference order', (t) => {
  const calls = transport(t, [])
  const pool = [pick('米饭'), pick('豆腐', '18元'), pick('牛肉面', '28元')]
  const p = { memory: [{ name: '牛肉', weight: 3 }] }
  assert.equal(refine(pool, { ...p, refineHint: 'tastier' }).data.picks[0].dish, '牛肉面')
  assert.equal(refine(pool, { ...p, refineHint: '便宜一点' }).data.picks[0].dish, '豆腐')
  assert.equal(calls.length, 0)
})
test('trace opt-in logs counts without ingredients, locations or provider keys', async (t) => {
  const logs = t.mock.method(console, 'info', () => {})
  process.env.AGENT_TRACE = '1'
  transport(t, [{ picks: [pick('面条')] }])
  try {
    await request({ profile })
    const s = logs.mock.calls[0].arguments[0]
    assert.equal(JSON.parse(s).used, 200)
    assert.doesNotMatch(s, /面条|花生|fake|location/)
  } finally {
    delete process.env.AGENT_TRACE
  }
})

test('a tighter budget with no remaining candidates requests fresh suggestions except for a fixed menu', () => {
  const pool = [pick('牛肉面', '28元')]
  const p = { refineHint: '预算20元' }
  assert.equal(refine(pool, p), undefined)
  const photo = { kind: 'menu', items: [{ name: '牛肉面', portion: '28元' }] }
  assert.deepEqual(refine(pool, { ...p, photo }).data.picks, [])
})

test('explanation about exclusions does not reject a dish or override ingredients', () => {
  const p = { todayContext: { personalNote: '不要鸡肉' } }
  const good = { ...pick('番茄饭'), reason: '避开了鸡肉' }
  assert.deepEqual(
    select([good, { ...good, dish: '鸡肉饭' }, { ...good, dish: '汤', allergens: ['鸡肉'] }], p),
    [good]
  )
})

test('failure logs show provider status without personal data or secrets', async (t) => {
  process.env.AI_PROVIDER = 'deepseek'
  process.env.DEEPSEEK_API_KEY = 'fake-private-key'
  delete process.env.OPENAI_API_KEY
  const log = t.mock.method(console, 'warn', () => {})
  t.mock.method(globalThis, 'fetch', async () => new Response('sensitive', { status: 401 }))
  const r = await request({ profile })
  const msg = log.mock.calls[0].arguments[0]
  assert.match(msg, /deepseek_http_401/)
  assert.doesNotMatch(msg, /花生|fake-private-key|sensitive/)
  assert.doesNotMatch(JSON.stringify(r), /deepseek_http/)
})

test('taste refinement uses food preferences without relaxing restrictions', () => {
  const pool = [{ ...pick('鸡肉饭'), key: 'crave' }, pick('清蒸鱼'), pick('番茄面'), pick('花生面')]
  const prefer = { favorites: '花生、番茄', dislikes: '牛肉，鸡肉' }
  const personal = { profile: { ...profile, prefer } }
  const party = { members: [prefer, profile.basic] }
  for (const payload of [personal, party]) {
    const previous = select(pool, payload)
    assert.deepEqual(
      previous.map((x) => x.dish),
      ['番茄面', '清蒸鱼', '鸡肉饭']
    )
    const result = refine(pool, { ...payload, refineHint: 'tastier' }, previous)
    assert.deepEqual(
      result.data.picks.map((x) => x.dish),
      ['番茄面', '清蒸鱼', '鸡肉饭']
    )
  }
})

test('changing batch excludes old dishes and never retries an all-repeat response', async (t) => {
  const previousPicks = [pick('豆腐')]
  const calls = transport(t, [{ picks: previousPicks }])
  const result = await request({ todayContext: home, previousPicks, refineHint: '换一批' })
  assert.equal(calls.length, 1)
  assert.deepEqual(result.data.picks, [])
})

test('shortcut conditions reach the model and reject mismatched replacements without retry', async (t) => {
  const calls = transport(t, [{ picks: [pick('麻辣面'), pick('清蒸鱼', '33元'), pick('清炒白菜', '19元')] }])
  const result = await request({
    todayContext: home,
    refineHint: '调整条件',
    filters: { light: true, cap: 25 }
  })
  assert.deepEqual(result.data.picks, [])
  assert.equal(calls.length, 1)
  assert.match(input(calls[0]).required.join(' '), /清淡.*25元/)
})
