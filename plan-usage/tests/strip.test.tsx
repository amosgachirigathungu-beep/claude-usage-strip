import { expect, test } from 'claude-code/testing'

const NOW = Date.parse('2026-12-12T10:51:00Z')
const SESSION_LIMITS = [
  { kind: 'seven_day', percentUsed: 40, resetsAt: '2026-12-18T14:00:00Z' },
  { kind: 'five_hour', percentUsed: 21, resetsAt: '2026-12-12T13:50:00Z' },
]
const APP_USAGE = {
  plan: {
    status: 'ok',
    windows: [
      { label: '5-hour limit', percentUsed: 21, resetsAt: '2026-12-12T13:50:00Z' },
      { label: 'Weekly · all models', percentUsed: 40, resetsAt: '2026-12-18T14:00:00Z' },
      { label: 'Weekly · Fable', percentUsed: 25, resetsAt: '2026-12-18T14:00:00Z' },
    ],
  },
}

const stub = (on: any, appWorks: boolean) => {
  on('clock.now', () => ({ value: NOW }))
  on('clock.every', () => ({ value: undefined }))
  on('store.get', () => ({ value: undefined }))
  on('store.set', () => ({ value: undefined }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 400000 }, rateLimits: SESSION_LIMITS } }))
  on('mcp.call', () =>
    appWorks
      ? { value: { isError: false, content: [{ type: 'text', text: JSON.stringify(APP_USAGE) }] } }
      : { value: { isError: true, content: [{ type: 'text', text: 'not connected' }] } },
  )
  on('session.start', (_: unknown, e: object) => ({ ...e, cwd: '/tmp' }))
}

const drawn = async ($: any, surface: 'terminal' | 'desktop', maxColumns: number) => {
  await $.session.start({ source: 'startup', cwd: '/tmp' })
  const ui = await $.ui.mount({ plugin: 'plan-usage', surface, component: 'BesidePrompt', props: { maxColumns, floatRows: 0, floatColumns: 0 } })
  const text = JSON.stringify(await ui.find({ type: 'Text' }))
  await ui.unmount()
  return text
}

for (const surface of ['terminal', 'desktop'] as const) {
  test(`${surface}: 5h, Week and Fable with countdowns`, async ($, on) => {
    stub(on, true)
    const text = await drawn($, surface, 80)
    expect(text.indexOf('5h 21% · 2h 59m  |  Week 40% · 6d 3h  |  Fable 25% · 6d 3h')).toBeGreaterThan(-1)
  })

  test(`${surface}: narrower gutter drops the repeated weekly countdown`, async ($, on) => {
    stub(on, true)
    const text = await drawn($, surface, 50)
    expect(text.indexOf('5h 21% · 2h 59m | Week 40% | Fable 25% · 6d 3h')).toBeGreaterThan(-1)
  })

  test(`${surface}: narrowest form is percentages only`, async ($, on) => {
    stub(on, true)
    const text = await drawn($, surface, 30)
    expect(text.indexOf('5h 21% | Week 40% | Fable 25%')).toBeGreaterThan(-1)
  })

  test(`${surface}: falls back to 5h and Week if the app can't be read`, async ($, on) => {
    stub(on, false)
    const text = await drawn($, surface, 80)
    expect(text.indexOf('5h 21% · 2h 59m  |  Week 40% · 6d 3h')).toBeGreaterThan(-1)
  })
}
