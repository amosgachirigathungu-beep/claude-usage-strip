import { atom, read, update } from 'claude-code'
import type { Engine, Register } from 'claude-code'

import type { Limit } from '../types'

const limits = atom({ plugin: 'plan-usage', key: 'limits' } as const, [] as Limit[])
const tick = atom({ plugin: 'plan-usage', key: 'tick' } as const, 0)

// Short names for the strip. The app's usage card labels its windows
// "5-hour limit", "Weekly · all models", "Weekly · Fable" and so on.
const shortName = (l: Limit): string => {
  if (l.kind === 'five_hour') return '5h'
  if (l.kind === 'seven_day') return 'Week'
  const label = l.label ?? l.kind
  if (/5-hour|five.hour/i.test(label)) return '5h'
  const m = /weekly\s*·\s*(.+)/i.exec(label)
  if (m) return /all models/i.test(m[1]) ? 'Week' : m[1].trim()
  return label.replace(/_/g, ' ')
}

const rank = (name: string) => (name === '5h' ? 0 : name === 'Week' ? 1 : 2)

const until = (resetsAt: string | undefined, now: number): string => {
  if (!resetsAt) return ''
  const ms = Date.parse(resetsAt) - now
  if (!(ms > 0)) return 'now'
  const mins = Math.round(ms / 60000)
  const d = Math.floor(mins / 1440)
  const h = Math.floor((mins % 1440) / 60)
  const m = mins % 60
  if (d > 0) return `${d}d ${h}h`
  if (h > 0) return `${h}h ${m}m`
  return `${m}m`
}

type PlanWindow = { label?: string; percentUsed?: number; resetsAt?: string }

// The app's usage card, per-model weekly limits (Fable) included.
const fromApp = async ($: Engine): Promise<Limit[]> => {
  try {
    const r = await $.mcp.call('ccd_session_mgmt', 'get_usage', {})
    if (r.isError) return []
    const block = r.content.find(c => c.type === 'text') as { text?: string } | undefined
    const parsed = JSON.parse(block?.text ?? '{}') as { plan?: { status?: string; windows?: PlanWindow[] } }
    const windows = parsed.plan?.status === 'ok' ? parsed.plan.windows ?? [] : []
    return windows
      .filter(w => typeof w.percentUsed === 'number')
      .map(w => ({ kind: 'app', label: w.label, percentUsed: w.percentUsed as number, resetsAt: w.resetsAt }))
  } catch {
    return []
  }
}

// Fallback: the session's own figures (5-hour and weekly only).
const fromSession = async ($: Engine): Promise<Limit[]> => {
  const { rateLimits } = await $.session.usage()
  return rateLimits.map(l => ({ kind: l.kind, percentUsed: l.percentUsed, resetsAt: l.resetsAt }))
}

const refresh = async ($: Engine) => {
  let found = await fromApp($)
  if (found.length === 0) found = await fromSession($)
  if (found.length === 0) return
  const next = [...found].sort((a, b) => rank(shortName(a)) - rank(shortName(b)))
  await update($, limits, () => next)
  await $.store.set('limits', next)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    // Show the last known figures at once, from any earlier session.
    const saved = (await $.store.get('limits')) as Limit[] | undefined
    if (Array.isArray(saved) && saved.length > 0) {
      await update($, limits, () => saved)
    }
    await refresh($)
    // Re-read every minute so the figures and countdowns stay current.
    $.clock.every(60_000, () => {
      void refresh($).then(() => update($, tick, n => n + 1))
    })
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    await refresh($)
    return result
  })

  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    const list = await read($, limits)
    await read($, tick)
    if (list.length === 0) return next(e)

    const now = await $.clock.now()
    const parts = list.map(l => ({
      name: shortName(l),
      pct: l.percentUsed,
      left: until(l.resetsAt, now),
    }))
    const show = (p: (typeof parts)[number], withLeft: boolean) =>
      `${p.name} ${Math.round(p.pct)}%${withLeft && p.left ? ` · ${p.left}` : ''}`

    const forms = [
      parts.map(p => show(p, true)).join('  |  '),
      parts.map(p => show(p, p.name !== 'Week')).join(' | '),
      parts.map(p => show(p, false)).join(' | '),
    ]
    const text = forms.find(f => f.length <= e.props.maxColumns)
    if (text === undefined) return next(e)

    const worst = Math.max(...parts.map(p => p.pct))
    const color = worst >= 90 ? 'red' : worst >= 75 ? 'yellow' : undefined
    const { Text } = $.ui.resolve(e)

    return color ? <Text color={color}>{text}</Text> : <Text dimColor>{text}</Text>
  })
}
