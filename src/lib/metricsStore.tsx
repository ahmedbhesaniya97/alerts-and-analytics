import { createContext, useContext, useState, type ReactNode } from 'react'
import { BUILTIN_METRICS, type MetricDef } from './metrics'

/** The metrics shown on Analytics: built-ins (which can be hidden) plus the user's custom ones. Saved in this browser. */
interface Saved {
  custom: MetricDef[]
  hidden: string[]
}

const KEY = 'voice-analytics-metrics'

function load(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null
    if (raw && Array.isArray(raw.custom) && Array.isArray(raw.hidden)) return raw
  } catch {
    // Unreadable or blocked storage: start fresh.
  }
  return { custom: [], hidden: [] }
}

interface MetricsStore {
  /** Visible metrics, built-ins first. */
  metrics: MetricDef[]
  hiddenBuiltins: MetricDef[]
  saveMetric: (m: MetricDef) => void
  /** Custom metrics are deleted; built-ins are hidden and can be added back. */
  removeMetric: (id: string) => void
  restoreBuiltin: (id: string) => void
}

const Ctx = createContext<MetricsStore | null>(null)

export function MetricsProvider({ children }: { children: ReactNode }) {
  const [saved, setSaved] = useState<Saved>(load)
  const update = (fn: (s: Saved) => Saved) =>
    setSaved((prev) => {
      const next = fn(prev)
      try {
        localStorage.setItem(KEY, JSON.stringify(next))
      } catch {
        // The change still applies for this visit.
      }
      return next
    })

  const store: MetricsStore = {
    metrics: [...BUILTIN_METRICS.filter((m) => !saved.hidden.includes(m.id)), ...saved.custom],
    hiddenBuiltins: BUILTIN_METRICS.filter((m) => saved.hidden.includes(m.id)),
    saveMetric: (m) => update((s) => ({ ...s, custom: s.custom.some((x) => x.id === m.id) ? s.custom.map((x) => (x.id === m.id ? m : x)) : [...s.custom, m] })),
    removeMetric: (id) => update((s) => (BUILTIN_METRICS.some((m) => m.id === id) ? { ...s, hidden: [...new Set([...s.hidden, id])] } : { ...s, custom: s.custom.filter((m) => m.id !== id) })),
    restoreBuiltin: (id) => update((s) => ({ ...s, hidden: s.hidden.filter((h) => h !== id) })),
  }
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>
}

export function useMetrics(): MetricsStore {
  const s = useContext(Ctx)
  if (!s) throw new Error('useMetrics needs MetricsProvider')
  return s
}
