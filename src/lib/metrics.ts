import type { Session, TopicVersion, TopicValue } from '../types'
import { fmtNum } from './analytics'
import { hash, hash01, mulberry32 } from './mock'
import type { Index } from './store'
import { fmtClock, isoDay, mondayIndex, type DayActivity } from './trends'

/**
 * A metric is one number per day, shown as a tile, a heatmap and a trend chart.
 * Built-in metrics read call outcomes; custom ones can also read a disposition.
 */
export type MetricFormat = 'count' | 'percent' | 'duration' | 'number'
export type CallEvent = 'connected' | 'completed' | 'abandoned' | 'transferred' | 'early_exit' | 'talk_time'
/** count = calls per day · share = % of calls · average = mean value (numbers and talk time). */
export type MetricAs = 'count' | 'share' | 'average'

export type MetricSource =
  | { kind: 'call'; event: CallEvent; as: MetricAs }
  /** `match`: the answer to count (an option, 'true' / 'false', or '*' for any answer). Ignored for averages. */
  | { kind: 'disposition'; topicId: string; match: string; as: MetricAs }

export interface MetricDef {
  id: string
  name: string
  description: string
  source: MetricSource
  builtin?: boolean
  /** Per day (default) or per answer of a disposition. */
  groupBy?: GroupBy
  /** One series per answer of a disposition. */
  splitBy?: SplitBy
  /** The chart the trend card opens with. */
  chart?: ChartKind
}

export type ChartKind = 'heatmap' | 'line' | 'area' | 'column' | 'bar' | 'stacked' | 'pie' | 'donut' | 'table'

export const CALL_EVENTS: Record<CallEvent, { label: string; help: string; voice: boolean; better: 'up' | 'down' | null; allowed: MetricAs[] }> = {
  connected: { label: 'Connected conversations', help: 'Calls and chats where the caller reached the agent.', voice: false, better: 'up', allowed: ['count'] },
  completed: { label: 'Completed by AI', help: 'Conversations the AI handled to the end, with no transfer.', voice: false, better: 'up', allowed: ['share', 'count'] },
  abandoned: { label: 'Abandoned at AI', help: 'The caller left before the AI finished.', voice: false, better: 'down', allowed: ['share', 'count'] },
  transferred: { label: 'Transferred', help: 'Handed over to a person.', voice: false, better: 'down', allowed: ['share', 'count'] },
  early_exit: { label: 'Early exit rate', help: 'Voice calls that hung up in the first 15 seconds.', voice: true, better: 'down', allowed: ['share', 'count'] },
  talk_time: { label: 'Average talk time', help: 'How long connected voice calls lasted.', voice: true, better: null, allowed: ['average'] },
}

export const AS_LABEL: Record<MetricAs, string> = { count: 'Number of calls', share: 'Share of calls (%)', average: 'Average' }

export const BUILTIN_METRICS: MetricDef[] = [
  { id: 'm_connected', name: 'Connected conversations', description: CALL_EVENTS.connected.help, source: { kind: 'call', event: 'connected', as: 'count' }, builtin: true },
  { id: 'm_completed', name: 'Completed by AI', description: CALL_EVENTS.completed.help, source: { kind: 'call', event: 'completed', as: 'share' }, builtin: true },
  { id: 'm_abandoned', name: 'Abandoned at AI', description: CALL_EVENTS.abandoned.help, source: { kind: 'call', event: 'abandoned', as: 'share' }, builtin: true },
  { id: 'm_transferred', name: 'Transferred', description: CALL_EVENTS.transferred.help, source: { kind: 'call', event: 'transferred', as: 'share' }, builtin: true },
  { id: 'm_early_exit', name: 'Early exit rate', description: CALL_EVENTS.early_exit.help, source: { kind: 'call', event: 'early_exit', as: 'share' }, builtin: true },
  { id: 'm_talk_time', name: 'Average talk time', description: CALL_EVENTS.talk_time.help, source: { kind: 'call', event: 'talk_time', as: 'average' }, builtin: true },
]

