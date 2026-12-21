import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nextTick } from 'vue'
import { useRefinement, retainPrevious } from '../src/services/refinement.js'

test('unchanged taste results offer an explicit refresh only for reusable non-menu picks', async () => {
  const { feedback, retryHint, status } = useRefinement()
  let visible = false
  status.value = {
    scrollIntoView: () => {
      visible = true
    }
  }
  const picks = [{ dish: '蛋炒饭' }, { dish: '豆腐' }]
  const p = { previousPicks: picks, refineHint: 'tastier' }
  assert.match(feedback(p, picks, true), /没有变化/)
  await nextTick()
  assert.ok(visible)
  assert.equal(retryHint.value, 'tastier')
  assert.match(feedback(p, [...picks].reverse(), true), /首选「豆腐」/)
  assert.equal(retryHint.value, '')
  feedback({ ...p, photo: { kind: 'menu' } }, picks, true)
  assert.equal(retryHint.value, '')
  feedback(p, picks, false)
  assert.equal(retryHint.value, '')
})

test('exhausted refresh retains allowed dishes without reintroducing a new allergy', () => {
  const result = { data: { picks: [] } }
  const payload = { refineHint: '换一批', members: [{ allergies: ['鸡蛋'] }] }
  assert.ok(retainPrevious(result, [{ dish: '鸡蛋面' }, { dish: '白菜' }], payload))
  assert.deepEqual(result.data.picks, [{ dish: '白菜' }])
  assert.match(result.data.notice, /已保留/)
})
