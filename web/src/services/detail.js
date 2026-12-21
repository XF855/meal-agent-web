import { constraints, select, upperPrice, menuRows, lightScore } from '../../shared/decision.js'

export function questions(pick, context) {
  const dish = pick.dish || ''
  const restaurant = context.photo?.kind !== 'fridge' && context.todayContext?.scene === '餐厅'
  const options = []
  if (restaurant && pick.placeId && context.photo?.kind !== 'menu') {
    options.push(['换一家店', '换一家店'])
  }
  if (context.photo?.kind !== 'menu') {
    if (/面条|米粉|拉面|拌面|汤面|炒面|面$/.test(dish))
      options.push(['换成米饭', '主食换成米饭，有什么搭配？'])
    else if (/饭/.test(dish)) options.push(['换成面食', '主食换成面食，有什么搭配？'])
    else options.push(['换道菜', '用其他菜替换这道菜，有什么推荐？'])
  }
  if (!context.filters?.light) options.push(['清淡一点', '想吃得清淡一点，有什么替代方案？'])
  if (
    !context.filters?.light &&
    context.profile?.prefer?.spicy > 0 &&
    !constraints(context).avoid.includes('辣') &&
    context.photo?.kind !== 'menu'
  ) {
    options.push(['更辣一点', '我想更辣一点。'])
  }
  options.push(['更便宜', '有没有更便宜的？'])
  options.push([restaurant ? '如何点单' : '查看做法', restaurant ? '这道菜如何点单？' : '这个菜怎么做？'])
  return options
}

export function alternatives(cards, current, payload) {
  const menu = payload.photo?.kind === 'menu'
  const cheaper = payload.userText.includes('便宜')
  const price = upperPrice(current.budget)
  const rows = menu ? menuRows(payload.photo.items) : cards
  return select(rows, payload)
    .filter((x) => {
      if (x.dish === current.dish) return false
      if (payload.userText === '换一家店' && (!x.placeId || x.placeId === current.placeId)) return false
      if (payload.userText.includes('换成米饭') && !/饭/.test(x.dish)) return false
      if (payload.userText.includes('换成面食') && !/面|饺|馄饨|馒头|包子/.test(x.dish)) return false
      if (cheaper && !(Number.isFinite(price) && upperPrice(x.budget) < price)) return false
      if (payload.userText.includes('清淡') && lightScore(x.dish) <= 0) return false
      if (
        payload.photo?.kind === 'fridge' &&
        !payload.photo.items.some((i) => [x.dish, x.howto].join(' ').includes(i.name))
      )
        return false
      return true
    })
    .slice(0, 3)
}
