export type Limit = { kind: string; label?: string; percentUsed: number; resetsAt?: string }

declare module 'claude-code' {
  interface PluginState {
    'plan-usage': { limits: Limit[]; tick: number }
  }
}