export function metricFormat(def: MetricDef): MetricFormat {
  const s = def.source
  if (s.as === 'count') return 'count'
  if (s.as === 'share') return 'percent'
  return s.kind === 'call' ? 'duration' : 'number'
}

export const isVoiceOnly = (def: MetricDef) => def.source.kind === 'call' && CALL_EVENTS[def.source.event].voice

/** Whether a rise is good news, for colouring the comparison. */
export function better(def: MetricDef): 'up' | 'down' | null {
  return def.source.kind === 'call' ? CALL_EVENTS[def.source.event].better : null
}

/** Answers a disposition metric can count, for the builder. */
export function matchOptions(v: TopicVersion): { value: string; label: string }[] {
  if (v.type === 'boolean') return [{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }]
  if (v.type === 'enum' || v.type === 'multi_select') return v.options.map((o) => ({ value: o, label: o }))
  if (v.type === 'text') return [{ value: '*', label: 'Any answer' }]
  return []
}

export const allowedAs = (v: TopicVersion): MetricAs[] => (v.type === 'number' ? ['average'] : ['share', 'count'])

// ───────────── values ─────────────
export interface DayValue {
  day: number
  num: number
  den: number
  /** null when there's nothing to divide by. */
  value: number | null
}

function matches(value: TopicValue, match: string): boolean {
  if (value === null) return false
  if (match === '*') return Array.isArray(value) ? value.length > 0 : String(value).trim() !== ''
  if (typeof value === 'boolean') return String(value) === match
  if (Array.isArray(value)) return value.includes(match)
  return String(value) === match
}

/**
 * The disposition's real share (or mean) across the demo calls, used as the centre of its 180-day mock series.
 * Falls back to a stable made-up value when the field has no results yet.
 */
function dispositionBaseline(src: Extract<MetricSource, { kind: 'disposition' }>, index: Index): number {
  const results = (index.resultsByTopic.get(src.topicId) ?? []).filter((r) => r.status === 'success')
  if (src.as === 'average') {
    const nums = results.map((r) => r.value).filter((v): v is number => typeof v === 'number')
    if (nums.length) return nums.reduce((a, b) => a + b, 0) / nums.length
    const v = index.versionById.get(index.topicById.get(src.topicId)?.currentVersionId ?? '')
    return v && v.min !== null && v.max !== null ? (v.min + v.max) / 2 : 5
  }
  if (results.length >= 5) return results.filter((r) => matches(r.value, src.match)).length / results.length
  return 0.1 + hash01(`${src.topicId}:${src.match}`) * 0.5
}

const DOW_WAVE = [0.06, 0.03, 0, -0.02, -0.05, 0.04, 0.07]

export function metricSeries(def: MetricDef, rows: DayActivity[], index: Index): DayValue[] {
  const fmt = metricFormat(def)
  const s = def.source
  const base = s.kind === 'disposition' ? dispositionBaseline(s, index) : 0
  return rows.map((r) => {
    let num = 0
    let den = 1
    if (s.kind === 'call') {
      if (s.event === 'talk_time') {
        num = r.voiceTalkSec
        den = r.voiceConnected
      } else {
        const n = s.event === 'connected' ? r.connected : s.event === 'early_exit' ? r.earlyExit : r[s.event]
        num = n
        den = s.as === 'share' ? (s.event === 'early_exit' ? r.voiceConnected : r.connected) : 1
      }
    } else {
      const rng = mulberry32(hash(`${s.topicId}:${s.match}:${isoDay(r.day)}`))
      const wave = 1 + DOW_WAVE[mondayIndex(r.day)] + (rng() - 0.5) * 0.3
      if (s.as === 'average') {
        num = base * (1 + (wave - 1) * 0.5) * r.connected
        den = r.connected
      } else {
        num = Math.round(r.connected * Math.min(1, Math.max(0, base * wave)))
        den = s.as === 'share' ? r.connected : 1
      }
    }
    const value = fmt === 'count' ? num : den ? (fmt === 'percent' ? (num / den) * 100 : num / den) : null
    return { day: r.day, num, den, value }
  })
}

