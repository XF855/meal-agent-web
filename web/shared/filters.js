// Conservative matching: require evidence in the dish name, not marketing text.
export function lightScore(dish) {
  if (/炸|辣|红油|干锅|重口|烧烤|油煎|香锅|水煮鱼|红烧|干煸|烤肉/.test(dish)) return -10
  return /清淡|清蒸|清炒|清汤|白灼|水煮蛋|凉拌|沙拉|蒸蛋|粥|白切|清炖|清煮/.test(dish) ? 10 : 0
}

export function matchesFilters(pick, filters = {}) {
  const dish = pick.dish.split('·').at(-1)
  if (filters.light && lightScore(dish) <= 0) return false
  if (
    filters.veg &&
    !/蔬|青菜|白菜|菠菜|生菜|西兰花|油麦菜|菜心|芥蓝|黄瓜|番茄|西红柿|胡萝卜|茄子|南瓜|芹菜|空心菜|油菜|西葫芦|花菜|卷心菜/.test(
      dish
    )
  )
    return false
  if (filters.quick) {
    const time = String(pick.time || '').match(/^约?\s*(?:\d+\s*[-~至～–]\s*)?(\d+)\s*分钟(?:以内)?$/)
    if (!time || Number(time[1]) > 15 || Number(time[1]) === 0) return false
  }
  return true
}

export function filterInstructions(filters = {}) {
  return [
    filters.light && '只选清淡菜，菜名写明清蒸、白灼、清汤等做法，排除辛辣油炸',
    filters.veg && '菜名明确包含蔬菜，如青菜、菠菜、西兰花或番茄',
    filters.quick && '总用时最多15分钟，time写成N分钟',
    Number.isFinite(filters.cap) && '每人整餐价格不超过' + filters.cap + '元，保留原预算下限'
  ].filter(Boolean)
}
