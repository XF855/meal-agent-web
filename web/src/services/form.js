import { computed, ref } from 'vue'

export function addTerms(list, input) {
  for (const term of input.split(/[、，,;；\n]/).map((x) => x.trim())) {
    if (term && !list.includes(term)) list.push(term)
  }
}

export function budgetError(min, max) {
  if ([min, max].some((x) => x !== '' && (!Number.isFinite(+x) || +x < 0))) return '预算请填写非负金额'
  if (max !== '' && +max === 0) return '预算上限需大于 0 元'
  if (min !== '' && max !== '' && +min > +max) return '预算下限不能高于上限'
  return ''
}

export function useBudget() {
  const budgetMode = ref('preset')
  const budgetMin = ref('')
  const budgetMax = ref('')
  const errorNode = ref(null)
  const error = computed(() =>
    budgetMode.value === 'custom' ? budgetError(budgetMin.value, budgetMax.value) : ''
  )
  function validBudget() {
    if (error.value) errorNode.value?.scrollIntoView({ block: 'center' })
    return !error.value
  }
  return { budgetMode, budgetMin, budgetMax, error, errorNode, validBudget }
}
