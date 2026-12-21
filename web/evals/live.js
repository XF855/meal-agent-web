import { writeFile } from 'node:fs/promises'
import { execute, isComplex } from '../server/workflow.js'
import { createRun } from '../server/budget.js'
import { fixtures, score, summarize } from './score.js'

const provider = process.env.AI_PROVIDER || (process.env.DEEPSEEK_API_KEY ? 'deepseek' : 'openai')
const deep = provider === 'deepseek'
if (
  !['openai', 'deepseek'].includes(provider) ||
  !process.env[deep ? 'DEEPSEEK_API_KEY' : 'OPENAI_API_KEY']?.trim() ||
  process.env.AGENT_MODE === 'local'
) {
  throw Error('Live evaluation requires a configured provider in hybrid mode.')
}
process.env.AI_PROVIDER = provider
delete process.env.GOOGLE_PLACES_API_KEY
if (deep) delete process.env.OPENAI_API_KEY
const endpoint = deep ? 'https://api.deepseek.com/chat/completions' : 'https://api.openai.com/v1/responses'
const send = globalThis.fetch
let attempts = 0
const replies = []
// A second ceiling outside the application budget. A failed HTTP attempt counts too.
globalThis.fetch = async (url, options) => {
  if (url !== endpoint || attempts >= 4 || options.method !== 'POST' || options.body.includes('data:image/'))
    throw Error('blocked')
  attempts++
  const response = await send(url, { ...options, redirect: 'error' })
  // Keep only structured candidates from these synthetic requests for offline replay.
  if (response.ok) {
    const body = await response.clone().json()
    const raw = deep
      ? body.choices?.[0]?.message?.content
      : body.output?.find((x) => x.type === 'message')?.content?.find((x) => x.type === 'output_text')?.text
    if (raw) {
      try {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed.picks)) replies.push(parsed.picks)
      } catch {
        /* malformed output is recorded by the provider adapter */
      }
    }
  }
  return response
}
const rows = []
const cap = Number(process.env.MAX_LLM_CALLS_PER_TASK ?? 2)
for (const fixture of fixtures()) {
  process.env.MAX_LLM_CALLS_PER_TASK = String(Math.min(cap, fixture.cap))
  const run = createRun('recommend', 'synthetic-evaluation', isComplex('recommend', fixture.payload))
  const result = await execute('recommend', fixture.payload, run)
  const row = score(fixture, result, run.snapshot())
  run.finish()
  row.generated = replies.splice(0)
  rows.push(row)
  if (row.outcome === 'fallback') break
}
const report = {
  provider,
  model: deep ? process.env.DEEPSEEK_MODEL || 'deepseek-flash' : process.env.OPENAI_MODEL || 'gpt-4.1-mini',
  date: new Date().toISOString(),
  attempts,
  summary: summarize(rows),
  rows
}
const output = JSON.stringify(report, null, 2)
await writeFile('evals/latest.json', output + '\n')
console.log(output)
if (rows.length !== 3 || rows.some((r) => !r.success)) process.exitCode = 1
