// localStorage 封装：画像、日记、今日状态、上次推荐
const K_PROFILE = 'meal_profile'
const K_DIARY = 'meal_diary'
const K_TODAY = 'meal_today_ctx'
const K_LAST_RECO = 'meal_last_reco'
const K_PENDING = 'meal_pending' // 页面间临时数据（识别结果、当前选中的推荐卡）

function readJSON(key, fallback) {
  try {
    const v = localStorage.getItem(key)
    return v ? JSON.parse(v) : fallback
  } catch (e) {
    return fallback
  }
}
function writeJSON(key, val) {
  if (key === K_TODAY) localStorage.removeItem(K_LAST_RECO)
  if ([K_PROFILE, K_DIARY].includes(key)) {
    localStorage.removeItem(K_LAST_RECO)
    localStorage.removeItem(K_NUTRITION)
    setPending('pick', null)
  }
  try {
    localStorage.setItem(key, JSON.stringify(val))
    return true
  } catch {
    return false
  }
}

export function getProfile() {
  return readJSON(K_PROFILE, null)
}
export function setProfile(p) {
  writeJSON(K_PROFILE, p)
}

// Keep a single record per selection. Only eaten meals reach nutrition and memory.
function records() {
  return readJSON(K_DIARY, [])
}
const pendingMeal = (d) => d.awaitingFeedback && !d.confirmed && !d.feedback
export function getDiary() {
  return records().filter((d) => !pendingMeal(d))
}
export function mealPlans() {
  return records().filter(pendingMeal)
}
export const reminderDelay = 30 * 60 * 1000

export function resolvePlan(id, action, feedback) {
  const plan = mealPlans().find((d) => d.id === id)
  if (!plan) return false
  if (action === 'later') return updateDiary(id, { remindAt: Date.now() + reminderDelay })
  if (action === 'skip') return deleteDiary(id)
  if (action !== 'ate' || ![1, 2, 3, 4, 5].includes(feedback?.score)) return false
  return updateDiary(id, { confirmed: true, awaitingFeedback: false, feedback })
}

export function appendDiary(entry) {
  const list = records()
  list.unshift(Object.assign({ id: Date.now(), createdAt: Date.now() }, entry))
  return writeJSON(K_DIARY, list)
}
export function updateDiary(id, patch) {
  const list = records().map((x) => (x.id === id ? Object.assign({}, x, patch) : x))
  return writeJSON(K_DIARY, list)
}
export function deleteDiary(id) {
  const list = records().filter((x) => x.id !== id)
  return writeJSON(K_DIARY, list)
}

export function getTodayContext() {
  const ctx = readJSON(K_TODAY, null)
  return new Date(ctx?.savedAt).toDateString() === new Date().toDateString() ? ctx : null
}
export function setTodayContext(ctx) {
  writeJSON(K_TODAY, { ...ctx, savedAt: Date.now() })
}

export function getLastReco() {
  const last = readJSON(K_LAST_RECO, null)
  return last?.version === 2 && Date.now() - last.at < 1800000 ? last : null
}
export function setLastReco(r) {
  writeJSON(K_LAST_RECO, r)
}

const K_NUTRITION = 'meal_nutrition'
export function getCachedNutrition() {
  const n = readJSON(K_NUTRITION, null)
  return n?.date === new Date().toDateString() ? n.data : null
}
export function setCachedNutrition(n) {
  writeJSON(K_NUTRITION, { date: new Date().toDateString(), data: n })
}

export function getPending(key) {
  const p = readJSON(K_PENDING, {})
  return p[key]
}
export function setPending(key, val) {
  const p = readJSON(K_PENDING, {})
  p[key] = val
  writeJSON(K_PENDING, p)
}

export function clearAll() {
  sessionStorage.removeItem('meal_photo')
  sessionStorage.removeItem('meal_force_refresh')
  ;[K_PROFILE, K_DIARY, K_TODAY, K_LAST_RECO, K_PENDING, K_LOCATION, K_MEMORY, K_NUTRITION].forEach((k) =>
    localStorage.removeItem(k)
  )
}

// —— 地理位置（用于附近餐厅推荐） ——
const K_LOCATION = 'meal_location'
const LOCATION_MAX_AGE_MS = 30 * 60 * 1000 // 30 分钟

