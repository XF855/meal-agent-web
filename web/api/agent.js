// Vercel Serverless Function: /api/agent
const MODEL = process.env.OPENAI_MODEL || 'gpt-4.1-mini'

const SYSTEM_PROMPT = `你是饮食决策助手，帮用户 1 分钟内决定下一餐。

规则：
1. 过敏(allergies)和忌口(taboos)硬排除；健康偏好(healthPrefs)软倾向。
2. 单人三卡：最合适/最想吃/最省事。若 crave 非"无所谓"，三张必须贴合该方向。
3. 餐厅场景：dish 格式"店名 · 菜品"，三张必须从 nearbyPlaces 选店。reason 提评分和距离，placeId 填回对应店的 placeId。尽量不同店。
4. budget 是单餐预算硬约束，三张必须严格在范围内。
5. refineHint 非空时向该方向靠拢。seed 用于变化选择避免重复。
6. 输出合法 JSON。`

const MOCK = {
  recognizeMeal: {
    items: [
      { name: '米饭', portion: '一碗' },
      { name: '红烧鸡肉', portion: '一份' },
      { name: '炒青菜', portion: '一小份' }
    ]
  },
  recommend: {
    picks: [
      { key: 'balanced', title: '今天最合适', dish: '番茄虾仁豆腐煲 + 一拳米饭 + 一份青菜', reason: '最近两餐蛋白质多为猪肉，这一餐换成虾和豆腐更丰富。', budget: '30~45 元', time: '25 分钟', allergens: ['虾', '大豆'], swaps: ['虾仁 ↔ 鸡胸肉'], howto: '外卖搜"豆腐煲"，或在家：热油下姜蒜，番茄炒软后加水、豆腐、虾仁煮 5 分钟。' },
      { key: 'crave', title: '今天最想吃', dish: '清汤麻辣烫（牛肉+豆腐+菌菇+粉）', reason: '照顾情绪与口味，保留辣味但少喝汤。', budget: '25~35 元', time: '15 分钟', allergens: ['大豆'], swaps: ['粉 ↔ 魔芋'], howto: '附近麻辣烫店或外卖任选，告知不要额外辣油。' },
      { key: 'easy', title: '今天最省事', dish: '海南鸡饭 + 一份青菜', reason: '出餐快、附近好找。', budget: '22~28 元', time: '10 分钟', allergens: [], swaps: ['青菜 ↔ 西兰花'], howto: '外卖直接下单，指定少油。' }
    ]
  },
  dailyNutrition: {
    items: [
      { name: '深色蔬菜', portion: '1~2 拳头', why: '连续两天蔬菜量偏少' },
      { name: '优质蛋白', portion: '一掌心', why: '最近以红肉为主，换个来源' },
      { name: '全谷主食', portion: '一拳头', why: '把精米白面替换一半' }
    ],
    summary: '整体饮食偏重，今天可以清淡一点。'
  },
  party: {
    picks: [
      { key: 'all', title: '最适合所有人', dish: '清汤 + 番茄双拼火锅', reason: '避开辣度冲突，素食和荤食都能点。', budget: '80~120 元/人', notes: '锅底一半清汤照顾不吃辣的一位。' },
      { key: 'fun', title: '最有趣', dish: '街头小吃拼盘', reason: '每人挑不同摊子，氛围轻松。', budget: '40~80 元/人', notes: '花生和海鲜过敏项注意避开。' },
      { key: 'easy', title: '最方便', dish: '连锁快餐 + 单点', reason: '出餐快、人均消费低。', budget: '35~55 元/人', notes: '各点各的，避开共享盘。' }
    ]
  },
  chat: { reply: '（Mock 回复）已按你的要求调整。接入真实 Key 后会得到具体分析。' }
}

