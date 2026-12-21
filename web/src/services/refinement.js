import { nextTick, ref } from 'vue'

export function useRefinement() {
  const status = ref(null)
  const retryHint = ref('')

  function feedback(payload, picks, local) {
    retryHint.value = ''
    const hint = payload.refineHint
    const direction = { tastier: '口味偏好', healthier: '健康偏好' }[hint]
    if (!['tastier', 'healthier'].includes(hint)) return ''
    nextTick(() => status.value?.scrollIntoView({ block: 'center' }))
    if (!picks.length) return ''
    const previous = payload.previousPicks
    const unchanged = previous.length === picks.length && picks.every((x, i) => x.dish === previous[i].dish)
    if (unchanged) {
      if (local && payload.photo?.kind !== 'menu') retryHint.value = hint
      return `按${direction}筛选后，推荐顺序没有变化。可在下方补充具体要求。`
    }
    return `已按${direction}调整，首选「${picks[0].dish}」。`
  }

  return { status, retryHint, feedback }
}
