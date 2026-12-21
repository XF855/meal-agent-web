import { lightScore, matchesFilters } from './filters.js'
export { lightScore }
// Explicit constraints survive every turn. Soft preferences only change order.
const aliases = {
  花生: '花生|落花生|花生酱|花生油',
  坚果: '坚果|核桃|腰果|杏仁|榛子|松子|开心果',
  海鲜: '海鲜|虾|蟹|鱼|贝|蛤|蚝|鱿|扇贝|海蜇',
  牛奶: '奶|乳酪|黄油|芝士',
  大豆: '大豆|黄豆|豆腐|豆浆|豆干|酱油|豆皮|腐竹|毛豆',
  鸡蛋: '蛋',
  麸质: '麸质|小麦|大麦|黑麦|面|饺|馒头|馄饨|包子|饼',
  牛肉: '牛肉|牛排|牛腩|肥牛|牛柳|牛丸|牛扒',
  猪肉: '猪|培根|五花肉|排骨|里脊|火腿|腊肉|肉丝|肉末',
  羊肉: '羊',
  动物内脏: '内脏|肝|肚|肠|腰花|鸡心',
  鸡肉: '鸡(?!蛋)|宫保鸡丁',
  辣: '辣|剁椒|小米椒|红油|水煮鱼',
  香菜: '香菜|芫荽'
}
const patterns = new Map(Object.entries(aliases).map(([k, v]) => [k, new RegExp(v)]))
const numbers = (s) => (String(s || '').match(/\d+(?:\.\d+)?/g) || []).map(Number)
export function range(s) {
  const n = numbers(s)
  if (!n.length) return [0, Infinity]
  if (n.length > 1) return [n[0], n[1]]
  return /≥|以上|至少/.test(s) ? [n[0], Infinity] : [0, n[0]]
}

export function constraints(p) {
  const members = [p.profile?.basic || {}, ...(p.members || [])]
  const avoid = new Set()
  for (const m of members) {
    for (const term of [...(m.allergies || []), ...(m.taboos || [])]) {
      const word = term.trim().replace(/^(不吃|不要|忌|避免)/, '')
      if (word) avoid.add(word)
    }
    if (m.diet === '清真') ['猪肉', '酒'].forEach((x) => avoid.add(x))
    if (['素食', '蛋奶素'].includes(m.diet)) {
      for (const x of ['海鲜', '猪肉', '牛肉', '羊肉', '鸡肉', '鸭', '肉']) avoid.add(x)
      if (m.diet === '素食') ['鸡蛋', '牛奶'].forEach((x) => avoid.add(x))
    }
  }
  const ctx = p.party || p.todayContext || {}
  let [min, max] = range(ctx.budget)
  let caution = members.some((m) => m.allergies?.length || m.diet === '清真')
  for (const t of [ctx.personalNote, ...(p.turns || []), p.refineHint, p.userText].filter(Boolean)) {
    if (t.includes('过敏')) {
      caution = true
      const allergy = t.match(/(?:对|^|[，,、\s])([^对，,、\s]{1,10})过敏/)
      if (allergy) avoid.add(allergy[1])
      for (const word of patterns.keys()) if (t.includes(word + '过敏')) avoid.add(word)
    }
    const budget = t.match(/(?:预算|不超过|最多|人均)\s*[为是]?\s*(\d+(?:\.\d+)?)|([\d.]+)\s*元(?:以内|以下)/)
    if (budget) [min, max] = [0, Number(budget[1] || budget[2])]
    const interval = t.match(/(?:预算|人均)\s*(\d+)\s*[-~至到～]\s*(\d+)/)
    if (interval) [min, max] = [Number(interval[1]), Number(interval[2])]
    if (/^\d+(?:\.\d+)?元?$/.test(t)) [min, max] = [0, parseFloat(t)]
    if (/不(?:要|吃|能吃|想吃)?辣/.test(t)) avoid.add('辣')
    for (const m of t.matchAll(/(?:不想吃|不能吃|不要|不吃|去掉|避开)([^，。！？、,\s]{1,12})/g)) {
      const word = m[1].split(/和|或|以及/)[0].replace(/[了的]+$/, '')
      if (word) avoid.add(word)
      for (const other of m[1].split(/和|或|以及/).slice(1)) if (other) avoid.add(other)
    }
  }
  if (Number.isFinite(p.filters?.cap)) max = Math.min(max, p.filters.cap)
  return {
    filters: p.filters,
    min,
    max,
    avoid: [...avoid],
    caution
  }
}