// 各 action 的 JSON Schema：两个服务共享输出格式
const SCHEMAS = {
  recognizeMeal: {
    name: 'submit_recognition',
    description: '提交照片中识别到的菜品列表（只列你相当确定的项）',
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              name: { type: 'string' },
              portion: { type: 'string' }
            },
            required: ['name', 'portion']
          }
        }
      },
      required: ['items']
    }
  },
  recommend: {
    name: 'submit_picks',
    description: '提交三张推荐卡片：balanced/crave/easy',
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        picks: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              key:       { type: 'string', enum: ['balanced', 'crave', 'easy'] },
              title:     { type: 'string' },
              dish:      { type: 'string' },
              reason:    { type: 'string' },
              budget:    { type: 'string' },
              time:      { type: 'string' },
              allergens: { type: ['array', 'null'], items: { type: 'string' } },
              swaps:     { type: ['array', 'null'], items: { type: 'string' } },
              howto:     { type: ['string', 'null'] },
              placeId:   { type: ['string', 'null'] }
            },
            required: ['key', 'title', 'dish', 'reason', 'budget', 'time', 'allergens', 'swaps', 'howto', 'placeId']
          }
        }
      },
      required: ['picks']
    }
  },
  dailyNutrition: {
    name: 'submit_nutrition',
    description: '提交今日需要补充或减少的食物类别',
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              name:    { type: 'string' },
              portion: { type: 'string' },
              why:     { type: 'string' }
            },
            required: ['name', 'portion', 'why']
          }
        },
        summary: { type: ['string', 'null'] }
      },
      required: ['items', 'summary']
    }
  },
  party: {
    name: 'submit_party_picks',
    description: '提交三张聚餐方案：all/fun/easy',
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        picks: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              key:    { type: 'string', enum: ['all', 'fun', 'easy'] },
              title:  { type: 'string' },
              dish:   { type: 'string' },
              reason: { type: 'string' },
              budget: { type: 'string' },
              notes:  { type: ['string', 'null'] },
              placeId: { type: ['string', 'null'] }
            },
            required: ['key', 'title', 'dish', 'reason', 'budget', 'notes', 'placeId']
          }
        }
      },
      required: ['picks']
    }
  },
  chat: {
    name: 'submit_reply',
    description: '如果只是纯文本回复用 reply 字段；如果在追问我希望你给出微调后的新推荐卡，用 cards[] + note 字段',
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        reply: { type: ['string', 'null'] },
        cards: {
          type: ['array', 'null'],
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              title:  { type: 'string' },
              dish:   { type: 'string' },
              reason: { type: 'string' }
            },
            required: ['title', 'dish', 'reason']
          }
        },
        note: { type: ['string', 'null'] }
      },
      required: ['reply', 'cards', 'note']
    }
  }
}

// 各 action 的 token 上限：越大越慢，越小越可能被截断
const MAX_TOKENS = {
  recognizeMeal: 400,
  recommend:     1500,
  dailyNutrition: 500,
  party:         900,
  chat:          900
}

async function callOpenAI(userJson, schemaKey, opts = {}) {
  const key = process.env.OPENAI_API_KEY
  if (!key) return null
  const format = SCHEMAS[schemaKey]
  const content = [{ type: 'input_text', text: JSON.stringify(userJson) }]
  if (opts.imageDataUrl) {
    content.push({ type: 'input_image', image_url: opts.imageDataUrl })
  }

  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + key
    },
    signal: AbortSignal.timeout(opts.timeoutMs || 58000),
    body: JSON.stringify({
      model: MODEL,
      store: false,
      max_output_tokens: MAX_TOKENS[schemaKey],
      temperature: opts.temperature ?? 0,
      instructions: SYSTEM_PROMPT + '\n' + format.description + '。不适用的可空字段填 null。',
      input: [{ role: 'user', content }],
      text: { format: { type: 'json_schema', strict: true, ...format } }
    })
  })
  if (!response.ok) throw new Error('openai_http_' + response.status)
  const result = await response.json()
  if (result.status !== 'completed') throw new Error('openai_incomplete')
  const message = result.output?.find(item => item.type === 'message')
  const output = message?.content?.find(part => part.type === 'output_text')
  if (!output) throw new Error('openai_no_json')
  // 前端约定可选字段缺省，去掉严格模式下的 null。
  return JSON.parse(output.text, (_, value) => value === null ? undefined : value)
}

