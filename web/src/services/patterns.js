// Persist the situation at selection time, never a raw note, GPS or photo.
export function situation(ctx = {}, date = new Date()) {
  const h = date.getHours()
  return {
    day: [0, 6].includes(date.getDay()) ? '周末' : '工作日',
    meal: h < 10 ? '早餐' : h < 14 ? '午餐' : h < 17 ? '加餐' : h < 21 ? '晚餐' : '夜宵',
    scene: ctx.scene,
    mood: ctx.mood,
    budget: ctx.budget,
    activity: /健身后|刚健完身|训练后|运动后|刚跑完/.test(ctx.personalNote || '') ? '运动后' : undefined
  }
}

export function patterns(diary, settings, now = Date.now()) {
  if (!settings.enabled) return []
  const excluded = new Set(settings.edits.map((e) => e.name))
  const groups = new Map()
  for (const d of diary) {
    const s = d.situation
    if (!s || !d.feedback || !Number.isFinite(d.createdAt)) continue
    const decay = 2 ** (-Math.max(0, now - d.createdAt) / 86400000 / 30)
    const vote =
      d.feedback.willAgain === '不愿意' || d.feedback.score <= 2 ? -1 : d.feedback.score >= 4 ? 1 : 0
    if (!vote || decay < 0.1) continue
    const meal = d.meal || s.meal
    const contexts = [
      { day: s.day, meal },
      { scene: s.scene },
      { mood: s.mood !== '普通' ? s.mood : null },
      { activity: s.activity }
    ]
    const names = new Set((d.items || []).map((it) => it.name?.split(' · ').at(-1).trim()).filter(Boolean))
    for (const name of names) {
      if (excluded.has(name)) continue
      for (const when of contexts) {
        if (!Object.values(when).every(Boolean)) continue
        const key = JSON.stringify([name, when])
        const entry = groups.get(key) || { name, when, score: 0, total: 0, count: 0 }
        entry.score += vote * decay
        entry.total += decay
        entry.count++
        groups.set(key, entry)
      }
    }
  }
  // Require repeated, consistent evidence. Opposing recent votes can retire a rule.
  return [...groups.values()]
    .filter((x) => x.count >= 2 && x.total >= 1 && Math.abs(x.score) / x.total >= 0.6)
    .map(({ name, when, count, score }) => ({
      name,
      when,
      count,
      weight: Math.sign(score) * Math.min(3, Math.abs(score))
    }))
    .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight))
}

export function contextualMemory(general, learned, current) {
  // Discount a learned preference specific to another situation. Manual edits
  // never have a derived rule, so they keep their full strength.
  const specific = new Set(learned.map((x) => x.name))
  const result = new Map(
    general.map((x) => [
      x.name,
      specific.has(x.name) ? { ...x, weight: Math.max(-1, Math.min(1, x.weight)) } : x
    ])
  )
  const matched = new Set()
  for (const rule of learned) {
    if (matched.has(rule.name) || !Object.entries(rule.when).every(([k, v]) => current[k] === v)) continue
    matched.add(rule.name)
    // A matching situation outranks broad historical averages. Do not stack correlated rules.
    result.set(rule.name, {
      name: rule.name,
      weight: Math.round(rule.weight * 10) / 10,
      context: Object.values(rule.when).join('')
    })
  }
  return [...result.values()].sort(
    (a, b) => Number(!!b.context) - Number(!!a.context) || Math.abs(b.weight) - Math.abs(a.weight)
  )
}

// An explicitly selected budget band is a habit, never a spending estimate or a hard cap.
export function usualBudget(diary, settings, current, now = Date.now()) {
  if (!settings.enabled) return
  const counts = new Map()
  let total = 0
  for (const d of diary) {
    const s = d.situation
    if (
      !s?.budget ||
      s.day !== current.day ||
      d.meal !== current.meal ||
      !Number.isFinite(d.feedback?.score) ||
      d.feedback.score < 4 ||
      d.feedback.willAgain === '不愿意' ||
      now - d.createdAt > 60 * 86400000
    )
      continue
    counts.set(s.budget, (counts.get(s.budget) || 0) + 1)
    total++
  }
  const top = [...counts].sort((a, b) => b[1] - a[1])[0]
  if (top && top[1] >= 3 && top[1] / total >= 0.6) return top[0]
}