/** One number for a run of days: a total for counts, otherwise the overall share or average. */
export function aggregate(def: MetricDef, days: DayValue[]): number | null {
  const num = days.reduce((a, d) => a + d.num, 0)
  const den = days.reduce((a, d) => a + d.den, 0)
  const fmt = metricFormat(def)
  if (fmt === 'count') return num
  if (!den) return null
  return fmt === 'percent' ? (num / den) * 100 : num / den
}

export function fmtMetric(def: MetricDef, v: number | null, index?: Index): string {
  if (v === null) return '—'
  const fmt = metricFormat(def)
  if (fmt === 'count') return fmtNum(Math.round(v))
  if (fmt === 'percent') return `${v < 10 ? v.toFixed(1) : Math.round(v)}%`
  if (fmt === 'duration') return fmtClock(v)
  const s = def.source
  const unit = s.kind === 'disposition' && index ? (index.versionById.get(index.topicById.get(s.topicId)?.currentVersionId ?? '')?.unit ?? '') : ''
  return `${fmtNum(Math.round(v * 10) / 10)}${unit ? ` ${unit}` : ''}`
}

/** Heatmap legend words for this kind of metric. */
export function legendWords(def: MetricDef): [string, string] {
  const fmt = metricFormat(def)
  if (fmt === 'count') return ['fewer', 'more']
  if (fmt === 'duration') return ['shorter', 'longer']
  return ['lower', 'higher']
}

/** "Average talk time, per day" style subtitle. */
export function perDayText(def: MetricDef): string {
  const fmt = metricFormat(def)
  return fmt === 'count' ? `${def.name} per day` : `${def.name}, per day`
}

// ───────────── group by / split by ─────────────
/**
 * A metric can be grouped by time (per day, the default) or by a disposition's answers, and split into one
 * series per answer of a disposition. `topic:<id>` names the disposition; the metric's own field is allowed
 * ("its own answers": e.g. the share of each booking type).
 */
export type GroupBy = 'time' | `topic:${string}`
export type SplitBy = 'none' | `topic:${string}`

export interface Segment {
  key: string
  label: string
}

export interface Breakdown {
  /** null = grouped by time. */
  group: Segment[] | null
  split: Segment[] | null
  groupName: string
  splitName: string
  /** `${groupKey}|${splitKey}` ('' for an unused side) → 180 daily values. */
  cells: Map<string, DayValue[]>
}

export const cellKey = (g: string, s: string) => `${g}|${s}`
const topicOf = (v: string | undefined) => (v && v.startsWith('topic:') ? v.slice(6) : null)
export const groupTopic = (def: MetricDef) => topicOf(def.groupBy)
export const splitTopic = (def: MetricDef) => topicOf(def.splitBy)
export const hasBreakdown = (def: MetricDef) => !!groupTopic(def) || !!splitTopic(def)

/** Dispositions with a fixed set of answers, which a metric can be grouped or split by. */
export const isCategorical = (v: TopicVersion) => v.type === 'boolean' || v.type === 'enum' || v.type === 'multi_select'

export function segmentsOf(v: TopicVersion): Segment[] {
  if (v.type === 'boolean') return [{ key: 'true', label: 'Yes' }, { key: 'false', label: 'No' }]
  return v.options.map((o) => ({ key: o, label: o }))
}

/** The answer keys a call gave for a disposition (none when it wasn't captured or was unknown). */
function answersOf(sessionId: string, topicId: string, index: Index): string[] {
  const r = (index.resultsBySession.get(sessionId) ?? []).find((x) => x.topicId === topicId && x.status === 'success')
  if (!r || r.value === null) return []
  if (Array.isArray(r.value)) return r.value
  return [String(r.value)]
}