export function safeText(text, rules) {
  return !rules.avoid.some((word) =>
    patterns.has(word)
      ? patterns.get(word).test(word === '辣' ? text.replace(/不辣|无辣/g, '') : text)
      : text.includes(word)
  )
}

// Only ignore explicit exclusion phrases in explanatory prose. Never strip
// ingredients from dish names, instructions, swaps or allergen declarations.
function explanation(text, rules) {
  const terms = new Set(rules.avoid)
  return (text || '').replace(
    /(?:避开了?|不含有?|排除了?|没有使用|未使用)([^，。；！？,;\s]+)/g,
    (full, list) => {
      // Only complete enumerations of excluded ingredients are negations.
      // Uncertainty, conflicting text and unrecognized qualifiers still fail closed.
      return list.split(/和|及|与|、|或/).every((term) => terms.has(term)) ? '' : full
    }
  )
}

// Only collapse an itemized estimate when its parts add up to the stated total.
// Unknown surcharges and ranges still go through the full budget check.
function mealPrices(label) {
  const match = String(label).match(/^\s*约?\s*(\d+(?:\.\d+)?)\s*元\s*[（(]([^()（）]+)[）)]\s*$/)
  if (match) {
    const parts = match[2].split(/[+＋]/)
    if (parts.length > 1 && parts.every((part) => /^[^\d]*\d+(?:\.\d+)?\s*元\s*$/.test(part))) {
      const sum = parts.reduce((total, part) => total + numbers(part)[0], 0)
      if (Math.abs(sum - Number(match[1])) < 0.001) return [Number(match[1])]
    }
  }
  return numbers(label)
}

export function lowerPrice(label) {
  const amounts = mealPrices(label)
  return amounts.length ? Math.min(...amounts) : Infinity
}

export function upperPrice(label) {
  const amounts = mealPrices(label)
  return amounts.length ? Math.max(...amounts) : Infinity
}

export function rejection(pick, rules) {
  if (!pick?.dish) return 'missing_dish'
  if (rules.filters && !matchesFilters(pick, rules.filters)) return 'adjustment'
  for (const field of ['dish', 'title', 'howto', 'notes']) {
    if (!safeText(pick[field] || '', rules)) return field
  }
  if (!safeText((pick.allergens || []).join(' '), rules)) return 'allergens'
  if (!safeText(explanation(pick.reason, rules), rules)) return 'reason'
  if (!rules.min && rules.max === Infinity) return null
  const costs = mealPrices(pick.budget)
  if (!costs.length) return 'price_unknown'
  if (Number.isFinite(rules.max) && /起|以上|≥/.test(pick.budget)) return 'price_open'
  if (Math.min(...costs) < rules.min || Math.max(...costs) > rules.max) return 'price_range'
  return null
}

export function allowed(pick, rules) {
  return !rejection(pick, rules)
}

