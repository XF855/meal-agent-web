<template>
  <div>
    <h1 class="title">聚餐决定</h1>
    <p class="subtitle">加入所有参与者，Agent 会合并大家的口味、避开每个人的过敏和忌口。你的个人画像会自动纳入，无需重复填写。</p>

    <!-- 朋友列表 -->
    <div class="card" v-for="(m, idx) in members" :key="m.id">
      <div class="head">
        <div class="member-name">
          <input class="input inline" v-model="m.name" placeholder="参与者昵称"/>
        </div>
        <button class="act danger" @click="removeMember(idx)">删除</button>
      </div>

      <div class="section-label">这位朋友的画像</div>
      <div class="row">
        <span v-for="c in m.cuisines" :key="c" class="tag active" @click="removeTag(m, 'cuisines', c)">
          {{ c }} ×
        </span>
        <span v-for="c in cuisineOptions" :key="'ck-'+c"
              v-show="!m.cuisines.includes(c)"
              class="tag" @click="addTag(m, 'cuisines', c)">{{ c }}</span>
      </div>

      <div class="section-label">辣度</div>
      <div class="row">
        <span v-for="s in spicyOptions" :key="s.v" class="tag"
              :class="{active: m.spicy === s.v}" @click="m.spicy = s.v">{{ s.label }}</span>
      </div>

      <div class="section-label">过敏</div>
      <div class="row">
        <span v-for="a in m.allergies" :key="a" class="tag active danger-tag" @click="removeTag(m, 'allergies', a)">
          {{ a }} ×
        </span>
      </div>
      <div class="add-row">
        <input class="input" placeholder="例如：花生，回车添加" v-model="m._allergyDraft"
               @keyup.enter="pushDraft(m, 'allergies', '_allergyDraft')"/>
        <button class="add-btn" @click="pushDraft(m, 'allergies', '_allergyDraft')">添加</button>
      </div>

      <div class="section-label">忌口</div>
      <div class="row">
        <span v-for="a in m.taboos" :key="a" class="tag active" @click="removeTag(m, 'taboos', a)">
          {{ a }} ×
        </span>
      </div>
      <div class="add-row">
        <input class="input" placeholder="例如：不吃牛肉，回车添加" v-model="m._tabooDraft"
               @keyup.enter="pushDraft(m, 'taboos', '_tabooDraft')"/>
        <button class="add-btn" @click="pushDraft(m, 'taboos', '_tabooDraft')">添加</button>
      </div>

      <div class="section-label">导入朋友分享的画像文本</div>
      <div class="add-row">
        <input class="input" placeholder="粘贴导出的画像文本或直接粘 JSON" v-model="m._importDraft"/>
        <button class="add-btn" @click="importFor(m)">导入</button>
      </div>
    </div>

    <button class="btn-ghost" @click="addMember">＋ 加一位朋友</button>

    <div class="card">
      <div class="section-label">聚餐场景</div>
      <div class="row">
        <span v-for="o in [{v:'餐厅',l:'外卖/餐厅'},{v:'家里做',l:'家里做'}]" :key="o.v" class="tag"
              :class="{active: party.scene === o.v}" @click="party.scene = o.v">{{ o.l }}</span>
      </div>
      <div class="section-label">人均预算</div>
      <div class="row">
        <span v-for="o in budgetOptions" :key="o" class="tag"
              :class="{active: budgetMode === 'preset' && party.budget === o}"
              @click="setBudget(o)">{{ o }}</span>
        <span class="tag" :class="{active: budgetMode === 'custom'}" @click="budgetMode = 'custom'; saveBudgetCustom()">自定义</span>
      </div>
      <div v-if="budgetMode === 'custom'" class="budget-custom">
        <input class="input budget-num" type="number" placeholder="下限" v-model="budgetMin" min="0" step="0.01" @input="saveBudgetCustom"/>
        <span class="budget-dash">—</span>
        <input class="input budget-num" type="number" placeholder="上限" v-model="budgetMax" min="0" step="0.01" @input="saveBudgetCustom"/>
        <span class="budget-unit">元/人</span>
      </div>
      <p v-if="error" ref="errorNode" role="alert" class="subtitle">{{ error }}</p>
    </div>

    <button class="btn-primary" :disabled="running" @click="generate()">
      {{ running ? '正在生成…' : '生成聚餐方案' }}
    </button>

    <p ref="status" role="status" class="subtitle" v-if="message">{{ message }}</p>
    <div v-if="!running && active.length" class="row">
      <button v-for="item in active" :key="item.key" class="tag active"
              :aria-label="'取消' + item.title" @click="generate('调整条件', item)">{{ item.title }} ×</button>
    </div>
    <p class="places-note" v-if="nearbyUsed > 0">· 结合了附近 {{ nearbyUsed }} 家好评餐厅</p>

    <div v-for="(p, idx) in picks" :key="p.dish" class="card pick-card">
      <div class="pick-title">{{ p.title }}</div>
      <div class="pick-dish">{{ p.dish }}</div>
      <div class="row">
        <span class="tag active">{{ p.budget }}</span>
      </div>
      <p class="pick-reason">{{ p.reason }}</p>
      <p class="pick-notes" v-if="p.notes">备注：{{ p.notes }}</p>
      <a v-if="p.mapsUrl" :href="p.mapsUrl" target="_blank" class="maps-link" @click.stop>Google Maps 查看 →</a>
    </div>

    <div v-if="!running && (picks.length || active.length)" class="card refine">
      <div class="q-title">想调整一下？</div>
      <button v-for="option in options" :key="option.key" class="btn-ghost slim"
              @click="generate('调整条件', option)">{{ option.title }}</button>
      <button class="btn-ghost slim" @click="generate('换一批')">↻ 换一批</button>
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
import { useBudget, addTerms } from '../services/form.js'
import { useShortcuts, updatePool } from '../services/shortcuts.js'
import { useRefinement, retainPrevious } from '../services/refinement.js'
import { reactive, ref, onMounted } from 'vue'
import { getProfile, decodeProfileText, getSavedLocation, requestGeolocation } from '../services/store.js'
import { party as callParty, refine } from '../services/agent.js'