// DeepSeek JSON 模式保证语法，按本项目使用的 schema 子集检查字段和类型。
function matchesSchema(value, schema) {
  const types = [schema.type].flat()
  if (value == null) return types.includes('null')
  if (Array.isArray(value)) {
    return types.includes('array') && value.every(item => matchesSchema(item, schema.items))
  }
  if (!types.includes(typeof value)) return false
  if (typeof value !== 'object') return !schema.enum || schema.enum.includes(value)
  return Object.keys(value).every(key => Object.hasOwn(schema.properties, key)) &&
    schema.required.every(key => matchesSchema(value[key], schema.properties[key]))
}

async function callDeepSeek(userJson, schemaKey, opts) {
  const format = SCHEMAS[schemaKey]
  const content = [{ type: 'text', text: JSON.stringify(userJson) }]
  if (opts.imageDataUrl) {
    content.push({ type: 'image_url', image_url: { url: opts.imageDataUrl } })
  }
  const response = await fetch('https://api.deepseek.com/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + process.env.DEEPSEEK_API_KEY
    },
    signal: AbortSignal.timeout(opts.timeoutMs),
    body: JSON.stringify({
      model: process.env.DEEPSEEK_MODEL || 'deepseek-flash',
      thinking: { type: 'disabled' },
      temperature: opts.temperature ?? 0,
      max_tokens: Math.max(MAX_TOKENS[schemaKey], 1024),
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT + '\n' + format.description +
          '。只输出符合以下 JSON Schema 的 JSON 对象，不适用的可空字段填 null。\n' +
          JSON.stringify(format.schema) },
        { role: 'user', content: opts.imageDataUrl ? content : content[0].text }
      ]
    })
  })
  if (!response.ok) throw new Error('deepseek_http_' + response.status)
  const choice = (await response.json()).choices?.[0]
  if (choice?.finish_reason !== 'stop') throw new Error('deepseek_incomplete')
  let data
  try {
    data = JSON.parse(choice.message.content, (_, value) => value === null ? undefined : value)
  } catch {
    throw new Error('deepseek_invalid_json')
  }
  if (!matchesSchema(data, format.schema)) throw new Error('deepseek_invalid_schema')
  return data
}

