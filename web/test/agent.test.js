import test from 'node:test'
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

process.env.OPENAI_API_KEY = 'test-only'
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