const cuisine = {
  川菜: /川菜|麻辣|宫保|水煮|麻婆/,
  粤菜: /粤菜|广式|白切|肠粉|烧腊/,
  日料: /日料|日式|寿司|刺身/,
  韩料: /韩料|韩式|泡菜/,
  西餐: /牛排|意面|披萨|汉堡/
}
function affinity(dish, m) {
  const hits = (m.cuisines || []).some((x) => dish.includes(x) || cuisine[x]?.test(dish))
  const spicy = /辣|剁椒|红油/.test(dish)
  return (hits ? 3 : 0) + (spicy ? (Number(m.spicy) > 0 ? 1 : -4) : 0)
}
function foodPreference(dish, prefer) {
  const matches = (text) =>
    typeof text === 'string' && text.split(/[、，,。；;\s]+/).some((word) => word && dish.includes(word))
  return (matches(prefer.favorites) ? 5 : 0) - (matches(prefer.dislikes) ? 6 : 0)
}

export function matchLabels(pick, payload) {
  const labels = []
  const dish = pick.dish
  if (foodPreference(dish, payload.profile?.prefer || {}) > 0) labels.push('符合你的喜好')
  const memory = payload.memory?.find((m) => m.weight > 0 && dish.includes(m.name))
  if (memory) labels.push('口味记忆 · ' + memory.name)
  const rules = constraints(payload)
  if ((rules.min || Number.isFinite(rules.max)) && allowed(pick, rules)) labels.push('符合预算')
  return labels
}

export function rank(picks, p) {
  const members = p.members || []
  const hint = p.refineHint || ''
  const light = /清淡/.test(hint)
  function score(x) {
    if (/便宜|省钱|低价/.test(hint)) return -upperPrice(x.budget)
    const healthy = /青菜|蔬|西兰花|沙拉|清蒸|杂粮/.test(x.dish) || x.key === 'balanced'
    const lightBonus = light ? lightScore(x.dish) : 0
    const healthBonus = (/健康|healthier/.test(hint) ? 10 : 0) * Number(healthy)
    const group = members.map((m) => affinity(x.dish, m))
    // Maximize the worst member's utility, with mean utility as tie breaker.
    if (group.length) {
      const mean = group.reduce((a, b) => a + b, 0) / group.length
      const preference = members.reduce((s, m) => s + foodPreference(x.dish, m), 0) / group.length
      return Math.min(...group) * 20 + healthBonus / 10 + lightBonus / 5 + mean + preference
    }
    const memory = (p.memory || []).reduce((s, m) => s + (x.dish.includes(m.name) ? m.weight : 0), 0)
    const wanted = [p.todayContext?.crave, p.todayContext?.personalNote, ...(p.turns || []), hint]
      .filter(Boolean)
      .flatMap((t) => [...t.matchAll(/(?:想吃|来点|喜欢)([^，。\s]{1,10})/g)].map((m) => m[1]))
    const match = wanted.some((w) => x.dish.includes(w)) ? 5 : 0
    const prefer = p.profile?.prefer || {}
    const taste = match + affinity(x.dish, prefer) + memory
    const bonus = Number(x.key === 'crave') + foodPreference(x.dish, prefer)
    const recent = p.recentDiary?.some((d) => d.items?.some((i) => i.name === x.dish))
    return lightBonus + healthBonus + taste + bonus - (recent ? 2 : 0)
  }
  return [...picks].sort((a, b) => score(b) - score(a))
}

export function select(picks, p, onReject) {
  const rules = constraints(p)
  const seen = new Set()
  const valid = []
  for (const x of picks) {
    const code = rejection(x, rules) || (seen.has(x.dish) ? 'duplicate' : null)
    if (code) {
      onReject?.(code)
      continue
    }
    seen.add(x.dish)
    const pick = { ...x }
    if (pick.swaps) pick.swaps = pick.swaps.filter((s) => safeText(s, rules))
    valid.push(pick)
  }
  const ranked = rank(valid, p)
  if (ranked.length <= 3 || /便宜|低价|省钱/.test(p.refineHint || '')) return ranked
  // Prefer distinct staples among close choices without losing the top match.
  const chosen = [ranked.shift()]
  const family = (x) => x.dish.match(/饭|面|粉|粥|火锅|沙拉/)?.[0]
  while (chosen.length < 3) {
    const i = ranked.slice(0, 3).findIndex((x) => !family(x) || !chosen.some((y) => family(y) === family(x)))
    chosen.push(...ranked.splice(Math.max(i, 0), 1))
  }
  return chosen.concat(ranked)
}

