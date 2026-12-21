import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nextTick } from 'vue'
import { useRefinement } from '../src/services/refinement.js'

test('unchanged taste results offer an explicit refresh only for reusable non-menu picks', async () => {
  const { feedback, retryHint, status } = useRefinement()
  let visible = false
  status.value = { scrollIntoView: () => { visible = true } }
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
