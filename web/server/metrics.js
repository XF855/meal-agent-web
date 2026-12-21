// Logs are unlabelled operational samples. Do not turn them into an accuracy estimate.
export function sample(trace, result) {
  const { events, action, calls, places, usage, elapsedMs } = trace
  return {
    kind: 'agent_sample',
    action,
    source: result.source,
    calls,
    places,
    elapsedMs,
    tokens: usage.length === calls && usage.every((u) => u.total !== null) ? trace.used : null,
    selected: events.filter((e) => e[0] === 'selected').map((e) => e[1]),
    executed: events.filter((e) => e[0] === 'tool').map((e) => e[1]),
    rejected: events.filter((e) => e[0] === 'rejections').at(-1)?.[1] || {},
    verified: events.filter((e) => e[0] === 'verify_counts').map((e) => e.slice(1)),
    outcome: result.data.clarify
      ? 'clarify'
      : result.source === 'mock'
        ? 'fallback'
        : (result.data.picks || result.data.items)?.length === 0
          ? 'empty'
          : 'returned'
  }
}
