import test from 'node:test'
import assert from 'node:assert/strict'
import { select } from '../shared/decision.js'

const forbidden = {
  花生: ['花生酱', '落花生', '花生油拌面'],
  坚果: ['腰果鸡丁', '开心果', '核桃酥'],
  海鲜: ['虾仁炒饭', '清蒸鱼', '蟹黄面', '蚝油青菜'],
  鸡蛋: ['蛋饼', '番茄炒蛋', '蛋黄酱'],
  牛奶: ['芝士饭', '黄油面包', '酸奶'],
  大豆: ['豆腐煲', '腐竹', '毛豆', '酱油饭'],
  麸质: ['小麦面', '饺子', '馄饨'],
  芒果: ['芒果饭'],
  不吃猪肉: ['红烧排骨', '培根饭', '五花肉'],
  不吃牛肉: ['牛排', '番茄牛腩', '肥牛'],
  不吃动物内脏: ['炒肝', '腰花', '鸡心'],
  不吃羊肉: ['羊排', '羊肉串'],
  不吃香菜: ['芫荽汤', '凉拌香菜']
}
for (const [word, dishes] of Object.entries(forbidden)) {
  const member = word.startsWith('不吃') ? { taboos: [word] } : { allergies: [word] }
  for (const dish of dishes) {
    for (const [kind, p] of Object.entries({
      single: { profile: { basic: member } },
      party: { members: [{}, member] }
    })) {
      test(kind + ' / ' + word + ' / ' + dish, () => {
        assert.deepEqual(select([{ dish }, { dish: '米饭' }], p), [{ dish: '米饭' }])
      })
    }
  }
}
for (const [budget, price, expected] of [
  ['20~40 元', '20元', true],
  ['20~40 元', '40元', true],
  ['20~40 元', '15~30元', false],
  ['20~40 元', '35~45元', false],
  ['≥ 80 元', '99元', true],
  ['≥ 80 元', '78元', false],
  ['≤ 20 元', '20元起', false],
  ['≤ 20 元', '19.9元', true],
  ['≤ 20 元', '未知', false],
  ['≤ 20 元', '20.1元', false],
  ['40~80 元', '50元/人', true]
]) {
  test(budget + ' / ' + price, () => {
    assert.equal(!!select([{ dish: '午餐', budget: price }], { todayContext: { budget } }).length, expected)
  })
}
test('diet restrictions and safe swaps', () => {
  assert.deepEqual(
    select([{ dish: '白切鸡' }, { dish: '米饭', swaps: ['培根', '蔬菜'] }], { members: [{ diet: '素食' }] }),
    [{ dish: '米饭', swaps: ['蔬菜'] }]
  )
})
test('temporary exclusions survive budget edits', () => {
  const picks = ['芫荽', '鸡腿', '辣椒', '青菜'].map((dish) => ({ dish, budget: '22元' }))
  assert.deepEqual(
    select(picks, { turns: ['不要香菜', '不吃鸡肉', '不辣', '预算15元'], refineHint: '预算25元' }),
    [picks[3]]
  )
})

test('explicit food allergy in the note and updated range constrain local menus', () => {
  const picks = [
    { dish: '清蒸鱼', budget: '25元' },
    { dish: '鸡肉饭', budget: '25元' },
    { dish: '米饭', budget: '10元' }
  ]
  const p = { todayContext: { personalNote: '我对海鲜过敏' }, turns: ['预算20到30元'] }
  assert.deepEqual(select(picks, p), [picks[1]])
})

test('itemized DeepSeek prices use meal totals for filtering and sorting', () => {
  const rows = [
    { dish: '南瓜牛肉蔬菜碗', budget: '约 28 元（南瓜 3 元 + 牛肉 18 元 + 蔬菜 5 元 + 调料 2 元）' },
    { dish: '香煎牛肉南瓜沙拉', budget: '约 29 元（牛肉 18 元 + 南瓜 3 元 + 生菜番茄黄瓜 6 元 + 油醋汁 2 元）' },
    { dish: '南瓜牛肉蔬菜汤', budget: '约 26 元（南瓜 3 元 + 牛肉 15 元 + 混合蔬菜 6 元 + 调料 2 元）' }
  ]
  const sorted = select(rows, { todayContext: { budget: '20~40 元' }, refineHint: '便宜一点' })
  assert.deepEqual(sorted, [rows[2], rows[0], rows[1]])
  assert.deepEqual(select(rows, { todayContext: { budget: '20~27 元' } }), [rows[2]])
  assert.deepEqual(select([{ dish: '套餐', budget: '约 25 元（大份 42 元）' }], {todayContext:{budget:'≤ 30 元'}}), [])
})