/** One call's contribution to the metric, or null when the call doesn't count towards it. */
function sessionValue(def: MetricDef, s: Session, index: Index): { num: number; den: number } | null {
  const src = def.source
  if (src.kind === 'call') {
    const voice = s.channel !== 'web'
    if ((src.event === 'early_exit' || src.event === 'talk_time') && !voice) return null
    if (src.event === 'talk_time') return { num: s.durationSec, den: 1 }
    const hit =
      src.event === 'connected' ||
      (src.event === 'transferred' && s.endReason === 'transferred') ||
      (src.event === 'abandoned' && s.endReason === 'caller_hangup' && s.durationSec < 45) ||
      (src.event === 'completed' && s.endReason !== 'transferred' && !(s.endReason === 'caller_hangup' && s.durationSec < 45)) ||
      (src.event === 'early_exit' && s.durationSec < 15)
    return { num: hit ? 1 : 0, den: 1 }
  }
  const r = (index.resultsBySession.get(s.id) ?? []).find((x) => x.topicId === src.topicId && x.status === 'success')
  if (!r) return null
  if (src.as === 'average') return typeof r.value === 'number' ? { num: r.value, den: 1 } : null
  return { num: matches(r.value, src.match) ? 1 : 0, den: 1 }
}

/**
 * Splits the metric's daily series into cells. Each cell keeps the overall day-to-day movement, scaled by how
 * that group differs from the whole in the demo calls (its share of volume and its own rate or average).
 */
export function computeBreakdown(def: MetricDef, overall: DayValue[], sessions: Session[], index: Index): Breakdown | null {
  const gT = groupTopic(def)
  const sT = splitTopic(def)
  if (!gT && !sT) return null
  const versionOf = (t: string) => index.versionById.get(index.topicById.get(t)?.currentVersionId ?? '')
  const gV = gT ? versionOf(gT) : undefined
  const sV = sT ? versionOf(sT) : undefined
  if ((gT && !gV) || (sT && !sV)) return null
  const own = def.source.kind === 'disposition' && def.source.as !== 'average' ? def.source.topicId : null
  const dims = [gT, sT]
  const segs = [gV ? segmentsOf(gV) : [{ key: '', label: '' }], sV ? segmentsOf(sV) : [{ key: '', label: '' }]]

  let tNum = 0
  let tDen = 0
  const acc = new Map<string, { num: number; den: number }>()
  for (const g of segs[0]) for (const sp of segs[1]) acc.set(cellKey(g.key, sp.key), { num: 0, den: 0 })
  for (const s of sessions) {
    const sv = sessionValue(def, s, index)
    if (!sv) continue
    tNum += sv.num
    tDen += sv.den
    const ans = dims.map((t) => (t ? answersOf(s.id, t, index) : []))
    for (const g of segs[0])
      for (const sp of segs[1]) {
        let inDen = true
        let ownHit: boolean | null = null
        dims.forEach((t, d) => {
          if (!t) return
          const has = ans[d].includes(d === 0 ? g.key : sp.key)
          // Grouping by its own answers: every call counts, and the answer decides the hit.
          if (t === own) ownHit = (ownHit ?? true) && has
          else if (!has) inDen = false
        })
        if (!inDen) continue
        const c = acc.get(cellKey(g.key, sp.key))!
        c.den += sv.den
        c.num += ownHit === null ? sv.num : ownHit ? 1 : 0
      }
  }

  const fmt = metricFormat(def)
  const tRate = tDen ? tNum / tDen : 0
  const cells = new Map<string, DayValue[]>()
  for (const [key, c] of acc) {
    const cRate = c.den ? c.num / c.den : 0
    const days = overall.map((d) => {
      const rng = mulberry32(hash(`${def.source.kind}:${key}:${isoDay(d.day)}`))
      const noise = 0.92 + rng() * 0.16
      if (fmt === 'count') {
        const num = tNum ? Math.round(d.num * (c.num / tNum) * noise) : 0
        return { day: d.day, num, den: 1, value: num }
      }
      const den = tDen ? d.den * (c.den / tDen) : 0
      const dayRate = d.den ? d.num / d.den : 0
      const rate = tRate ? dayRate * (cRate / tRate) * noise : cRate
      const capped = fmt === 'percent' ? Math.min(1, rate) : rate
      const num = capped * den
      const value = den < 0.05 || !c.den ? null : fmt === 'percent' ? capped * 100 : capped
      return { day: d.day, num, den, value }
    })
    cells.set(key, days)
  }
  return { group: gV ? segmentsOf(gV) : null, split: sV ? segmentsOf(sV) : null, groupName: gV?.name ?? 'Day', splitName: sV?.name ?? '', cells }
}