async function callAI(userJson, schemaKey, opts = {}) {
  const provider = (process.env.AI_PROVIDER || 'deepseek').trim().toLowerCase()
  if (!['deepseek', 'openai'].includes(provider)) throw new Error('invalid_ai_provider')
  if (opts.imageDataUrl && !/^data:image\/(jpeg|png|webp|gif);base64,[a-z0-9+/]+=*$/i.test(opts.imageDataUrl)) {
    throw new Error('invalid_image')
  }
  const providers = []
  if (provider === 'deepseek' && process.env.DEEPSEEK_API_KEY) {
    providers.push(['deepseek', callDeepSeek])
  }
  if (process.env.OPENAI_API_KEY) providers.push(['openai', callOpenAI])

  for (const [source, call] of providers) {
    try {
      const data = await call(userJson, schemaKey, { ...opts, timeoutMs: 48000 / providers.length })
      if (data.picks?.length === 0 || (schemaKey === 'recognizeMeal' && !data.items?.length) ||
          (schemaKey === 'chat' && !data.reply && !data.cards?.length && !data.note)) {
        throw new Error('empty_result')
      }
      return { source, data }
    } catch (error) {
      console.error('[%s] %s failed: %s', source, schemaKey, error.message)
    }
  }
  return {}
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'content-type')
  if (req.method === 'OPTIONS') { res.status(204).end(); return }
  if (req.method !== 'POST') { res.status(405).json({ ok: false, error: 'method_not_allowed' }); return }

  try {
    const body = await readBody(req)
    const { action, payload } = body || {}

    if (action === 'recognizeMeal') {
      const { imageDataUrl, ...ctx } = payload || {}
      if (!imageDataUrl) return res.status(200).json({ ok: true, source: 'mock', data: MOCK.recognizeMeal })
      try {
        const { data, source } = await callAI(
          Object.assign({
            task: '识别照片中的菜品，只输出菜名和大致份量。不要输出可信度、不要输出提问。若不确定，宁可少列几项。',
            ...ctx
          }),
          'recognizeMeal',
          { imageDataUrl }
        )
        if (data && Array.isArray(data.items) && data.items.length) {
          return res.status(200).json({ ok: true, source, data })
        }
      } catch (e) { console.error('recognizeMeal AI error:', e.message) }
      return res.status(200).json({ ok: true, source: 'mock', data: MOCK.recognizeMeal })
    }

    if (action === 'recommend') {
      const enriched = slimRecommendPayload(payload || {})
      const scene = enriched.todayContext && enriched.todayContext.scene
      const loc = (payload && payload.location) || null
      console.log('[recommend] scene=%s hasLoc=%s hasPlacesKey=%s',
        scene, !!(loc && loc.lat && loc.lng), !!process.env.GOOGLE_PLACES_API_KEY)
      const placesForMatching = []
      if (loc && loc.lat && loc.lng && scene === '餐厅') {
        try {
          const places = await fetchNearbyRestaurants(loc, scene)
          console.log('[recommend] nearby places returned:', places.length)
          if (places && places.length) {
            placesForMatching.push(...places)
            const shuffled = [...places].sort(() => Math.random() - 0.5)
            enriched.nearbyPlaces = shuffled.slice(0, 3).map(p => ({
              name: p.name,
              placeId: p.placeId,
              dishes: p.typicalDishes
            }))
          }
        } catch (e) {
          console.error('places api error:', e.message)
        }
      } else {
        console.log('[recommend] skipping places (scene not restaurant/canteen or no location)')
      }
      try {
        const { data, source } = await callAI(enriched, 'recommend', { temperature: 0.5 })
        if (data && Array.isArray(data.picks)) {
          // 把每张推荐卡匹配到对应餐厅的 Google Maps 链接
          for (const pick of data.picks) {
            // 优先用模型直接返回的 placeId
            if (pick.placeId && placesForMatching.some(p => p.placeId === pick.placeId)) {
              const mp = placesForMatching.find(p => p.placeId === pick.placeId)
              pick.mapsUrl = makeMapsUrl(pick.placeId, mp ? mp.name : null, mp ? mp.lat : null, mp ? mp.lng : null, mp ? mp.googleMapsUri : null)
              console.log('[maps] model returned placeId:', pick.placeId)
              continue
            }
            // fallback: 文本匹配
            const dish = pick.dish || ''
            const dishShop = dish.split(/[·・]/)[0].trim()
            console.log('[maps] matching dish:', dish.slice(0, 50), '| shopPart:', dishShop, '| places:', placesForMatching.map(p => p.name).join(' || '))
            for (const pl of placesForMatching) {
              if (!pl.name || !pl.placeId) continue
              const short = pl.name.replace(/[（(][^)）]*[)）]/g, '').replace(/[·・].*/, '').trim()
              const enMatch = pl.name.match(/[（(]([a-zA-Z][^)）]*)[)）]/)
              const enName = enMatch ? enMatch[1].trim() : ''
              // 双向包含 + 前 N 个字匹配
              const head2 = dishShop.slice(0, 2), head3 = dishShop.slice(0, 3)
              const matched = short.includes(dishShop) || dishShop.includes(short)
                || dish.includes(short) || dish.includes(pl.name)
                || (enName && dish.toLowerCase().includes(enName.toLowerCase()))
                || (dishShop && pl.name.includes(dishShop))
                || (head3 && short.includes(head3))
                || (head2 && short.includes(head2))
                || (head2 && pl.name.includes(head2))
              if (matched) {
                pick.mapsUrl = makeMapsUrl(pl.placeId, pl.name, pl.lat, pl.lng, pl.googleMapsUri)
                console.log('[maps] matched:', dishShop, '->', short, pl.name)
                break
              }
            }
            if (!pick.mapsUrl) {
              console.log('[maps] no match for dishShop:', dishShop)
            }
          }
          // 兜底：匹配失败的卡，从未被使用的 nearbyPlaces 里依次分配
          const usedIds = new Set(data.picks.map(p => p.placeId).filter(Boolean))
          for (const pick of data.picks) {
            if (pick.mapsUrl) continue
            const fallback = placesForMatching.find(p => p.placeId && !usedIds.has(p.placeId))
            if (fallback) {
              pick.mapsUrl = makeMapsUrl(fallback.placeId, fallback.name, fallback.lat, fallback.lng, fallback.googleMapsUri)
              usedIds.add(fallback.placeId)
              console.log('[maps] fallback assigned:', fallback.name)
            }
          }
          const nearbyLinks = placesForMatching.slice(0, 4).map(p => ({
            name: p.name,
            rating: p.rating,
            distanceMeters: p.distanceMeters,
            mapsUrl: p.placeId ? makeMapsUrl(p.placeId, p.name, p.lat, p.lng, p.googleMapsUri) : null
          })).filter(l => l.mapsUrl)
          return res.status(200).json({
            ok: true, source, data,
            meta: { nearbyPlacesCount: (enriched.nearbyPlaces || []).length, nearbyLinks }
          })
        }
      } catch (e) { console.error('recommend AI error:', e.message) }
      return res.status(200).json({ ok: true, source: 'mock', data: MOCK.recommend })
    }

    if (action === 'dailyNutrition') {
      try {
        const { data, source } = await callAI(
          Object.assign({
            task: '基于用户画像和最近餐食，指出今天需要补充或减少哪几类营养/食物，2~4 条即可，每条给出份量和一句原因。避免使用医疗诊断口吻。'
          }, payload || {}),
          'dailyNutrition'
        )
        if (data && Array.isArray(data.items)) {
          return res.status(200).json({ ok: true, source, data })
        }
      } catch (e) { console.error('dailyNutrition AI error:', e.message) }
      return res.status(200).json({ ok: true, source: 'mock', data: MOCK.dailyNutrition })
    }

    if (action === 'party') {
      const scene = (payload && payload.party && payload.party.scene) || ''
      const loc = (payload && payload.location) || null
      const placesForMatching = []
      if (loc && loc.lat && loc.lng && scene === '餐厅') {
        try {
          const places = await fetchNearbyRestaurants(loc, scene)
          console.log('[party] nearby places returned:', places.length)
          if (places && places.length) {
            placesForMatching.push(...places)
            const shuffled = [...places].sort(() => Math.random() - 0.5)
            const enriched = Object.assign({
              task: '为多人聚餐生成三选一。先合并所有参与者画像：找出共同可吃的菜系；把任一人的过敏和忌口作为硬性排除；预算取多人平均。dish 格式"店名 · 菜品"，尽量从 nearbyPlaces 选店。reason 提评分和距离。'
            }, payload || {}, {
              nearbyPlaces: shuffled.slice(0, 4).map(p => ({
                name: p.name,
                placeId: p.placeId,
                dishes: p.typicalDishes
              }))
            })
            try {
              const { data, source } = await callAI(enriched, 'party')
              if (data && Array.isArray(data.picks)) {
                for (const pick of data.picks) {
                  if (pick.placeId && placesForMatching.some(p => p.placeId === pick.placeId)) {
                    const mp = placesForMatching.find(p => p.placeId === pick.placeId)
                    pick.mapsUrl = makeMapsUrl(pick.placeId, mp ? mp.name : null, mp ? mp.lat : null, mp ? mp.lng : null, mp ? mp.googleMapsUri : null)
                    continue
                  }
                  const dish = pick.dish || ''
                  const dishShop = dish.split(/[·・]/)[0].trim()
                  for (const pl of placesForMatching) {
                    if (!pl.name || !pl.placeId) continue
                    const short = pl.name.replace(/[（(][^)）]*[)）]/g, '').replace(/[·・].*/, '').trim()
                    if (short.includes(dishShop) || dishShop.includes(short) || dish.includes(short) || dish.includes(pl.name)) {
                      pick.mapsUrl = makeMapsUrl(pl.placeId, pl.name, pl.lat, pl.lng, pl.googleMapsUri)
                      break
                    }
                  }
                  if (!pick.mapsUrl) {
                    const usedIds = new Set(data.picks.map(p => p.placeId).filter(Boolean))
                    const fb = placesForMatching.find(p => p.placeId && !usedIds.has(p.placeId))
                    if (fb) { pick.mapsUrl = makeMapsUrl(fb.placeId, fb.name, fb.lat, fb.lng, fb.googleMapsUri); usedIds.add(fb.placeId) }
                  }
                }
                const nearbyLinks = placesForMatching.slice(0, 4).map(p => ({
                  name: p.name, rating: p.rating, distanceMeters: p.distanceMeters,
                  mapsUrl: p.placeId ? makeMapsUrl(p.placeId, p.name, p.lat, p.lng, p.googleMapsUri) : null
                })).filter(l => l.mapsUrl)
                return res.status(200).json({
                  ok: true, source, data,
                  meta: { nearbyPlacesCount: placesForMatching.length, nearbyLinks }
                })
              }
              return res.status(200).json({ ok: true, source: 'mock', data: MOCK.party })
            } catch (e) { console.error('party AI error:', e.message) }
          }
        } catch (e) { console.error('party places error:', e.message) }
      }
      // fallback: no location / not restaurant / places failed
      try {
        const { data, source } = await callAI(
          Object.assign({
            task: '为多人聚餐生成三选一。先合并所有参与者画像：找出共同可吃的菜系；把任一人的过敏和忌口作为硬性排除；预算取多人平均。'
          }, payload || {}),
          'party'
        )
        if (data && Array.isArray(data.picks)) {
          return res.status(200).json({ ok: true, source, data })
        }
      } catch (e) { console.error('party AI error:', e.message) }
      return res.status(200).json({ ok: true, source: 'mock', data: MOCK.party })
    }

    if (action === 'chat') {
      try {
        const { data, source } = await callAI(payload || {}, 'chat')
        if (data && (data.reply || data.cards || data.note)) {
          return res.status(200).json({ ok: true, source, data })
        }
      } catch (e) { console.error('chat AI error:', e.message) }
      return res.status(200).json({ ok: true, source: 'mock', data: MOCK.chat })
    }

    return res.status(400).json({ ok: false, error: 'unknown_action' })
  } catch (e) {
    return res.status(500).json({ ok: false, error: String(e && e.message || e) })
  }
}

