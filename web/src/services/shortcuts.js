import { computed, ref } from 'vue'
import { constraints, menuRows, select, lowerPrice } from '../../shared/decision.js'
import { matchesFilters } from '../../shared/filters.js'

const names = { light: '清淡做法', veg: '搭配蔬菜', quick: '15 分钟内做好' }

export function suggestions(picks, context = {}, filters = {}) {
  if (!picks.length) return []
  const options = []
  const menu = context.photo?.kind === 'menu'
  const rules = constraints({ ...context, filters })
  const cheapest = Math.min(...picks.map((x) => lowerPrice(x.budget)))
  const cap = Math.max(rules.min, Math.floor(cheapest * 0.9))
  function offer(key, value, title) {
    if (
      menu &&
      !select(menuRows(context.photo.items), { ...context, filters: { ...filters, [key]: value } }).length
    )
      return
    options.push({ key, value, title })
  }
  function style(key, title) {
    if (!filters[key] && picks.some((pick) => !matchesFilters(pick, { [key]: true }))) offer(key, true, title)
  }
  style('light', '🥗 吃得清淡点')
  if (cap > 0 && cap < cheapest && cap <= rules.max) {
    offer('cap', cap, '💰 便宜一点 · ' + (context.party ? '人均 ' : '') + cap + ' 元内')
  }
  if (
    !menu &&
    !context.party &&
    (context.todayContext?.scene === '在家做' || context.photo?.kind === 'fridge')
  ) {
    style('quick', '⏱ 15 分钟内做好')
  }
  style('veg', '🥬 加点蔬菜')
  return options.slice(0, 2)
}

export function useShortcuts(picks) {
  const filters = ref({})
  const context = ref({})
  const options = computed(() => suggestions(picks.value, context.value, filters.value))
  const active = computed(() =>
    Object.entries(filters.value).map(([key, value]) => ({
      key,
      title: key === 'cap' ? (context.value.party ? '人均 ' : '') + value + ' 元内' : names[key]
    }))
  )
  function adjust(change) {
    if (change.value) filters.value[change.key] = change.value
    else delete filters.value[change.key]
  }
  function fromText(text) {
    const key = { 吃得清淡点: 'light', 便宜一点: 'cap', 加点蔬菜: 'veg', '15 分钟内做好': 'quick' }[text]
    return options.value.find((option) => option.key === key)
  }
  return { filters, context, options, active, adjust, fromText }
}

// Keep the original choices for undo, without expanding model output.
export function updatePool(pool, picks, payload) {
  if (payload.refineHint !== '调整条件' && !Object.keys(payload.filters || {}).length) return picks
  return [...new Map([...pool, ...picks].map((x) => [x.dish, x])).values()].slice(-12)
}
