import { createHash } from 'node:crypto'
import { sample } from '../server/metrics.js'
import { createRun } from '../server/budget.js'
import { execute, isComplex } from '../server/workflow.js'

const inflight = new Map()
const actions = new Set(['recognizeMeal', 'recommend', 'party', 'chat', 'dailyNutrition'])
export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(204).end()
  if (req.method !== 'POST') return res.status(405).json({ ok: false })
  res.setHeader('Cache-Control', 'no-store')
  try {
    const { action, payload = {} } = await readBody(req)
    if (!actions.has(action) || !payload || typeof payload !== 'object') throw Error()
    const { imageDataUrl, ...fields } = payload
    if (
      JSON.stringify(fields).length > 16000 ||
      (imageDataUrl &&
        (action !== 'recognizeMeal' || typeof imageDataUrl !== 'string' || imageDataUrl.length > 3000000))
    ) {
      return res.status(413).json({ ok: false })
    }
    const client = req.headers?.['x-vercel-forwarded-for'] || req.socket?.remoteAddress || 'local'
    const key = createHash('sha256')
      .update(JSON.stringify([client, action, payload]))
      .digest('hex')
    if (!inflight.has(key)) {
      if (inflight.size >= 24) return res.status(429).json({ ok: false })
      const run = createRun(action, client, isComplex(action, payload))
      inflight.set(
        key,
        execute(action, payload, run)
          .then((result) => {
            if (process.env.AGENT_SAMPLE === '1') console.info(JSON.stringify(sample(run.snapshot(), result)))
            return result
          })
          .finally(() => {
            inflight.delete(key)
            run.finish()
          })
      )
    }
    return res.status(200).json(await inflight.get(key))
  } catch {
    return res.status(400).json({ ok: false, error: 'invalid_request' })
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    if (req.body && typeof req.body === 'object') return resolve(req.body)
    let raw = ''
    req.on('data', (c) => (raw += c))
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {})
      } catch (e) {
        reject(e)
      }
    })
    req.on('error', reject)
  })
}

export const config = {
  api: { bodyParser: { sizeLimit: '5mb' } },
  maxDuration: 60
}