// 精简 recommend payload：只保留模型真正需要的字段，缩短 tokens 和响应时间
function slimRecommendPayload(p) {
  const out = {}
  if (p.profile) {
    const b = p.profile.basic || {}
    const pr = p.profile.prefer || {}
    out.profile = {
      basic: {
        birthYear: b.birthYear,
        diet: b.diet,
        allergies: b.allergies || [],
        taboos: b.taboos || [],
        healthPrefs: b.healthPrefs || []
      },
      prefer: {
        cuisines: pr.cuisines || [],
        spicy: pr.spicy,
        favorites: pr.favorites,
        dislikes: pr.dislikes
      }
    }
  }
  if (p.todayContext) {
    const t = p.todayContext
    out.todayContext = {
      hunger: t.hunger, mood: t.mood, time: t.time,
      scene: t.scene, crave: t.crave, personalNote: t.personalNote,
      budget: t.budget
    }
  }
  if (Array.isArray(p.recentDiary)) {
    out.recentDiary = p.recentDiary.slice(0, 3).map(d => ({
      meal: d.meal,
      items: (d.items || []).map(i => ({ name: i.name, portion: i.portion })),
      deliveryStore: d.deliveryStore,
      feedback: d.feedback ? { score: d.feedback.score, feel: d.feedback.feel } : undefined
    }))
  }
  if (Array.isArray(p.recentStores)) {
    out.recentStores = p.recentStores.slice(0, 3).map(s => ({
      name: s.name, count: s.count, dishes: (s.dishes || []).slice(0, 3)
    }))
  }
  if (p.ageMode) out.ageMode = p.ageMode
  if (p.refineHint) out.refineHint = p.refineHint
  if (p.seed != null) out.seed = p.seed
  if (Array.isArray(p.previousPicks)) {
    out.previousPicks = p.previousPicks.slice(0, 3).map(x => ({ key: x.key, dish: x.dish }))
  }
  return out
}

