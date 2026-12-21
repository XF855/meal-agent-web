import { localResult, menuRows, select, notice } from '../../shared/decision.js'

const pending = new Map()
async function invoke(action, payload) {
  const body = JSON.stringify({ action, payload })
  if (!pending.has(body)) {
    const task = fetch('/api/agent', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body
    })
      .then(async (res) => {
        if (!res.ok) throw Error()
        const result = await res.json()
        if (!result.ok) throw Error()
        return result
      })
      .catch(() => ({ ok: true, source: 'local', data: localResult(action, payload) }))
      .finally(() => pending.delete(body))
    pending.set(body, task)
  }
  return pending.get(body)
}
export const recognizeMeal = (payload) => invoke('recognizeMeal', payload)
export const chat = (payload) => invoke('chat', payload)
export const dailyNutrition = (payload) => invoke('dailyNutrition', payload)
export const party = (payload) => invoke('party', payload)
export const recommend = (payload) => invoke('recommend', payload)

export function refine(pool, p, previous = []) {
  const hint = p.refineHint || ''
  const menu = p.photo?.kind === 'menu'
  if (
    !menu &&
    !/^(以后(?:少|多)推荐.{1,30}|调整条件|吃得清淡点|healthier|tastier|更?便宜(一点)?|更健康(一点)?|更符合口味|(?:预算|人均)?\d+元?(?:以内|以下)?|(?:不要|不吃|去掉|不想吃)[^，。\s]{1,8}|换一批)$/.test(
      hint
    )
  )
    return
  if (!menu && !pool.length) return
  const candidates = menu ? menuRows(p.photo.items) : pool
  let valid = select(candidates, p)
  if (hint === '换一批') valid = valid.filter((x) => !previous.some((y) => y.dish === x.dish))
  // Ask for fresh candidates only when the reusable pool is exhausted.
  if (!valid.length && !menu) return
  const picks = valid.slice(0, 3)
  const message =
    !picks.length && menu && hint === '换一批' ? '菜单里没有其他符合条件的菜了。' : notice(p, picks.length)
  return { ok: true, source: 'local', data: { picks, notice: message } }
}
