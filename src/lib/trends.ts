import { AGENTS, hash, mulberry32 } from './mock'

/**
 * Daily call activity behind the metric tiles, heatmap and trend charts.
 * These are telephony-level totals (every call, not just analysed ones), so they're mocked separately from
 * the demo sessions. Values are keyed by date, so a day always shows the same numbers.
 */
export interface DayActivity {
  /** Local midnight of the day. */
  day: number
  connected: number
  /** Connected calls by how they ended: completed + abandoned + transferred = connected. */
  completed: number
  abandoned: number
  transferred: number
  /** Voice-only figures (web chat has no talk time or early exits). */
  voiceConnected: number
  earlyExit: number
  voiceTalkSec: number
}

/** Days shown in charts. Twice as many are generated so the tiles can compare with the period before. */
export const TREND_DAYS = 90
const DAY = 86_400_000

interface Profile {
  weekday: number
  weekend: number
  voiceShare: number
  abandon: number
  transfer: number
  earlyExit: number
  talkSec: number
}

const PROFILES: Record<string, Profile> = {
  agt_booker: { weekday: 44, weekend: 10, voiceShare: 0.82, abandon: 0.055, transfer: 0.13, earlyExit: 0.05, talkSec: 172 },
  agt_afterhours: { weekday: 12, weekend: 24, voiceShare: 0.9, abandon: 0.08, transfer: 0.18, earlyExit: 0.06, talkSec: 190 },
  agt_reminder: { weekday: 22, weekend: 0, voiceShare: 1, abandon: 0.05, transfer: 0.05, earlyExit: 0.045, talkSec: 96 },
}
// Mon..Sun nudges, so the lines show a weekly rhythm.
const DOW_RATE = [0.12, 0.06, 0, -0.04, -0.1, 0.08, 0.14]
const DOW_TALK = [1.06, 1.03, 1, 0.98, 0.93, 0.9, 0.92]

export function startOfDay(ts: number): number {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** Monday = 0 … Sunday = 6. */
export const mondayIndex = (ts: number) => (new Date(ts).getDay() + 6) % 7

export const isoDay = (ts: number) => {
  const d = new Date(ts)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 180 days up to and including today (today counts only the part of the day that has passed). */
export function dailyActivity(agentId: string, now: number): DayActivity[] {
  const today = startOfDay(now)
  const agents = agentId === 'all' ? AGENTS.map((a) => a.id) : [agentId]
  const total = TREND_DAYS * 2
  const out: DayActivity[] = []
  for (let i = total - 1; i >= 0; i--) {
    // Step by calendar day so DST changes don't shift the bucket.
    const d = new Date(today)
    d.setDate(d.getDate() - i)
    const day = d.getTime()
    const dow = mondayIndex(day)
    const progress = (total - 1 - i) / (total - 1)
    const elapsed = i === 0 ? Math.max(0.05, (now - today) / DAY) : 1
    const row: DayActivity = { day, connected: 0, completed: 0, abandoned: 0, transferred: 0, voiceConnected: 0, earlyExit: 0, voiceTalkSec: 0 }
    for (const id of agents) {
      const p = PROFILES[id]
      if (!p) continue
      const rng = mulberry32(hash(`${id}:${isoDay(day)}`))
      const base = dow >= 5 ? p.weekend : p.weekday
      const connected = Math.round(base * (0.7 + progress * 0.5) * (0.85 + rng() * 0.3) * elapsed)
      const wave = 1 + DOW_RATE[dow] + (rng() - 0.5) * 0.25
      const abandoned = Math.round(connected * p.abandon * wave)
      const transferred = Math.round(connected * p.transfer * (2 - wave) * (0.9 + rng() * 0.2))
      const voice = Math.round(connected * p.voiceShare)
      row.connected += connected
      row.abandoned += abandoned
      row.transferred += transferred
      row.completed += Math.max(0, connected - abandoned - transferred)
      row.voiceConnected += voice
      row.earlyExit += Math.round(voice * p.earlyExit * wave)
      row.voiceTalkSec += Math.round(voice * p.talkSec * DOW_TALK[dow] * (0.92 + rng() * 0.16))
    }
    out.push(row)
  }
  return out
}

/** "2:41" style minutes:seconds. */
export function fmtClock(sec: number): string {
  const s = Math.round(sec)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** "3 min 24 s" style, rounded to whole seconds. */
export function fmtTalk(sec: number | null): string {
  if (sec === null) return '—'
  const s = Math.round(sec)
  return s >= 60 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s` : `${s} s`
}