function enrichPicksWithMapsUrl(picks, places) {
  if (!places || !places.length) return
  picks.forEach(pick => {
    if (pick.placeId) {
      const mp = places.find(p => p.placeId === pick.placeId)
      pick.mapsUrl = makeMapsUrl(pick.placeId, mp ? mp.name : null, mp ? mp.lat : null, mp ? mp.lng : null, mp ? mp.googleMapsUri : null)
      console.log('[maps] pick has placeId:', pick.placeId)
      return
    }
    const dish = pick.dish || ''
    const match = places.find(pl => {
      if (!pl.name) return false
      if (dish.includes(pl.name)) return true
      const shortName = pl.name.replace(/\(.*\)/g, '').replace(/（.*）/g, '').trim()
      return shortName && dish.includes(shortName)
    })
    if (match && match.placeId) {
      pick.mapsUrl = makeMapsUrl(match.placeId, match.name, match.lat, match.lng, match.googleMapsUri)
      console.log('[maps] matched by name:', match.name)
    } else {
      console.log('[maps] no match for dish:', dish.slice(0, 40))
    }
  })
}

function makeMapsUrl(placeId, name, lat, lng, googleMapsUri) {
  if (googleMapsUri) return googleMapsUri
  if (lat != null && lng != null) {
    const label = name ? encodeURIComponent(name) : ''
    return 'https://www.google.com/maps?q=' + lat + ',' + lng + (label ? '+(' + label + ')' : '')
  }
  const base = 'https://www.google.com/maps/search/?api=1&query_place_id=' + placeId
  return name ? base + '&query=' + encodeURIComponent(name) : base
}