export function getSavedLocation() {
  const l = readJSON(K_LOCATION, null)
  if (!l || !l.lat || !l.lng) return null
  if (Date.now() - (l.savedAt || 0) > LOCATION_MAX_AGE_MS) return null
  return l
}
export function saveLocation(loc) {
  writeJSON(K_LOCATION, Object.assign({ savedAt: Date.now() }, loc))
}
export function clearLocation() {
  localStorage.removeItem(K_LOCATION)
}
// 请求浏览器定位，返回 Promise<{lat,lng,accuracy}|null>
export function requestGeolocation(timeoutMs) {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null)
    const t = setTimeout(() => resolve(null), timeoutMs || 8000)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        clearTimeout(t)
        const loc = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy
        }
        saveLocation(loc)
        resolve(loc)
      },
      () => {
        clearTimeout(t)
        resolve(null)
      },
      { enableHighAccuracy: false, maximumAge: 5 * 60 * 1000, timeout: timeoutMs || 8000 }
    )
  })
}

// 收集最近使用过的外卖店铺，供推荐参考
export function getDeliveryStores(limit) {
  const map = {}
  getDiary().forEach((d) => {
    const s = (d.deliveryStore || '').trim()
    if (!s) return
    if (!map[s]) map[s] = { name: s, count: 0, last: 0, dishes: [] }
    map[s].count += 1
    map[s].last = Math.max(map[s].last, d.createdAt || 0)
    ;(d.items || []).forEach((it) => {
      if (it && it.name && !map[s].dishes.includes(it.name)) map[s].dishes.push(it.name)
    })
  })
  const arr = Object.values(map).sort((a, b) => b.count - a.count || b.last - a.last)
  return typeof limit === 'number' ? arr.slice(0, limit) : arr
}

// 画像导出为分享文本（Base64 JSON）
export function exportProfileText() {
  const payload = {
    v: 1,
    exportedAt: Date.now(),
    profile: getProfile()
  }
  const json = JSON.stringify(payload)
  // 使用 URL 安全 base64，方便通过短信/微信复制
  return btoa(unescape(encodeURIComponent(json)))
}

// 解码分享文本 → 画像对象；失败返回 null
export function decodeProfileText(text) {
  if (!text) return null
  const s = String(text).trim()
  const body = s.startsWith('MEAL1:') ? s.slice(6) : s
  try {
    const json = decodeURIComponent(escape(atob(body)))
    const obj = JSON.parse(json)
    if (obj && obj.profile) return obj.profile
    if (obj && obj.basic) return obj // 兼容直接粘 JSON
  } catch (e) {
    try {
      const obj = JSON.parse(s)
      if (obj && (obj.basic || obj.prefer)) return obj
    } catch (e2) {}
  }
  return null
}

// 覆盖式导入本机画像
export function importProfile(profile) {
  if (!profile) return false
  saveMemory({ enabled: false, edits: [] })
  setProfile(Object.assign({}, profile, { onboarded: true }))
  return true
}

export function deriveAgeMode(profile) {
  const by = (profile && profile.basic && profile.basic.birthYear) || (profile && profile.birthYear)
  if (!by) return 'adult'
  const age = new Date().getFullYear() - Number(by)
  if (age >= 10 && age <= 17) return 'growth'
  if (age >= 60) return 'senior'
  return 'adult'
}

const K_MEMORY = 'meal_preferences'
export function memorySettings() {
  return readJSON(K_MEMORY, { enabled: true, edits: [] })
}
export function saveMemory(settings) {
  writeJSON(K_MEMORY, settings)
  setLastReco(null)
}
export function setPreference(name, weight) {
  const settings = memorySettings()
  settings.edits = [{ name, weight }, ...settings.edits.filter((x) => x.name !== name)]
  saveMemory(settings)
}

// Recompute from diary events so removing feedback removes its effect too.
export function preferences(diary = getDiary(), settings = memorySettings(), now = Date.now()) {
  const scores = new Map()
  if (settings.enabled)
    for (const d of diary) {
      const fb = d.feedback
      if (!Number.isFinite(fb?.score)) continue
      const age = Math.max(0, now - d.createdAt) / 86400000
      const score =
        ((fb.score - 3) / 2 + (fb.willAgain === '愿意' ? 0.5 : fb.willAgain === '不愿意' ? -1 : 0)) *
        2 ** (-age / 30)
      for (const item of d.items || []) {
        const name = item.name?.split(' · ').at(-1)?.trim()
        if (name) scores.set(name, (scores.get(name) || 0) + score)
      }
    }
  for (const { name, weight } of settings.edits) scores.set(name, weight)
  return Array.from(scores, ([name, weight]) => ({ name, weight: Math.round(weight * 10) / 10 }))
    .filter((m) => Math.abs(m.weight) >= 0.2)
    .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight))
}
