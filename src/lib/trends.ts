import { AGENTS, hash, mulberry32 } from './mock'

/**
 * Call activity for the Trends and heatmap cards: dialled, connected, transferred and talk time per day.
 * These are telephony-level totals (every call, not just analysed ones), so they're mocked separately from
 * the demo sessions. Values are keyed by date, so a day always shows the same numbers.
 */
export interface DayActivity {
  /** Local midnight of the day. */
  day: number
  dialled: number
  connected: number
  transferred: number
  /** Total talk time of connected calls, in seconds. */
  talkSec: number
}

export const TREND_DAYS = 90
const DAY = 86_400_000

interface Profile {
  /** Calls dialled on a weekday / weekend day at the start of the window. */
  weekday: number
  weekend: number
  connectRate: number
  transferRate: number
  talkSec: number
}

const PROFILES: Record<string, Profile> = {
  agt_booker: { weekday: 60, weekend: 14, connectRate: 0.71, transferRate: 0.13, talkSec: 214 },
  agt_afterhours: { weekday: 18, weekend: 34, connectRate: 0.66, transferRate: 0.21, talkSec: 252 },
  agt_reminder: { weekday: 42, weekend: 0, connectRate: 0.47, transferRate: 0.05, talkSec: 96 },
}
// Mon..Sun nudges, so the lines show a weekly rhythm.
const DOW_RATE = [0.03, 0.02, 0.01, -0.01, -0.03, -0.02, 0.01]
const DOW_TALK = [1.06, 1.03, 1, 0.98, 0.93, 0.9, 0.92]

export function startOfDay(ts: number): number {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** Monday = 0 … Sunday = 6. */
export const mondayIndex = (ts: number) => (new Date(ts).getDay() + 6) % 7

const isoDay = (ts: number) => {
  const d = new Date(ts)
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

/** The last 90 days up to and including today (today counts only the part of the day that has passed). */
export function dailyActivity(agentId: string, now: number): DayActivity[] {
  const today = startOfDay(now)
  const agents = agentId === 'all' ? AGENTS.map((a) => a.id) : [agentId]
  const out: DayActivity[] = []
  for (let i = TREND_DAYS - 1; i >= 0; i--) {
    // Step by calendar day so DST changes don't shift the bucket.
    const d = new Date(today)
    d.setDate(d.getDate() - i)
    const day = d.getTime()
    const dow = mondayIndex(day)
    const progress = (TREND_DAYS - 1 - i) / (TREND_DAYS - 1)
    const elapsed = i === 0 ? Math.max(0.05, (now - today) / DAY) : 1
    const row: DayActivity = { day, dialled: 0, connected: 0, transferred: 0, talkSec: 0 }
    for (const id of agents) {
      const p = PROFILES[id]
      if (!p) continue
      const rng = mulberry32(hash(`${id}:${isoDay(day)}`))
      const base = dow >= 5 ? p.weekend : p.weekday
      const dialled = Math.round(base * (0.75 + progress * 0.45) * (0.85 + rng() * 0.3) * elapsed)
      const rate = Math.min(0.95, Math.max(0.2, p.connectRate + DOW_RATE[dow] + (rng() - 0.5) * 0.03 + progress * 0.015))
      const connected = Math.round(dialled * rate)
      const transferred = Math.round(connected * p.transferRate * (0.85 + rng() * 0.3))
      const talk = p.talkSec * DOW_TALK[dow] * (0.92 + rng() * 0.16)
      row.dialled += dialled
      row.connected += connected
      row.transferred += transferred
      row.talkSec += Math.round(connected * talk)
    }
    out.push(row)
  }
  return out
}

export interface TrendTotals {
  dialled: number
  connected: number
  transferred: number
  talkSec: number
}

export function totals(rows: DayActivity[]): TrendTotals {
  return rows.reduce((t, r) => ({ dialled: t.dialled + r.dialled, connected: t.connected + r.connected, transferred: t.transferred + r.transferred, talkSec: t.talkSec + r.talkSec }), { dialled: 0, connected: 0, transferred: 0, talkSec: 0 })
}

export const ratio = (a: number, b: number) => (b ? a / b : null)

/** "3 min 24 s" style, rounded to whole seconds. */
export function fmtTalk(sec: number | null): string {
  if (sec === null) return '—'
  const s = Math.round(sec)
  return s >= 60 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s` : `${s} s`
}