// ---------------- Google Places (New) ----------------
// 文档：https://developers.google.com/maps/documentation/places/web-service/nearby-search
// 注意用的是 v1 endpoint（新版），FieldMask 精确挑字段控成本
async function fetchNearbyRestaurants(loc, scene) {
  const key = process.env.GOOGLE_PLACES_API_KEY
  if (!key) return []

  // 场景=餐厅：涵盖堂食 + 外卖 + 快餐，3000m 半径（大陆 Google 数据稀疏）
  const radius = 3000
  const includedTypes = ['restaurant', 'meal_takeaway', 'fast_food_restaurant', 'cafe', 'bakery']
  const body = {
    includedTypes,
    maxResultCount: 20,
    locationRestriction: {
      circle: {
        center: { latitude: loc.lat, longitude: loc.lng },
        radius
      }
    },
    rankPreference: 'DISTANCE',
    languageCode: 'zh-CN'
  }
  const fieldMask = [
    'places.id',
    'places.displayName',
    'places.primaryType',
    'places.types',
    'places.rating',
    'places.userRatingCount',
    'places.priceLevel',
    'places.location',
    'places.formattedAddress',
    'places.currentOpeningHours.openNow',
    'places.googleMapsUri'
  ].join(',')

  const res = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'X-Goog-Api-Key': key,
      'X-Goog-FieldMask': fieldMask
    },
    body: JSON.stringify(body)
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error('places_http_' + res.status + ' ' + text.slice(0, 200))
  }
  const data = await res.json()
  const rawPlaces = (data && data.places) || []
  console.log('[places] google raw count:', rawPlaces.length)

  return rawPlaces
    .filter(p => p && p.location && p.displayName)
    .map(p => {
      const dm = haversineMeters(loc.lat, loc.lng, p.location.latitude, p.location.longitude)
      return {
        placeId: p.id || '',
        name: (p.displayName && p.displayName.text) || '',
        lat: p.location.latitude,
        lng: p.location.longitude,
        primaryType: p.primaryType || (p.types && p.types[0]) || '',
        types: (p.types || []).slice(0, 4),
        rating: p.rating || null,
        userRatingCount: p.userRatingCount || 0,
        priceLevel: p.priceLevel || null,
        openNow: !!(p.currentOpeningHours && p.currentOpeningHours.openNow),
        address: p.formattedAddress || '',
        distanceMeters: Math.round(dm),
        typicalDishes: dishHintByType(p.primaryType || (p.types && p.types[0]) || ''),
        googleMapsUri: p.googleMapsUri || ''
      }
    })
    // 大陆 Google Places 覆盖稀疏，放宽评级和评分数阈值
    .filter(p => (p.rating || 0) >= 3.0 && p.userRatingCount >= 3)
    // 排序：先按评分再按距离
    .sort((a, b) => (b.rating - a.rating) || (a.distanceMeters - b.distanceMeters))
    .slice(0, 8)
}

