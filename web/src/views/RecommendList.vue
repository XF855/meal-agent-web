<template>
  <div>
    <p class="subtitle" v-if="loading">正在结合你的口味和今天的安排挑选…</p>
    <p class="places-note" v-else-if="nearbyUsed > 0">
      · 结合了附近 {{ nearbyUsed }} 家好评餐厅
    </p>

    <p ref="status" role="status" v-if="!loading && message" class="subtitle">{{ message }}</p>
    <div v-if="!loading && active.length" class="row">
      <button v-for="item in active" :key="item.key" class="tag active"
              :aria-label="'取消' + item.title" @click="load('调整条件', item)">{{ item.title }} ×</button>
    </div>
    <div class="row" v-if="!loading && clarify==='location'">
      <button class="tag" @click="load('使用当前位置')">使用当前位置</button>
      <button class="tag" @click="load('只推荐菜品')">只推荐菜品</button>
    </div>
    <div v-for="(p, idx) in loading ? [] : picks" :key="p.dish" class="card pick-card" @click="goDetail(idx)">
      <div class="pick-title">{{ p.title }}</div>
      <div class="pick-dish">{{ p.dish }}</div>
      <div class="row">
        <span class="tag active">{{ p.budget }}</span>
        <span class="tag">{{ p.time }}</span>
        <span v-for="label in labels[p.dish]" :key="label" class="tag">{{ label }}</span>
        <span v-for="a in (p.allergens || [])" :key="a" class="tag danger-tag">含 {{ a }}</span>
      </div>
      <p class="pick-reason">{{ p.reason }}</p>
      <a v-if="p.mapsUrl" :href="p.mapsUrl" target="_blank" class="maps-link" @click.stop>Google Maps 查看 →</a>
    </div>

    <div v-if="!loading" class="card refine">
      <button v-if="!picks.length" class="btn-ghost slim" @click="$router.push('/today')">返回今日，修改条件</button>
      <div class="q-title" v-if="clarify==='budget'">在下方输入新的预算</div>
      <div v-else-if="!clarify">
      <div class="q-title">想调整一下？</div>
      <button v-for="option in options" :key="option.key" class="btn-ghost slim"
              @click="load('调整条件', option)">{{ option.title }}</button>
      <button class="btn-ghost slim" @click="load('换一批')">↻ 换一批</button>
      </div>
      <div class="refine-input-row">
        <input
          v-model="refineText"
          class="refine-input"
          placeholder="输入更多需求，回车发送…"
          maxlength="200"
          @keyup.enter="submitRefineText"
        />
        <button class="btn-send" @click="submitRefineText">发送</button>
      </div>
    </div>

  </div>
</template>

<script setup>
import { matchLabels } from '../../shared/decision.js'
import { useShortcuts, updatePool } from '../services/shortcuts.js'
import { useRefinement, retainPrevious } from '../services/refinement.js'
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import {situation,patterns,contextualMemory,usualBudget} from '../services/patterns.js'
import * as agent from '../services/agent.js'
import {
  getProfile, preferences, memorySettings, setPreference, getTodayContext, getDiary, setPending,
  setLastReco, getLastReco, deriveAgeMode, getDeliveryStores,
  getSavedLocation, requestGeolocation
} from '../services/store.js'

const router = useRouter()
const picks = ref([])
const loading = ref(false)
const nearbyUsed = ref(0)
const refineText = ref('')

const clarify = ref('')
const labels = ref({})
const message = ref('')
const { status, feedback } = useRefinement()
const { filters, context, options, active, adjust, fromText } = useShortcuts(picks)
let session = {pool:[],turns:[]}
async function load(hint, change) {
  if (loading.value) return
  if (change) adjust(change)
  loading.value = true
  const profile = getProfile()
  const todayContext = getTodayContext() || {}
  const refineHint = hint === null && session.pool.length ? '换一批' : hint
  const remember = hint?.match(/^以后(少推荐|多推荐)(.{1,30})$/)
  if (remember) setPreference(remember[2],remember[1]==='多推荐'?3:-3)
  const diary = getDiary()
  const settings = memorySettings()
  if(session.photo?.kind==='fridge') todayContext.scene='在家做'
  if(hint==='使用当前位置'||session.turns.includes('使用当前位置'))todayContext.scene='餐厅'
  session.situation=situation(todayContext)
  if(!todayContext.budget)todayContext.usualBudget=usualBudget(diary,settings,session.situation)
  const memory = contextualMemory(preferences(diary,settings),patterns(diary,settings),session.situation)
  const payload = {
    filters: { ...filters.value },
    profile,todayContext,refineHint,turns:session.turns,photo:session.photo,
    memory:memory.slice(0,8),
    recentDiary:diary.slice(0,3).map(({items,meal,deliveryStore})=>({items,meal,deliveryStore})),
    ageMode:deriveAgeMode(profile),recentStores:getDeliveryStores(3),
    previousPicks:picks.value.map(({dish,key})=>({dish,key}))
  }
  context.value = { profile, todayContext, turns: session.turns, photo: session.photo }
  session.filters = payload.filters
  const local = agent.refine(session.pool,{...payload,memory},picks.value)
  let r = local
  if (!r) {
    if (!session.photo && todayContext.scene === '餐厅' && ![...session.turns,hint].includes('只推荐菜品')) payload.location = getSavedLocation() || await requestGeolocation()
    r = await agent.recommend(payload)
  }
  const retained = retainPrevious(r, picks.value, payload)
  if (!local && !retained) {
    nearbyUsed.value = r.meta?.nearbyPlacesCount || 0
    session.pool = updatePool(session.pool, r.data.picks || [], payload)
    session.origin = r.source
    if (r.data.picks?.length) session.info = r.data.notice
  }
  if (hint && !['调整条件','healthier','tastier','换一批','吃得清淡点','便宜一点'].includes(hint)) session.turns.push(hint)
  picks.value = r.data.picks || []
  labels.value = session.labels = Object.fromEntries(picks.value.map(x => [x.dish, matchLabels(x, payload)]))
  clarify.value = session.clarify = r.data.clarify || ''
  message.value = r.data.notice || ''
  if (local && !retained && picks.value.length && session.info && !change) message.value = session.info
  message.value = feedback(payload, picks.value) + message.value
  if (remember) message.value = '已更新口味记忆。' + message.value
  loading.value = false
  setLastReco({...session,version:2,picks:picks.value,nearbyUsed:nearbyUsed.value,message:message.value,at:Date.now()})
}

