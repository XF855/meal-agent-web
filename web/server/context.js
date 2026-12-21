import { filterInstructions } from '../shared/filters.js'

export function slimRecommendPayload(p) {
  const out = {}
  const required = filterInstructions(p.filters)
  if (required.length) out.required = required
  if (p.profile) {
    const b = p.profile.basic || {}
    const pr = p.profile.prefer || {}
    out.profile = {
      basic: {
        birthYear: b.birthYear,
        diet: b.diet,
        allergies: b.allergies || [],
        taboos: b.taboos || [],
        healthPrefs: b.healthPrefs || []
      },
      prefer: {
        cuisines: pr.cuisines || [],
        spicy: pr.spicy,
        favorites: pr.favorites,
        dislikes: pr.dislikes
      }
    }
  }
  if (p.todayContext) {
    const t = p.todayContext
    out.todayContext = {
      hunger: t.hunger,
      mood: t.mood,
      time: t.time,
      scene: t.scene,
      crave: t.crave,
      personalNote: t.personalNote,
      usualBudget: t.budget ? undefined : t.usualBudget,
      budget: t.budget
    }
  }
  if (Array.isArray(p.recentDiary)) {
    out.recentDiary = p.recentDiary.slice(0, 3).map((d) => ({
      meal: d.meal,
      items: (d.items || []).map((i) => ({ name: i.name, portion: i.portion })),
      deliveryStore: d.deliveryStore,
      feedback: d.feedback ? { score: d.feedback.score, feel: d.feedback.feel } : undefined
    }))
  }
  if (Array.isArray(p.recentStores)) {
    out.recentStores = p.recentStores.slice(0, 3).map((s) => ({
      name: s.name,
      count: s.count,
      dishes: (s.dishes || []).slice(0, 3)
    }))
  }
  if (p.ageMode) out.ageMode = p.ageMode
  if (p.refineHint) out.refineHint = p.refineHint
  if (p.seed != null) out.seed = p.seed
  if (Array.isArray(p.previousPicks)) {
    out.previousPicks = p.previousPicks.slice(0, 3).map((x) => ({ key: x.key, dish: x.dish }))
  }
  return out
}