// primary type → 该店大概会有的菜品线索，帮模型判断
function dishHintByType(type) {
  const t = (type || '').toLowerCase()
  const hints = {
    chinese_restaurant: ['家常菜', '面条', '盖饭'],
    japanese_restaurant: ['寿司', '拉面', '定食'],
    korean_restaurant: ['石锅拌饭', '烤肉', '部队锅'],
    italian_restaurant: ['意面', '披萨', '沙拉'],
    thai_restaurant: ['冬阴功', '咖喱', '芒果糯米饭'],
    indian_restaurant: ['咖喱', '烤饼', '香饭'],
    mexican_restaurant: ['塔可', '卷饼', '玉米片'],
    american_restaurant: ['汉堡', '牛排', '沙拉'],
    seafood_restaurant: ['海鲜', '鱼汤'],
    steak_house: ['牛排'],
    sushi_restaurant: ['寿司', '刺身'],
    ramen_restaurant: ['拉面'],
    fast_food_restaurant: ['汉堡', '炸鸡', '薯条'],
    hamburger_restaurant: ['汉堡'],
    pizza_restaurant: ['披萨'],
    cafe: ['咖啡', '三明治', '轻食'],
    bakery: ['面包', '甜点'],
    meal_takeaway: ['盖饭', '面条', '快餐'],
    vegetarian_restaurant: ['素菜', '沙拉']
  }
  return hints[t] || []
}

function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000
  const toRad = d => d * Math.PI / 180
  const dLat = toRad(lat2 - lat1), dLng = toRad(lng2 - lng1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(a))
}
// ---------------- /Google Places ----------------

function readBody(req) {
  return new Promise((resolve, reject) => {
    if (req.body && typeof req.body === 'object') return resolve(req.body)
    let raw = ''
    req.on('data', c => raw += c)
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}) } catch (e) { reject(e) }
    })
    req.on('error', reject)
  })
}

export const config = {
  api: { bodyParser: { sizeLimit: '5mb' } },
  maxDuration: 60
}
