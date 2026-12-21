import { lightScore, upperPrice, select, notice } from '../../shared/decision.js'
import { nextTick, ref } from 'vue'

// Keep usable cards when a refresh is exhausted, rechecking newly edited party restrictions.
export function retainPrevious(result, previous, payload) {
  if (payload.refineHint !== '换一批' || result.data.clarify || result.data.picks?.length) return false
  const picks = select(previous, payload)
  if (!picks.length) return false
  result.data.picks = picks
  result.data.notice = '没有找到新的合适搭配，已保留原方案。' + notice(payload, picks.length)
  return true
}

export function useRefinement() {
  const status = ref(null)

  function feedback(payload, picks) {
    const hint = payload.refineHint
    if (!hint) return ''
    const direction = {
      tastier: '口味偏好',
      healthier: '健康偏好',
      吃得清淡点: '清淡口味',
      便宜一点: '价格从低到高'
    }[hint]
    nextTick(() => status.value?.scrollIntoView({ block: 'center' }))
    if (hint === '调整条件') {
      if (!picks.length) return '可点击条件旁的 × 撤销筛选。'
      return Object.keys(payload.filters || {}).length
        ? '找到 ' + picks.length + ' 个符合条件的方案。'
        : '已取消快捷筛选。'
    }
    if (!picks.length) return ''
    if (hint === '换一批')
      return picks.some((x) => !payload.previousPicks.some((y) => y.dish === x.dish))
        ? '已换一批，看看这些搭配。'
        : ''
    if (typeof direction !== 'string') return ''
    const previous = payload.previousPicks
    const unchanged = previous.length === picks.length && picks.every((x, i) => x.dish === previous[i].dish)
    if (hint === '便宜一点' && !Number.isFinite(upperPrice(picks[0].budget))) return '暂无可比较的价格。'
    if (hint === '吃得清淡点' && !picks.some((x) => lightScore(x.dish) > 0))
      return '这批菜里没有明显清淡的选项。'
    if (unchanged) {
      return `按${direction}筛选后，推荐顺序没有变化。可在下方补充具体要求。`
    }
    return `已按${direction}调整，首选「${picks[0].dish}」。`
  }

  return { status, feedback }
}
