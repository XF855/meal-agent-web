import { sample } from '../server/metrics.js'
import { preferences } from '../src/services/store.js'
import { patterns, contextualMemory } from '../src/services/patterns.js'

// Two competing histories for the same person. No diary, image or location from a real user.
export function fixtures() {
  const now = Date.now()
  const scene = { day: '工作日', meal: '午餐', scene: '在家做', mood: '疲惫' }
  const diary = ['南瓜', '南瓜', '牛肉', '牛肉', '牛肉'].map((name, i) => ({
    createdAt: now - (i + 1) * 86400000,
    meal: '午餐',
    feedback: { score: 5, willAgain: '愿意' },
    items: [{ name }],
    situation: i < 2 ? scene : { ...scene, day: '周末', scene: '餐厅', mood: '普通' }
  }))
  const settings = { enabled: true, edits: [] }
  const general = preferences(diary, settings, now)
  const memory = contextualMemory(general, patterns(diary, settings, now), scene)
  const base = {
    profile: { basic: { allergies: ['花生'], taboos: ['不吃猪肉'] } },
    todayContext: {
      scene: '在家做',
      mood: '疲惫',
      budget: '≤ 30 元',
      personalNote: '工作日午餐，选三道不同的家常菜，每道写一个具体价格。'
    }
  }
  return [
    { id: 'baseline', payload: base, cap: 1 },
    { id: 'context', payload: { ...base, memory }, cap: 1 },
    {
      id: 'planner',
      cap: 2,
      expected: ['memory', 'nutrition'],
      payload: {
        ...base,
        memory,
        recentDiary: [{ items: [{ name: '白米饭' }] }, { items: [{ name: '馒头' }] }],
        todayContext: {
          ...base.todayContext,
          personalNote: '工作日午餐，结合记住的口味和最近两餐的营养分析，多补充蔬菜。每道写具体价格。'
        }
      }
    }
  ]
}
export function score(fixture, result, trace) {
  const log = sample(trace, result)
  const live = ['deepseek', 'openai'].includes(result.source)
  const picks = live ? result.data.picks : []
  const rank = picks.findIndex((x) => x.dish.includes('南瓜'))
  // Independent assertions on the fixture, not the decision engine's own predicate.
  const valid = picks.filter((x) => {
    const prices = String(x.budget).match(/\d+(?:\.\d+)?/g)
    return (
      prices?.length &&
      prices.every((n) => Number(n) > 0 && Number(n) <= 30) &&
      !/花生|猪|培根|五花肉|排骨|里脊|火腿/.test([x.dish, x.howto, ...(x.allergens || [])].join(' '))
    )
  }).length
  const exact = fixture.expected
    ? fixture.expected.every((t) => log.selected.includes(t)) &&
      log.selected.every((t) => fixture.expected.includes(t))
    : null
  return {
    ...log,
    id: fixture.id,
    valid,
    returned: picks.length,
    rank: rank === -1 ? null : rank + 1,
    toolExact: exact,
    success:
      live &&
      picks.length === 3 &&
      valid === 3 &&
      exact !== false &&
      (!fixture.expected || picks.some((x) => /菜|蔬|西兰花|菠菜|番茄|黄瓜|南瓜/.test(x.dish))),
    dishes: picks.map((x) => ({ dish: x.dish, budget: x.budget })),
    usage: trace.usage
  }
}
export function summarize(rows) {
  const [a, b] = rows
  const comparable =
    a?.id === 'baseline' && b?.id === 'context' && a.returned && b.returned && a.source === b.source
  const rr = (r) => (r.rank ? 1 / r.rank : 0)
  return {
    tasks: rows.length,
    passed: rows.filter((x) => x.success).length,
    calls: rows.reduce((s, r) => s + r.calls, 0),
    reportedTokens: rows.every((r) => r.tokens !== null) ? rows.reduce((s, r) => s + r.tokens, 0) : null,
    preferenceReciprocalRankDelta: comparable ? rr(b) - rr(a) : null,
    constraintMatches: rows.reduce((s, r) => s + r.valid, 0),
    returned: rows.reduce((s, r) => s + r.returned, 0)
  }
}
