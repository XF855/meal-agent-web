import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import handler from '../api/agent.js'

async function request(action, payload = {}) {
  let result
  await handler({ method: 'POST', body: { action, payload } }, {
    setHeader() {},
    status(code) { assert.equal(code, 200); return this },
    json(value) { result = value }
  })
  return result
}

function checkSchema(schema) {
  if (schema.items) checkSchema(schema.items)
  if (!schema.properties) return
  assert.equal(schema.additionalProperties, false)
  assert.deepEqual(schema.required, Object.keys(schema.properties))
  Object.values(schema.properties).forEach(checkSchema)
}

const imageDataUrl = 'data:image/png;base64,AA=='
const examples = {
  recognizeMeal: { items: [{ name: '米饭', portion: '一碗' }] },
  recommend: { picks: [{ key: 'easy', dish: '面条', placeId: null }] },
  dailyNutrition: { items: [], summary: '增加蔬菜' },
  party: { picks: [{ key: 'all', dish: '火锅' }] },
  chat: { reply: '你好', cards: null, note: null }
}

beforeEach(() => {
  delete process.env.AI_PROVIDER
  delete process.env.DEEPSEEK_API_KEY
  delete process.env.DEEPSEEK_MODEL
  delete process.env.DEEPSEEK_VISION_MODEL
  delete process.env.VISION_PROVIDER
  process.env.OPENAI_API_KEY = 'test-only'
})

for (const [action, data] of Object.entries(examples)) {
  test(action, async t => {
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(data) }] }]
    }))
    const result = await request(action, action === 'recognizeMeal' ? { imageDataUrl } : {})
    assert.equal(result.source, 'openai')
    assert.deepEqual(result.data, JSON.parse(JSON.stringify(data), (_, v) => v ?? undefined))
    const [url, options] = fetch.mock.calls[0].arguments
    assert.equal(url, 'https://api.openai.com/v1/responses')
    assert.equal(options.headers.Authorization, 'Bearer test-only')
    const body = JSON.parse(options.body)
    assert.equal(body.store, false)
    assert.equal(body.text.format.strict, true)
    assert.equal(body.text.format.type, 'json_schema')
    checkSchema(body.text.format.schema)
    if (action === 'recognizeMeal') {
      assert.deepEqual(body.input[0].content[1], { type: 'input_image', image_url: imageDataUrl })
    }
  })
}

test('fallback on HTTP failure, incomplete output or missing key', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 401 }))
  assert.equal((await request('chat')).source, 'mock')
  fetch.mock.mockImplementation(async () => Response.json({ status: 'incomplete' }))
  assert.equal((await request('chat')).source, 'mock')
  delete process.env.OPENAI_API_KEY
  assert.equal((await request('chat')).source, 'mock')
  assert.equal(fetch.mock.callCount(), 2)
})

function deepSeekResponse(data) {
  return Response.json({ choices: [
    { finish_reason: 'stop', message: { content: JSON.stringify(data) } }
  ] })
}

const picks = ['balanced', 'crave', 'easy'].map(key => ({
  key, title: '午餐', dish: '面条', reason: '快捷', budget: '15元', time: '10分钟'
}))
const deepSeekExamples = {
  ...examples,
  recommend: { picks },
  party: { picks: picks.map((pick, i) => ({
    key: ['all', 'fun', 'easy'][i], title: pick.title, dish: pick.dish,
    reason: pick.reason, budget: pick.budget
  })) }
}

for (const [action, data] of Object.entries(deepSeekExamples)) {
  test('DeepSeek Flash ' + action, async t => {
    process.env.DEEPSEEK_API_KEY = 'test-deepseek'
    const fetch = t.mock.method(globalThis, 'fetch', async () => deepSeekResponse(data))
    const result = await request(action, action === 'recognizeMeal' ? { imageDataUrl } : {})
    assert.equal(result.source, 'deepseek')
    const [url, options] = fetch.mock.calls[0].arguments
    assert.equal(url, 'https://api.deepseek.com/chat/completions')
    assert.equal(options.headers.Authorization, 'Bearer test-deepseek')
    const body = JSON.parse(options.body)
    assert.equal(body.model, action === 'recognizeMeal' ? 'deepseek-v4-flash-vision-exp' : 'deepseek-flash')
    assert.equal(body.thinking.type, 'disabled')
    assert.equal(body.response_format.type, 'json_object')
    if (action === 'recognizeMeal') {
      assert.equal(body.messages[1].content[1].image_url.url, imageDataUrl)
    }
  })
}

test('invalid DeepSeek output falls back to OpenAI, explicit OpenAI skips DeepSeek', async t => {
  process.env.DEEPSEEK_API_KEY = 'test-deepseek'
  process.env.OPENAI_API_KEY = 'test-openai'
  const fetch = t.mock.method(globalThis, 'fetch', async url =>
    url.includes('deepseek') ? deepSeekResponse({ reply: 42 }) : Response.json({
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'output_text', text: '{"reply":"ok"}' }] }]
    }))
  assert.equal((await request('chat')).source, 'openai')
  assert.equal(fetch.mock.callCount(), 2)
  assert.equal(fetch.mock.calls[1].arguments[1].headers.Authorization, 'Bearer test-openai')
  process.env.AI_PROVIDER = 'openai'
  assert.equal((await request('chat')).source, 'openai')
  assert.equal(fetch.mock.callCount(), 3)
})

test('both providers unavailable', async t => {
  process.env.AI_PROVIDER = 'deepseek'
  process.env.DEEPSEEK_API_KEY = 'test-deepseek'
  process.env.OPENAI_API_KEY = 'test-openai'
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 429 }))
  assert.equal((await request('party')).source, 'mock')
  assert.equal(fetch.mock.callCount(), 2)
})
