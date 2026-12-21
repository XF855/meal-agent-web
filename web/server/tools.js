import { nutrition, constraints } from '../shared/decision.js'
import { fetchNearbyRestaurants } from './places.js'

// The model controls only these bounded arguments. Location, credentials and
// history always come from the request or server, never from generated arguments.
const specs = {
  memory: ['读本次场景下最相关的喜欢和回避项', 'limit', 1, 8],
  recent: ['读最近几餐，按从新到旧排列', 'meals', 1, 3],
  nutrition: ['根据最近几餐分析食物种类，自动读取所需日记', 'meals', 1, 3],
  nearby: ['查附近营业餐厅，不超过用户要求的距离', 'radiusMeters', 1, 3000]
}
export function definitions(names) {
  return names.map((name) => {
    const [description, key, minimum, maximum] = specs[name]
    return {
      name,
      description,
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: { [key]: { type: 'integer', minimum, maximum } },
        required: [key]
      }
    }
  })
}

export function validateCalls(calls, names) {
  if (!Array.isArray(calls) || calls.length > 8) throw Error('invalid_plan')
  const seen = new Set()
  const result = []
  for (const call of calls) {
    if (!names.includes(call.name)) throw Error('invalid_plan')
    const [, key, min, max] = specs[call.name]
    const args = JSON.parse(call.arguments)
    if (
      !args ||
      Object.keys(args).length !== 1 ||
      !Number.isInteger(args[key]) ||
      args[key] < min ||
      args[key] > max
    )
      throw Error('invalid_plan')
    if (!seen.has(call.name)) result.push({ name: call.name, value: args[key] })
    seen.add(call.name)
  }
  return { calls: result }
}

export function intent(p) {
  return [p.todayContext?.personalNote, ...(p.turns || []), p.refineHint].filter(Boolean).join(' ')
}
export function hasLocation(p) {
  const l = p.location
  return Number.isFinite(l?.lat) && Math.abs(l.lat) <= 90 && Number.isFinite(l.lng) && Math.abs(l.lng) <= 180
}

export function clarification(p) {
  if (p.photo) return
  const text = intent(p)
  const { min, max } = constraints(p)
  if (min > max) return { field: 'budget', question: '预算下限高于上限，这餐最多想花多少元？' }
  if (/附近|周边|离我最近/.test(text) && !/只推荐菜品/.test(text) && !hasLocation(p))
    return { field: 'location', question: '查附近餐厅需要你的位置。要使用当前位置，还是只推荐菜品？' }
  if (/严格.*预算|不能超预算|别超预算|按预算/.test(text) && !Number.isFinite(max) && !/预算不限/.test(text))
    return { field: 'budget', question: '这餐最多想花多少元？例如“预算30元”。' }
}

export async function gather(p, base, input, run, ask, complex) {
  const text = intent(p)
  const distance = [...text.matchAll(/(\d+(?:\.\d+)?)\s*(公里|米)/g)].at(-1)
  const radius = distance
    ? Math.max(1, Math.min(3000, Math.floor(Number(distance[1]) * (distance[2] === '公里' ? 1000 : 1))))
    : 3000
  const available = []
  if (p.memory?.length) available.push('memory')
  if (base.recentDiary?.length) available.push('recent', 'nutrition')
  if (
    !p.photo &&
    (p.party || p.todayContext)?.scene === '餐厅' &&
    !/只推荐菜品/.test(text) &&
    hasLocation(p) &&
    process.env.GOOGLE_PLACES_API_KEY
  )
    available.push('nearby')
  const done = new Set()
  const cache = new Map()
  const observations = {}
  let places = []
  function diary(n) {
    if (!cache.has(n)) {
      cache.set(n, base.recentDiary.slice(0, n))
      run.event('read', 'recent', n)
    }
    return cache.get(n)
  }
  const registry = {
    memory(n = 8) {
      input.memory = p.memory.slice(0, n)
      return input.memory.length
    },
    recent(n = 3) {
      input.recentDiary = diary(n)
      return input.recentDiary.length
    },
    nutrition(n = 3) {
      input.nutrition = nutrition(diary(n))
      return input.nutrition.items.map((x) => x.name)
    },
    async nearby(n = radius) {
      try {
        if (run.search()) places = await fetchNearbyRestaurants(p.location, Math.min(n, radius))
      } catch {
        run.event('failed', 'nearby')
      }
      if (!places.length) {
        run.event('replan', 'dish_only')
        input.task = '暂无可核实的附近餐厅，只推荐菜品。'
      } else
        input.nearbyPlaces = places
          .slice(0, 5)
          .map(({ name, placeId, rating, distanceMeters }) => ({ name, placeId, rating, distanceMeters }))
      return places.length
    }
  }
  async function perform({ name, value }) {
    if (!available.includes(name) || done.has(name)) return
    done.add(name)
    run.event('tool', name)
    observations[name] = await registry[name](value)
  }
  const useModel = complex && available.length && run.canPlan
  for (let round = 0; round < 2; round++) {
    const names = available.filter((t) => !done.has(t))
    if (!names.length) break
    let calls
    if (useModel && run.canPlan) {
      run.event('plan')
      const { data } = await ask(
        { available: names, context: base.todayContext, turns: p.turns, request: p.refineHint, observations },
        'plan',
        { tools: definitions(names) }
      )
      calls = data?.calls || data?.tools?.filter((t) => names.includes(t)).map((name) => ({ name }))
      if (calls) for (const { name } of calls) run.event('selected', name)
      else run.event('default_plan')
    }
    if (!calls) calls = names.filter((t) => t !== 'nutrition').map((name) => ({ name }))
    // A request explicitly asking for nearby options cannot be satisfied by
    // silently skipping search, even when the planner omits it.
    if (/附近|周边|离我最近/.test(text) && names.includes('nearby')) calls.push({ name: 'nearby' })
    for (const call of calls) await perform(call)
    const failedSearch = observations.nearby === 0
    if (!calls.length || !useModel || (!failedSearch && !/如果|否则|不行就/.test(text))) break
    if (!run.canPlan) {
      if (failedSearch) await perform({ name: 'memory' })
      break
    }
  }
  return { places, tools: [...done] }
}