const cuisineOptions = ['川菜', '粤菜', '湘菜', '本帮菜', '杭帮菜', '西北', '东北', '日料', '韩料', '东南亚', '西餐', '快餐']
const spicyOptions = [
  { v: 0, label: '不吃辣' }, { v: 1, label: '微辣' },
  { v: 2, label: '中辣' }, { v: 3, label: '重辣' }
]

const members = ref([])
const party = reactive({ scene: '餐厅', budget: '40~80 元' })
const picks = ref([])
const message = ref('')
const { status, feedback } = useRefinement()
const { filters, context, options, active, adjust, fromText } = useShortcuts(picks)
let turns = []
const running = ref(false)
const nearbyUsed = ref(0)
const refineText = ref('')
const { budgetMode, budgetMin, budgetMax, error, errorNode, validBudget } = useBudget()
const budgetOptions = ['≤ 40 元', '40~80 元', '80~150 元', '≥ 150 元']

let meProfile = null
onMounted(() => {
  const my = getProfile() || {}
  meProfile = {
    name: '我', isMe: true,
    favorites: my.prefer?.favorites, dislikes: my.prefer?.dislikes,
    cuisines: (my.prefer && my.prefer.cuisines) || [],
    spicy: (my.prefer && my.prefer.spicy) != null ? my.prefer.spicy : null,
    diet: my.basic?.diet,
    allergies: (my.basic && my.basic.allergies) || [],
    taboos: (my.basic && my.basic.taboos) || [],
    healthPrefs: (my.basic && my.basic.healthPrefs) || []
  }
})

let idSeq = 0
function newMember(base) {
  return {
    id: ++idSeq,
    name: (base && base.name) || '',
    cuisines: (base && base.cuisines) || [],
    spicy: (base && 'spicy' in base) ? base.spicy : 1,
    allergies: (base && base.allergies) || [],
    taboos: (base && base.taboos) || [],
    healthPrefs: (base && base.healthPrefs) || [],
    _allergyDraft: '', _tabooDraft: '', _importDraft: ''
  }
}
function nextFriendName() {
  return '朋友 ' + (members.value.length + 1)
}

function setBudget(val) {
  budgetMode.value = 'preset'
  party.budget = val
}
function saveBudgetCustom() {
  if (error.value) return
  const min = String(budgetMin.value).trim()
  const max = String(budgetMax.value).trim()
  party.budget = (min && max) ? `${min}~${max} 元` : (min ? `≥ ${min} 元` : (max ? `≤ ${max} 元` : ''))
}
function addMember() { members.value.push(newMember({ name: nextFriendName() })) }
function removeMember(idx) { members.value.splice(idx, 1) }
function addTag(m, field, v) { addTerms(m[field], v) }
function removeTag(m, field, v) {
  const i = m[field].indexOf(v); if (i >= 0) m[field].splice(i, 1)
}
function pushDraft(m, field, key) {
  const v = (m[key] || '').trim(); if (!v) return
  addTerms(m[field], v)
  m[key] = ''
}
function importFor(m) {
  const p = decodeProfileText(m._importDraft || '')
  if (!p) { alert('无法识别画像文本'); return }
  const basic = p.basic || {}
  const prefer = p.prefer || {}
  m.cuisines = prefer.cuisines || []
  m.spicy = prefer.spicy != null ? prefer.spicy : 1
  m.diet = basic.diet
  m.allergies = basic.allergies || []
  m.taboos = basic.taboos || []
  m.healthPrefs = basic.healthPrefs || []
  m._importDraft = ''
  alert('已导入。核对信息后再生成方案。')
}