function goDetail(idx) {
  setPending('pick', picks.value[idx])
  router.push('/recommend/detail')
}

function submitRefineText() {
  const val = refineText.value.trim()
  if (!val) return
  refineText.value = ''
  const change = fromText(val)
  load(change ? '调整条件' : val, change)
}

onMounted(() => {
  if (picks.value.length) return
  const forceRefresh = sessionStorage.getItem('meal_force_refresh') === '1'
  if (forceRefresh) {
    sessionStorage.removeItem('meal_force_refresh')
    session.photo = JSON.parse(sessionStorage.getItem('meal_photo') || 'null')
    sessionStorage.removeItem('meal_photo')
    load(null)
    return
  }
  const last = getLastReco()
  if (last?.picks) {
    session = last
    filters.value = last.filters || {}
    context.value = { profile: getProfile(), todayContext: getTodayContext(), turns: last.turns, photo: last.photo }
    labels.value = last.labels || {}
    clarify.value = last.clarify || ''
    message.value = last.message || ''
    picks.value = last.picks
    nearbyUsed.value = last.nearbyUsed || 0
    loading.value = false
  } else {
    load(null)
  }
})
</script>

<style scoped>
.pick-card { cursor: pointer; padding: 32px 0; }
.pick-title {
  color: #c46a3a; font-size: 12px;
  font-weight: 400; letter-spacing: 0.1em;
  text-transform: uppercase; margin-bottom: 12px;
}
.pick-dish {
  font-size: 24px; font-weight: 300; color: #2a1e17;
  letter-spacing: -0.01em; line-height: 1.3;
  margin-bottom: 16px;
}
.pick-reason { color: #5a4a3f; font-size: 14px; line-height: 1.7; margin: 16px 0 0; }
.places-note {
  color: #a89684; font-size: 12px;
  letter-spacing: 0.06em; margin: 0 0 8px 0;
}
.danger-tag { border-color: rgba(160,74,58,0.2); color: #a04a3a; }
.maps-link {
  display: inline-block; margin-top: 12px;
  color: #4285F4; font-size: 13px; text-decoration: none;
  border-bottom: 1px solid rgba(66,133,244,0.3);
}
.maps-link:hover { color: #2a5bbf; border-color: rgba(42,91,191,0.5); }
.refine .q-title {
  font-size: 12px; color: #a89684;
  letter-spacing: 0.08em; text-transform: uppercase;
  margin-bottom: 16px; font-weight: 400;
}
.btn-ghost.slim { padding: 12px 0; font-size: 14px; }
.refine-input-row {
  display: flex; align-items: center; gap: 12px;
  margin-top: 16px; padding-top: 16px;
  border-top: 1px solid rgba(168,150,132,0.15);
}
.refine-input {
  flex: 1; padding: 10px 14px; font-size: 14px;
  border: 1px solid rgba(168,150,132,0.3); border-radius: 10px;
  background: rgba(245,241,238,0.6); color: #2a1e17;
  outline: none; font-family: inherit;
}
.refine-input::placeholder { color: #a89684; }
.refine-input:focus { border-color: #c46a3a; }
.btn-send {
  padding: 10px 20px; font-size: 13px; font-weight: 400;
  color: #fff; background: #c46a3a; border: none;
  border-radius: 10px; cursor: pointer; white-space: nowrap;
  font-family: inherit; letter-spacing: 0.04em;
}
.btn-send:hover { background: #a85530; }
</style>
