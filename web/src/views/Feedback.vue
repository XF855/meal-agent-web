<template>
  <div>
    <h1 class="title">饭后反馈</h1>
    <p class="subtitle">{{ target ? target.items[0].name : "这条用餐计划已经处理。" }}</p>

    <template v-if="target">
      <div class="card">
        <div class="section-label">满意度 · 请选择评分</div>
        <div class="row">
          <span v-for="n in [1,2,3,4,5]" :key="n" class="tag"
                :class="{active: fb.score === n}" @click="fb.score = n">{{ n }} 分</span>
        </div>

        <div class="section-label">饱腹感</div>
        <div class="row">
          <span v-for="o in ['不够','刚好','太多']" :key="o" class="tag"
                :class="{active: fb.fullness === o}" @click="fb.fullness = o">{{ o }}</span>
        </div>

        <div class="section-label">饭后感受</div>
        <div class="row">
          <span v-for="o in feelOptions" :key="o" class="tag"
                :class="{active: fb.feel === o}" @click="fb.feel = o">{{ o }}</span>
        </div>
        <textarea v-if="fb.feel === '其他'" class="textarea" style="margin-top:8px;"
                  placeholder="说说饭后的具体感受，例如：喉咙有点干、胃有点反酸…"
                  v-model="fb.customFeel"></textarea>

        <div class="section-label">下次还愿意吃吗</div>
        <div class="row">
          <span v-for="o in ['愿意','不确定','不愿意']" :key="o" class="tag"
                :class="{active: fb.willAgain === o}" @click="fb.willAgain = o">{{ o }}</span>
        </div>
      </div>

      <button class="btn-primary" :disabled="!fb.score" @click="submit">吃过了，提交评价</button>
      <button class="btn-ghost" @click="finish('skip')">没有吃这道菜</button>
      <button class="btn-ghost" @click="finish('later')">稍后评价</button>
    </template>
    <button v-else class="btn-ghost" @click="$router.replace('/today')">返回今日</button>
  </div>
</template>

<script setup>
import { reactive } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { mealPlans, resolvePlan } from '../services/store.js'

const router = useRouter()
const feelOptions = ['舒服', '偏腻', '胀', '困', '其他']
const id = Number(useRoute().query.id)
const target = mealPlans().find(d => d.id === id)
const fb = reactive({ score: null, fullness: '', feel: '', customFeel: '', willAgain: '' })

function finish(action, payload) {
  if (!resolvePlan(id, action, payload)) return alert('未能保存，请返回今日核对这餐记录。')
  router.replace('/today')
}

function submit() {
  const payload = { ...fb }
  if (payload.feel !== '其他') payload.customFeel = ''
  finish('ate', payload)
}
</script>