let pool = []
async function generate(refineHint, change) {
  if (running.value || !validBudget()) return
  for (const m of members.value) {
    pushDraft(m, 'allergies', '_allergyDraft')
    pushDraft(m, 'taboos', '_tabooDraft')
  }
  if (change) adjust(change)
  if (refineHint === undefined) {
    turns = []
    filters.value = {}
    pool = []
  }
  message.value = ''
  running.value = true
  const previous = refineHint === undefined ? [] : picks.value
  picks.value = []
  const allMembers = [meProfile, ...members.value.map(m => ({
    name: m.name || nextFriendName(),
    cuisines: m.cuisines, spicy: m.spicy,
    diet:m.diet, allergies: m.allergies, taboos: m.taboos,
    healthPrefs: m.healthPrefs
  }))]
  const payload = {
    filters: { ...filters.value },
    members: allMembers, turns,
    party: { ...party },
    refineHint,
    previousPicks: previous.map(({dish,key})=>({dish,key}))
  }
  context.value = { party, members: allMembers, turns }
  const local = refineHint && refine(pool,payload,previous)
  if (!local && party.scene === '餐厅') payload.location = getSavedLocation() || await requestGeolocation()
  const r = local || await callParty(payload)
  running.value = false
  if (r && r.ok) {
    const retained = retainPrevious(r, previous, payload)
    message.value = r.data.notice || ''
    if (refineHint && !['调整条件','healthier','tastier','换一批','吃得清淡点','便宜一点'].includes(refineHint)) turns.push(refineHint)
    picks.value = r.data.picks || []
    if (!local && !retained) pool = updatePool(pool, picks.value, payload)
    message.value = feedback(payload, picks.value) + message.value
    if (!local && !retained) nearbyUsed.value = r.meta?.nearbyPlacesCount || 0
  } else {
    alert('生成失败，请稍后再试')
  }
}

function submitRefineText() {
  const val = refineText.value.trim()
  if (!val) return
  refineText.value = ''
  const change = fromText(val)
  generate(change ? '调整条件' : val, change)
}
</script>

<style scoped>
.head { display: flex; align-items: center; margin-bottom: 10px; gap: 10px; }
.member-name { display: flex; align-items: center; gap: 10px; flex: 1; }
.input.inline { flex: 1; padding: 10px 12px; font-size: 15px; background: transparent; color: #2a1e17; }
.input.inline:focus { background: #f3ecdf; }
.act {
  background: transparent; border: 1px solid rgba(74,52,40,0.10);
  color: #5a4a3f; padding: 4px 12px; font-size: 12px;
  border-radius: 999px; cursor: pointer;
}
.act.danger { color: #a04a3a; border-color: rgba(160,74,58,0.2); }
.add-row { display: flex; gap: 8px; margin-top: 12px; }
.add-row .input { flex: 1; }
.add-btn {
  background: transparent; border: 1px solid rgba(74,52,40,0.10);
  color: #2a1e17; font-size: 13px;
  padding: 0 18px; border-radius: 999px; cursor: pointer;
}
.pick-card { padding: 32px 0; }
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
.pick-reason { color: #5a4a3f; font-size: 14px; line-height: 1.7; margin: 10px 0; }
.pick-notes { color: #a89684; font-size: 13px; margin: 10px 0 0; font-style: italic; }
.danger-tag { border-color: rgba(160,74,58,0.2); color: #a04a3a; }
.places-note {
  color: #a89684; font-size: 12px;
  letter-spacing: 0.06em; margin: 0 0 8px 0;
}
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
.budget-custom {
  display: flex; align-items: center; gap: 8px; margin-top: 12px;
}
.budget-num {
  width: 100px; text-align: center; -moz-appearance: textfield; appearance: textfield;
}
.budget-num::-webkit-outer-spin-button,
.budget-num::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
.budget-dash { color: #a89684; }
.budget-unit { color: #5a4a3f; font-size: 13px; }
</style>