export function notice(p, count) {
  if (!count) return '暂时没有符合条件的方案。请核对预算、忌口或补充配料信息。'
  return constraints(p).caution ? '配料和交叉接触风险无法完全核实，请在食用前确认原料与制作方式。' : ''
}

// Small offline fallback, never presented as verified restaurant inventory.
const ideas = [
  ['番茄炒蛋配米饭', 15, '鸡蛋'],
  ['青菜豆腐汤配米饭', 18, '大豆'],
  ['杂粮粥配蒸南瓜', 12],
  ['香菇青菜面', 16, '麸质'],
  ['西兰花鸡肉饭', 24],
  ['番茄牛肉面', 28, '麸质'],
  ['时蔬豆腐煲', 22, '大豆'],
  ['清蒸鱼配米饭', 38, '鱼'],
  ['清汤蔬菜火锅', 55],
  ['牛肉菌菇锅', 68]
]
export function localResult(action, p) {
  if (action === 'recommend' || action === 'party') {
    if (p.photo?.kind === 'fridge') {
      const ingredients = p.photo.items.map((x) => x.name).filter((name) => safeText(name, constraints(p)))
      return {
        picks: [],
        notice: ingredients.length
          ? '暂时无法生成做法。已确认的食材有' + ingredients.join('、') + '，请稍后重试。'
          : '没有可用的食材，请重新核对。'
      }
    }
    const rows =
      p.photo?.kind === 'menu'
        ? menuRows(p.photo.items)
        : ideas.map(([dish, cost, a]) => ({
            dish,
            budget: '约' + cost + '元',
            allergens: a ? [a] : [],
            reason: '参考搭配，价格以实际为准。',
            time: '按实际情况',
            howto: '请根据食材和忌口确认做法。'
          }))
    const previous = new Set(p.previousPicks?.map((x) => x.dish))
    const picks = select(rows, p)
      .filter((x) => !previous.has(x.dish))
      .slice(0, 3)
      .map((x, i) => ({ ...x, key: String(i), title: '备选 ' + (i + 1) }))
    return {
      picks,
      notice: [
        p.photo?.kind === 'menu'
          ? '根据你确认的菜单筛选。'
          : '当前提供本地参考搭配，可能无法满足所有口味要求。',
        notice(p, picks.length)
      ].join(' ')
    }
  }
  if (action === 'chat') return { reply: '暂时无法回答，可以稍后再试。' }
  if (action === 'dailyNutrition') return nutrition(p.recentDiary)
  return { items: [] }
}

export function menuRows(items) {
  return items.map(({ name, portion }, i) => ({
    key: 'menu' + i,
    title: '菜单推荐',
    dish: name,
    budget: portion || '价格待确认',
    reason: '来自你确认的菜单，请向商家核实配料。',
    time: '到店确认',
    howto: '按菜单名称点单，确认配料和价格。'
  }))
}

export function nutrition(diary = []) {
  const recent = diary
    .slice(0, 3)
    .flatMap((d) => d.items || [])
    .map((x) => x.name)
    .join(' ')
  const items = []
  if (recent && !/菜|蔬|沙拉|西兰花/.test(recent))
    items.push({ name: '蔬菜', portion: '一份', why: '最近的记录中没有看到明显的蔬菜。' })
  if (recent && !/蛋|豆|鸡|鱼|肉|奶/.test(recent))
    items.push({ name: '蛋白质来源', portion: '一份', why: '近期记录中较少看到常见蛋白质来源。' })
  return {
    items,
    summary: recent ? '仅根据近期菜名估计，请结合实际份量调整。' : '记录一餐后再看看饮食建议。'
  }
}
