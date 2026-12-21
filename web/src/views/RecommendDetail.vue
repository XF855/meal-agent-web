<template>
  <div>
    <div class="card">
      <div class="pick-title">{{ pick.title }}</div>
      <div class="pick-dish">{{ pick.dish }}</div>
      <p class="pick-reason">{{ pick.reason }}</p>
      <p v-if="warning" class="subtitle">{{ warning }}</p>
      <a v-if="pick.mapsUrl" :href="pick.mapsUrl" target="_blank" class="maps-link">Google Maps 查看 →</a>

      <div class="section-label">预计</div>
      <div class="row">
        <span class="tag active">预算 {{ pick.budget }}</span>
        <span class="tag">用时 {{ pick.time }}</span>
      </div>

      <div v-if="pick.allergens && pick.allergens.length">
        <div class="section-label">过敏原提示</div>
        <div class="row">
          <span v-for="a in pick.allergens" :key="a" class="tag">{{ a }}</span>
        </div>
      </div>

      <div v-if="pick.swaps && pick.swaps.length">
        <div class="section-label">可替换</div>
        <div class="row">
          <span v-for="s in pick.swaps" :key="s" class="tag">{{ s }}</span>
        </div>
      </div>

      <div class="section-label">做法 / 点单方式</div>
      <p class="pick-reason">{{ pick.howto }}</p>
    </div>

    <div class="card">
      <div class="section-label">继续追问</div>
      <div class="row">
        <button v-for="[label, question] in options" :key="label" class="tag" :disabled="loadingReply"
                @click="quickAsk(question)">{{ label }}</button>
      </div>
      <div v-if="loadingReply" class="loading">{{ loadingDots }}</div>
      <div v-if="replyData" class="reply">
        <!-- 纯文本回复 -->
        <div v-if="replyData.reply" class="reply-text">{{ replyData.reply }}</div>

        <!-- 结构化卡片追问结果 -->
        <template v-if="replyData.cards && replyData.cards.length">
          <div v-for="c in replyData.cards" :key="c.title + c.dish" class="mini-card">
            <div class="mini-title">{{ c.title }}</div>
            <div class="mini-dish">{{ c.dish }}</div>
            <div class="mini-reason" v-if="c.reason">{{ c.reason }}</div>
            <button class="tag" @click="choose(c)">改选这道 · {{ c.budget }}</button>
          </div>
        </template>

        <div v-if="replyData.note" class="reply-note">{{ replyData.note }}</div>
      </div>
    </div>

    <button v-if="pick.dish" class="btn-primary" :disabled="loadingReply || saving" @click="onPick">就吃这个 · {{ pick.dish }}</button>
    <button class="btn-ghost" @click="$router.back()">返回其他方案</button>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { questions, alternatives } from '../services/detail.js'
import * as agent from '../services/agent.js'
import { getPending, setPending, getLastReco, getProfile, getTodayContext, appendDiary } from '../services/store.js'

const router = useRouter()
const pick = ref({ allergens: [], swaps: [] })
const replyData = ref(null)
const last = getLastReco()
const warning = last?.info || (getProfile()?.basic?.allergies?.length ? '请在食用前核实配料和交叉接触风险。' : '')
const context = {
  filters: last?.filters, profile: getProfile(), todayContext: getTodayContext(), turns: last?.turns || [], photo: last?.photo
}
const followUps = []
const options = computed(() => questions(pick.value, context))
const loadingReply = ref(false)
const loadingDots = ref('思考中')
let dotsTimer = null
onUnmounted(()=>clearInterval(dotsTimer))

onMounted(() => {
  pick.value = getPending('pick') || { allergens: [], swaps: [] }
})

