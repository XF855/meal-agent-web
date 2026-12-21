// Vercel instances do not share memory. Provider quotas remain the global backstop.
const clients = new Map()
let day, total
function limit(name, fallback) {
  const n = Number(process.env[name] ?? fallback)
  return Number.isSafeInteger(n) && n >= 0 ? n : fallback
}

export function createRun(action, client, complex) {
  const start = Date.now()
  const events = []
  const cap = Math.min(complex ? 3 : 2, limit('MAX_LLM_CALLS_PER_TASK', 2))
  let calls = 0,
    output = 0,
    used = 0,
    places = 0
  function available() {
    const today = new Date().toISOString().slice(0, 10)
    if (day !== today) {
      clients.clear()
      day = today
      total = 0
    }
    const n = clients.get(client) || 0
    if (process.env.AGENT_MODE === 'local') return 0
    return Math.min(limit('DAILY_CLIENT_CALLS', 30) - n, limit('DAILY_INSTANCE_CALLS', 300) - total)
  }
  function debit() {
    if (available() < 1) return false
    clients.set(client, (clients.get(client) || 0) + 1)
    total++
    return true
  }
  return {
    get canPlan() {
      return cap > 1 && available() > 1 && limit('TASK_OUTPUT_LIMIT', 3200) >= 1620
    },
    get canRecommend() {
      return cap > 0 && available() > 0 && limit('TASK_OUTPUT_LIMIT', 3200) >= 900
    },
    event: (...args) => events.push(args),
    remaining: () => Math.max(1, 52000 - (Date.now() - start)),
    reserve(provider, task, tokens) {
      if (
        calls >= cap ||
        output + tokens > limit('TASK_OUTPUT_LIMIT', 3200) ||
        this.remaining() < 1000 ||
        !debit()
      )
        return false
      calls++
      output += tokens
      this.event('model', provider, task)
      return true
    },
    search() {
      if (places || available() < 2 || this.remaining() < 5100 || !debit()) return false
      places++
      return true
    },
    usage(u) {
      used += u?.total_tokens || 0
    },
    finish() {
      const issues = events.filter(([event]) => ['skip', 'failed', 'filtered'].includes(event))
      if (issues.length) console.warn(JSON.stringify({ action, issues }))
      if (process.env.AGENT_TRACE === '1')
        console.info(JSON.stringify({ action, events, calls, places, used, elapsedMs: Date.now() - start }))
    }
  }
}