async function quickAsk(q) {
  if (loadingReply.value) return
  if (/怎么做|如何点单/.test(q) && pick.value.howto) {
    replyData.value = { reply: pick.value.howto }
    return
  }
  const payload = {
    ...context, userText: q,
    turns: [...context.turns, ...followUps],
    history: [{ role: 'agent', text: [pick.value.dish, pick.value.budget].join(' ') }]
  }
  if (/便宜|清淡|换成|替换|换一家店/.test(q)) {
    const cards = alternatives(last?.picks || [], pick.value, payload)
    if (!cards.length && q === '换一家店') {
      replyData.value = { reply: '这批方案里没有其他已核实的店铺，可返回列表换一批。' }
      return
    }
    if (cards.length || context.photo?.kind === 'menu') {
      replyData.value = cards.length ? { cards } : { reply: '菜单里没有其他能确认符合要求的菜。' }
      return
    }
  }
  loadingReply.value = true
  replyData.value = null
  loadingDots.value = '思考中'
  let n = 0
  dotsTimer = setInterval(() => { n = (n + 1) % 4; loadingDots.value = '思考中' + '.'.repeat(n) }, 400)
  const r = await agent.chat(payload)
  clearInterval(dotsTimer)
  loadingReply.value = false
  const d = r.data || {}
  if (d.cards?.length || d.reply) followUps.push(q)
  const cards = d.cards?.length ? alternatives(d.cards, pick.value, payload) : []
  replyData.value = { reply: d.reply, note: d.note, cards }
  if (!cards.length && !d.reply && !d.note) replyData.value.reply = '没有找到符合条件的替代方案。'
}

function choose(card) {
  pick.value = card
  setPending('pick', card)
  replyData.value = null
  window.scrollTo(0, 0)
}

function guessMeal() {
  const h = new Date().getHours()
  if (h < 10) return '早餐'
  if (h < 14) return '午餐'
  if (h < 17) return '加餐'
  if (h < 21) return '晚餐'
  return '夜宵'
}

const saving = ref(false)
function onPick() {
  if (!pick.value.dish || saving.value) return
  saving.value = true
  const saved = appendDiary({
    items: [{ name: pick.value.dish, portion: '一份', method: '推荐执行' }],
    pick: pick.value, meal: last?.situation?.meal || guessMeal(),
    situation: last?.situation,
    confirmed: false, awaitingFeedback: true
  })
  if (!saved) {
    saving.value = false
    return alert('保存失败，请检查浏览器存储空间。')
  }
  router.replace('/today')
}
</script>

<style scoped>
.pick-title {
  color: #c46a3a; font-size: 12px;
  font-weight: 400; letter-spacing: 0.1em;
  text-transform: uppercase; margin-bottom: 12px;
}
.pick-dish {
  font-size: 26px; font-weight: 300; color: #2a1e17;
  letter-spacing: -0.01em; line-height: 1.3;
  margin-bottom: 16px;
}
.pick-reason { color: #5a4a3f; font-size: 14px; line-height: 1.7; margin: 0; }
.reply {
  margin-top: 16px;
}
.reply-text {
  padding: 14px 16px;
  background: #f3ecdf; border-radius: 12px;
  color: #2a1e17; font-size: 14px; line-height: 1.7;
  margin-bottom: 14px;
}
.mini-card {
  padding: 14px 0;
  border-bottom: 1px solid rgba(74,52,40,0.08);
}
.mini-card:last-of-type { border-bottom: none; }
.mini-title {
  color: #c46a3a; font-size: 11px;
  letter-spacing: 0.1em;
  text-transform: uppercase; margin-bottom: 4px;
}
.mini-dish {
  font-size: 16px; font-weight: 400; color: #2a1e17;
  line-height: 1.4; margin-bottom: 4px;
}
.mini-reason { color: #5a4a3f; font-size: 13px; line-height: 1.6; }
.reply-note {
  margin-top: 12px; padding-top: 12px;
  border-top: 1px solid rgba(74,52,40,0.08);
  color: #a89684; font-size: 13px;
  line-height: 1.6; font-style: italic;
}
.loading {
  margin-top: 16px; padding: 14px 16px;
  background: #f3ecdf; border-radius: 12px;
  color: #a89684; font-size: 14px;
}
.maps-link {
  display: inline-block; margin-top: 12px;
  color: #4285F4; font-size: 13px; text-decoration: none;
  border-bottom: 1px solid rgba(66,133,244,0.3);
}
.maps-link:hover { color: #2a5bbf; border-color: rgba(42,91,191,0.5); }
</style>
