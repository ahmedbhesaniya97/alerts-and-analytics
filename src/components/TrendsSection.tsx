import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Highcharts from 'highcharts'
import HighchartsReact from 'highcharts-react-official'
import { AreaChart, BarChart3, BarChartHorizontal, Donut, Download, Grid3x3, Layers, LineChart, Maximize2, MoreHorizontal, PieChart, Plus, Table2 } from 'lucide-react'
import { PALETTE, fmtDate, fmtDateYear } from '../lib/analytics'
import {
  AS_LABEL,
  CALL_EVENTS,
  aggregate,
  allowedAs,
  better,
  cellKey,
  computeBreakdown,
  groupTopic,
  isCategorical,
  splitTopic,
  type Breakdown,
  type ChartKind,
  type GroupBy,
  type SplitBy,
  fmtMetric,
  isVoiceOnly,
  legendWords,
  matchOptions,
  metricFormat,
  metricSeries,
  perDayText,
  type CallEvent,
  type DayValue,
  type MetricAs,
  type MetricDef,
  type MetricSource,
} from '../lib/metrics'
import { useMetrics } from '../lib/metricsStore'
import { uid } from '../lib/mock'
import { useStore, type Index } from '../lib/store'
import { TREND_DAYS, dailyActivity, fmtClock, mondayIndex } from '../lib/trends'
import { Badge, Button, Drawer, Field, Modal, Segmented } from './ui'

const INK2 = '#4d4d4a'
const INK3 = '#8a8a85'
const GRID = '#ededea'
const FONT = "'Inter Variable', Inter, system-ui, sans-serif"
const ACCENT = '#2a78d6'
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const monthFmt = new Intl.DateTimeFormat('en-US', { month: 'short' })

/** Key metrics (tiles + heatmap of the picked one) and a trend chart per metric. Always the last 90 days. */
export function TrendsSection() {
  const { index, clock } = useStore()
  const { metrics, removeMetric } = useMetrics()
  // Recompute once per hour of the demo clock, not on every tick.
  const hour = Math.floor(clock / 3_600_000)
  const rows = useMemo(() => dailyActivity('all', clock), [hour]) // eslint-disable-line react-hooks/exhaustive-deps
  const series = useMemo(() => new Map(metrics.map((m) => [m.id, metricSeries(m, rows, index)])), [metrics, rows, index])
  const { state } = useStore()
  const breakdowns = useMemo(() => new Map(metrics.map((m) => [m.id, computeBreakdown(m, series.get(m.id)!, state.sessions, index)])), [metrics, series, state.sessions, index])

  const [pickedId, setPickedId] = useState<string | null>(null)
  const picked = metrics.find((m) => m.id === pickedId) ?? metrics[0]
  const [editing, setEditing] = useState<{ id: string | null; topicId?: string } | null>(null)

  // The Dispositions page links here with ?metric=<fieldId> to start a metric from that field.
  const [params, setParams] = useSearchParams()
  useEffect(() => {
    const topicId = params.get('metric')
    if (topicId) {
      setEditing({ id: null, topicId })
      setParams({}, { replace: true })
    }
  }, [params, setParams])

  return (
    <>
      <section id="metrics">
        <div style={{ marginTop: 28, marginBottom: 12 }}>
          <h2 className="section-title" style={{ margin: 0 }}>
            Key metrics
          </h2>
          <div className="section-sub" style={{ margin: '4px 0 0' }}>
            Last {TREND_DAYS} days, compared with the {TREND_DAYS} days before. Pick a metric to see it day by day, or add your own from a disposition.
          </div>
        </div>
        <div className="trends-grid">
          <div className="card metric-board">
            {metrics.map((m) => (
              <MetricTile
                key={m.id}
                def={m}
                days={series.get(m.id)!}
                bd={breakdowns.get(m.id) ?? null}
                index={index}
                on={picked?.id === m.id}
                onPick={() => setPickedId(m.id)}
                onEdit={m.builtin ? undefined : () => setEditing({ id: m.id })}
                onRemove={() => removeMetric(m.id)}
              />
            ))}
            <button className="metric-add" onClick={() => setEditing({ id: null })}>
              <Plus size={14} /> Add metric
            </button>
          </div>
          {picked ? <MetricCard key={picked.id} def={picked} days={series.get(picked.id)!} bd={breakdowns.get(picked.id) ?? null} index={index} defaultView="heatmap" /> : <div className="card" />}
        </div>
      </section>

      {metrics.length > 0 && (
        <section id="trends">
          <div style={{ marginTop: 28, marginBottom: 12 }}>
            <h2 className="section-title" style={{ margin: 0 }}>
              Trends
            </h2>
            <div className="section-sub" style={{ margin: '4px 0 0' }}>
              Each metric per day for the last {TREND_DAYS} days.
            </div>
          </div>
          <div className="grid two">
            {metrics.map((m) => (
              <MetricCard key={`${m.id}:${m.chart ?? ''}`} def={m} days={series.get(m.id)!} bd={breakdowns.get(m.id) ?? null} index={index} />
            ))}
          </div>
        </section>
      )}

      {editing && <MetricDrawer id={editing.id} topicId={editing.topicId} rows={rows} onClose={() => setEditing(null)} onSaved={(id) => setPickedId(id)} />}
    </>
  )
}

// ───────────── tiles ─────────────
function comparison(def: MetricDef, now: number | null, before: number | null): { text: string; tone: '' | 'good' | 'bad' } {
  if (now === null || before === null) return { text: 'No prior period', tone: '' }
  const fmt = metricFormat(def)
  let d: number
  let text: string
  if (fmt === 'count') {
    if (!before) return { text: 'No prior period', tone: '' }
    d = ((now - before) / before) * 100
    text = `${Math.abs(d).toFixed(Math.abs(d) < 10 ? 1 : 0)}%`
  } else if (fmt === 'percent') {
    d = now - before
    text = `${Math.abs(d).toFixed(1)} pts`
  } else if (fmt === 'duration') {
    d = now - before
    text = fmtClock(Math.abs(d))
  } else {
    d = now - before
    text = `${Math.round(Math.abs(d) * 10) / 10}`
  }
  const flat = fmt === 'duration' ? Math.abs(d) < 1 : Math.abs(d) < 0.05
  if (flat) return { text: 'No change vs prior 90 days', tone: '' }
  const dir = better(def)
  const tone = dir === null ? '' : (d > 0) === (dir === 'up') ? 'good' : 'bad'
  return { text: `${d > 0 ? '▲' : '▼'} ${text} vs prior 90 days`, tone }
}

function MetricTile({ def, days, bd, index, on, onPick, onEdit, onRemove }: { def: MetricDef; days: DayValue[]; bd: Breakdown | null; index: Index; on: boolean; onPick: () => void; onEdit?: () => void; onRemove: () => void }) {
  const [menu, setMenu] = useState(false)
  const now = aggregate(def, days.slice(-TREND_DAYS))
  const before = aggregate(def, days.slice(0, -TREND_DAYS))
  const cmp = comparison(def, now, before)
  return (
    <div className={`metric-tile ${on ? 'on' : ''}`}>
      <button className="metric-tile-main" onClick={onPick} aria-pressed={on} title={def.description || undefined}>
        <span className="metric-tile-name">
          <span className="dotted">{def.name}</span>
          {isVoiceOnly(def) && <Badge tone="outline">Voice</Badge>}
          {!def.builtin && <Badge tone="info">Custom</Badge>}
        </span>
        <span className="metric-tile-value">{fmtMetric(def, now, index)}</span>
        <span className={`metric-tile-cmp ${cmp.tone}`}>{cmp.text}</span>
        {bd && <span className="metric-tile-by">{breakdownShort(def, bd)}</span>}
      </button>
      <div className="metric-tile-menu">
        <Button variant="ghost" icon aria-label={`Options for ${def.name}`} aria-expanded={menu} onClick={() => setMenu((v) => !v)}>
          <MoreHorizontal size={14} />
        </Button>
        {menu && (
          <>
            <div className="menu-scrim" onClick={() => setMenu(false)} />
            <div className="menu" role="menu">
              {onEdit && (
                <button role="menuitem" onClick={() => (setMenu(false), onEdit())}>
                  Edit metric
                </button>
              )}
              <button role="menuitem" className="danger" onClick={() => (setMenu(false), onRemove())}>
                {def.builtin ? 'Hide metric' : 'Delete metric'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// ───────────── one metric: heatmap / line / bars / table ─────────────
type View = ChartKind
const VIEWS: { value: View; label: string; icon: typeof Grid3x3 }[] = [
  { value: 'heatmap', label: 'Heatmap', icon: Grid3x3 },
  { value: 'line', label: 'Line', icon: LineChart },
  { value: 'area', label: 'Area', icon: AreaChart },
  { value: 'column', label: 'Columns', icon: BarChart3 },
  { value: 'bar', label: 'Bars', icon: BarChartHorizontal },
  { value: 'stacked', label: 'Stacked', icon: Layers },
  { value: 'pie', label: 'Pie', icon: PieChart },
  { value: 'donut', label: 'Donut', icon: Donut },
  { value: 'table', label: 'Table', icon: Table2 },
]

interface Week {
  /** Monday of the week. */
  start: number
  /** Mon..Sun; null when the day is outside the 90 days. */
  days: (DayValue | null)[]
}

function toWeeks(days: DayValue[]): Week[] {
  const weeks: Week[] = []
  for (const r of days) {
    const dow = mondayIndex(r.day)
    if (!weeks.length || dow === 0) {
      const monday = new Date(r.day)
      monday.setDate(monday.getDate() - dow)
      weeks.push({ start: monday.getTime(), days: Array(7).fill(null) })
    }
    weeks[weeks.length - 1].days[dow] = r
  }
  return weeks
}

/**
 * Chart types that make sense for this metric. Pie, donut and stacked need parts of a whole:
 * counts, or a field's own answers (their shares add up to 100%).
 */
function viewsFor(def: MetricDef, bd: Breakdown | null): View[] {
  if (!bd) return ['heatmap', 'line', 'area', 'column', 'table']
  const whole = (t: string | null) => metricFormat(def) === 'count' || (!!t && t === ownTopic(def))
  if (!bd.group) return ['line', 'area', ...(whole(splitTopic(def)) ? (['stacked'] as View[]) : []), 'table']
  if (!bd.split) return ['column', 'bar', ...(whole(groupTopic(def)) ? (['pie', 'donut'] as View[]) : []), 'table']
  return ['column', 'bar', ...(whole(splitTopic(def)) ? (['stacked'] as View[]) : []), 'table']
}

/** The view to show: the one picked on the card, else the metric's saved chart, else the first that fits. */
function pickView(def: MetricDef, allowed: View[], chosen: View | null): View {
  if (chosen && allowed.includes(chosen)) return chosen
  if (def.chart && allowed.includes(def.chart)) return def.chart
  return allowed.includes('line') ? 'line' : allowed[0]
}

const ownTopic = (def: MetricDef) => (def.source.kind === 'disposition' && def.source.as !== 'average' ? def.source.topicId : null)

function breakdownShort(def: MetricDef, bd: Breakdown): string {
  const g = bd.group ? (groupTopic(def) === ownTopic(def) ? 'answer' : bd.groupName) : null
  const sp = bd.split ? (splitTopic(def) === ownTopic(def) ? 'answer' : bd.splitName) : null
  return [g && `By ${g}`, sp && `split by ${sp}`].filter(Boolean).join(', ').replace(/^split/, 'Split')
}

function subtitle(def: MetricDef, bd: Breakdown | null): string {
  if (!bd) return `${perDayText(def)}, last ${TREND_DAYS} days`
  const by = breakdownShort(def, bd)
  return `${bd.group ? def.name : perDayText(def)} · ${by.charAt(0).toLowerCase()}${by.slice(1)}, last ${TREND_DAYS} days`
}

function MetricCard({ def, days: all, bd, index, defaultView }: { def: MetricDef; days: DayValue[]; bd: Breakdown | null; index: Index; defaultView?: View }) {
  const [chosen, setView] = useState<View | null>(defaultView ?? null)
  const allowed = viewsFor(def, bd)
  const view = pickView(def, allowed, chosen)
  const [expanded, setExpanded] = useState(false)
  const days = useMemo(() => all.slice(-TREND_DAYS), [all])
  const weeks = useMemo(() => toWeeks(days), [days])
  const sub = subtitle(def, bd)
  const [lo, hi] = legendWords(def)

  const download = () => {
    const lines = bd ? [`Date,${csv(bd.group ? bd.groupName : '')},${csv(bd.splitName)},${csv(def.name)}`] : [`Date,Weekday,${csv(def.name)},Numerator,Denominator`]
    if (bd) {
      for (const g of bd.group ?? [{ key: '', label: '' }])
        for (const sp of bd.split ?? [{ key: '', label: '' }])
          for (const r of bd.cells.get(cellKey(g.key, sp.key))!.slice(-TREND_DAYS)) lines.push([new Date(r.day).toISOString().slice(0, 10), csv(g.label), csv(sp.label), r.value === null ? '' : Math.round(r.value * 100) / 100].join(','))
    } else for (const r of days) lines.push([new Date(r.day).toISOString().slice(0, 10), WEEKDAYS[mondayIndex(r.day)], r.value === null ? '' : Math.round(r.value * 100) / 100, Math.round(r.num * 100) / 100, r.den].join(','))
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${def.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-90d.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const toolbar = (
    <div className="row heat-tools">
      {view === 'heatmap' && (
        <span className="heat-legend" aria-hidden>
          {lo}
          <i style={{ background: `linear-gradient(90deg, ${heatColor(0)}, ${heatColor(1)})` }} />
          {hi}
        </span>
      )}
      <div className="seg icon-seg" role="radiogroup" aria-label="View">
        {VIEWS.filter((v) => allowed.includes(v.value)).map(({ value, label, icon: Icon }) => (
          <button key={value} role="radio" aria-checked={view === value} aria-label={label} title={label} className={view === value ? 'on' : ''} onClick={() => setView(value)}>
            <Icon size={14} />
          </button>
        ))}
      </div>
      <Button variant="ghost" icon aria-label="Download CSV" title="Download CSV" onClick={download}>
        <Download size={14} />
      </Button>
      {!expanded && (
        <Button variant="ghost" icon aria-label="Expand" title="Expand" onClick={() => setExpanded(true)}>
          <Maximize2 size={14} />
        </Button>
      )}
    </div>
  )

  const body = (big: boolean) =>
    bd ? (
      <BreakdownBody def={def} bd={bd} view={view} index={index} height={big ? 420 : 260} />
    ) : (
    <>
      {view === 'heatmap' && <Heatmap def={def} weeks={weeks} index={index} big={big} />}
      {(view === 'line' || view === 'area' || view === 'column') && <HighchartsReact highcharts={Highcharts} options={seriesOptions(def, days, index, view, big ? 420 : 260)} immutable />}
      {view === 'table' && <WeekTable def={def} weeks={weeks} index={index} />}
    </>
    )

  return (
    <>
      <div className="card metric-card">
        <div className="card-head heat-head">
          <div className="grow" style={{ minWidth: 0 }}>
            <h3>{def.name}</h3>
            <div className="sub">{sub}</div>
          </div>
          {toolbar}
        </div>
        <div className="card-body">{body(false)}</div>
      </div>
      {expanded && (
        <Modal wide title={def.name} subtitle={sub} onClose={() => setExpanded(false)}>
          <div className="heat-head" style={{ justifyContent: 'flex-end', marginBottom: 12 }}>
            {toolbar}
          </div>
          {body(true)}
        </Modal>
      )}
    </>
  )
}

const csv = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)

const weekLabel = (w: Week) => {
  const first = w.days.find(Boolean)!.day
  const last = [...w.days].reverse().find(Boolean)!.day
  return `${fmtDate(first)} – ${fmtDate(last)}`
}

/** White-to-black ramp. t is 0..1. */
function heatColor(t: number): string {
  const from = [244, 244, 242]
  const to = [17, 17, 17]
  const c = from.map((f, i) => Math.round(f + (to[i] - f) * Math.pow(t, 0.9)))
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`
}

function Heatmap({ def, weeks, index, big }: { def: MetricDef; weeks: Week[]; index: Index; big: boolean }) {
  const wrap = useRef<HTMLDivElement>(null)
  const [tip, setTip] = useState<{ x: number; y: number; r: DayValue } | null>(null)
  const all = weeks.flatMap((w) => w.days).filter((d): d is DayValue => !!d)
  const vals = all.map((d) => d.value).filter((v): v is number => v !== null)
  const max = Math.max(...vals, 0)
  const min = Math.min(...vals, max)
  const today = all[all.length - 1]?.day

  // Month label sits over the first week that contains the 1st (or the first column).
  const months = weeks.map((w, i) => {
    const first = w.days.find((d) => d && new Date(d.day).getDate() === 1)
    if (first) return monthFmt.format(first.day)
    if (i === 0) return monthFmt.format(w.days.find(Boolean)!.day)
    return ''
  })

  const show = (e: React.MouseEvent | React.FocusEvent, r: DayValue) => {
    const box = wrap.current?.getBoundingClientRect()
    const cell = (e.currentTarget as HTMLElement).getBoundingClientRect()
    if (!box) return
    setTip({ x: cell.left - box.left + cell.width / 2, y: cell.top - box.top, r })
  }

  return (
    <div className="heat-scroll">
      <div ref={wrap} className={`heatmap ${big ? 'big' : ''}`} style={{ gridTemplateColumns: `40px repeat(${weeks.length}, minmax(22px, 1fr))` }} onMouseLeave={() => setTip(null)}>
        <span />
        {months.map((m, i) => (
          <span key={`m${i}`} className="heat-month">
            {m}
          </span>
        ))}
        {WEEKDAYS.map((wd, row) => (
          <Row key={wd} label={wd}>
            {weeks.map((w) => {
              const r = w.days[row]
              if (!r) return <span key={w.start} className="heat-cell empty" />
              const t = r.value === null ? null : max === min ? 1 : (r.value - min) / (max - min)
              return (
                <button
                  key={w.start}
                  className={`heat-cell ${r.day === today ? 'today' : ''}`}
                  style={{ background: t === null ? 'var(--panel)' : heatColor(t) }}
                  aria-label={`${fmtDateYear(r.day)}: ${def.name} ${fmtMetric(def, r.value, index)}`}
                  onMouseEnter={(e) => show(e, r)}
                  onFocus={(e) => show(e, r)}
                  onBlur={() => setTip(null)}
                />
              )
            })}
          </Row>
        ))}
        {tip && (
          <div className="heat-tip" style={{ left: tip.x, top: tip.y }}>
            <span className="muted-tip">
              {WEEKDAYS[mondayIndex(tip.r.day)]}, {fmtDateYear(tip.r.day)}
              {tip.r.day === today ? ' · so far today' : ''}
            </span>
            <b>
              {def.name}: {fmtMetric(def, tip.r.value, index)}
            </b>
            {metricFormat(def) === 'percent' && (
              <span className="muted-tip">
                {Math.round(tip.r.num)} of {tip.r.den} calls
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <span className="heat-day">{label}</span>
      {children}
    </>
  )
}

function WeekTable({ def, weeks, index }: { def: MetricDef; weeks: Week[]; index: Index }) {
  const count = metricFormat(def) === 'count'
  return (
    <div className="table-wrap">
      <table className="table heat-table">
        <thead>
          <tr>
            <th>Week</th>
            {WEEKDAYS.map((d) => (
              <th key={d} className="num right">
                {d}
              </th>
            ))}
            <th className="num right">{count ? 'Total' : 'Week'}</th>
          </tr>
        </thead>
        <tbody>
          {[...weeks].reverse().map((w) => (
            <tr key={w.start}>
              <td>{weekLabel(w)}</td>
              {w.days.map((d, i) => (
                <td key={i} className="num right">
                  {d ? fmtMetric(def, d.value, index) : <span className="muted">—</span>}
                </td>
              ))}
              <td className="num right">
                <b>{fmtMetric(def, aggregate(def, w.days.filter((d): d is DayValue => !!d)), index)}</b>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function seriesOptions(def: MetricDef, days: DayValue[], index: Index, type: 'line' | 'area' | 'column', height: number): Highcharts.Options {
  const fmt = metricFormat(def)
  const values = days.map((d) => d.value).filter((v): v is number => v !== null)
  const top = Math.max(...values, 0)
  // Percentages get headroom above the line, like 0–12% for a 6% rate.
  const max = fmt === 'percent' ? Math.min(100, Math.max(5, Math.ceil((top * 1.6) / 4) * 4)) : undefined
  return {
    chart: { type, height, backgroundColor: 'transparent', style: { fontFamily: FONT }, spacing: [8, 4, 8, 4] },
    title: { text: undefined },
    credits: { enabled: false },
    accessibility: { enabled: false },
    legend: { enabled: false },
    xAxis: {
      type: 'datetime',
      lineColor: '#d6d6d2',
      tickLength: 0,
      gridLineWidth: type === 'column' ? 0 : 1,
      gridLineColor: GRID,
      gridLineDashStyle: 'Dash',
      crosshair: type === 'column' ? false : { color: '#d6d6d2', width: 1 },
      labels: { style: { color: INK2, fontSize: '11.5px' }, format: '{value:%b %e}' },
    },
    yAxis: {
      title: { text: undefined },
      gridLineColor: GRID,
      gridLineDashStyle: 'Dash',
      min: 0,
      max,
      allowDecimals: fmt !== 'count',
      labels: {
        style: { color: INK3, fontSize: '11.5px' },
        formatter: function () {
          const v = Number(this.value)
          return fmt === 'percent' ? `${v}%` : fmt === 'duration' ? fmtClock(v) : Highcharts.numberFormat(v, -1, '.', ',')
        },
      },
    },
    tooltip: {
      backgroundColor: '#111',
      borderWidth: 0,
      borderRadius: 8,
      shadow: false,
      padding: 10,
      style: { color: '#fff', fontSize: '12.5px' },
      formatter: function () {
        const r = days[(this as unknown as Highcharts.Point).index]
        const extra = fmt === 'percent' ? `<br/><span style="font-size:11px;color:#b5b5b0">${Math.round(r.num)} of ${r.den} calls</span>` : ''
        return `<span style="font-size:11px;color:#b5b5b0">${fmtDateYear(r.day)}</span><br/><span style="color:${ACCENT}">●</span> ${def.name}: <b>${fmtMetric(def, r.value, index)}</b>${extra}`
      },
    },
    plotOptions: {
      line: { lineWidth: 2, marker: { enabled: false, symbol: 'circle', radius: 3 }, connectNulls: true },
      area: { lineWidth: 2, fillOpacity: 0.15, marker: { enabled: false, symbol: 'circle', radius: 3 }, connectNulls: true },
      column: { borderRadius: 2, borderWidth: 0, groupPadding: 0.04, pointPadding: 0.04 },
      series: { color: ACCENT, animation: { duration: 300 }, states: { inactive: { opacity: 1 } } },
    },
    series: [{ type, name: def.name, data: days.map((d) => [d.day, d.value === null ? null : Math.round(d.value * 100) / 100]) }],
  }
}

// ───────────── grouped / split metrics ─────────────
const NONE = [{ key: '', label: '' }]

function BreakdownBody({ def, bd, view, index, height }: { def: MetricDef; bd: Breakdown; view: View; index: Index; height: number }) {
  if (view === 'table') return <BreakdownTable def={def} bd={bd} index={index} />
  return <HighchartsReact highcharts={Highcharts} options={bd.group ? groupedOptions(def, bd, index, height, view) : splitLineOptions(def, bd, index, height, view)} immutable />
}

function axisFormatter(def: MetricDef) {
  const fmt = metricFormat(def)
  return function (this: { value: string | number }) {
    const v = Number(this.value)
    return fmt === 'percent' ? `${v}%` : fmt === 'duration' ? fmtClock(v) : Highcharts.numberFormat(v, -1, '.', ',')
  }
}

const baseChart = (type: 'line' | 'area' | 'column' | 'bar', height: number, legend: boolean): Highcharts.Options => ({
  chart: { type, height, backgroundColor: 'transparent', style: { fontFamily: FONT }, spacing: [8, 4, 8, 4] },
  title: { text: undefined },
  credits: { enabled: false },
  accessibility: { enabled: false },
  legend: { enabled: legend, align: 'left', verticalAlign: 'top', margin: 12, padding: 0, symbolRadius: 2, symbolHeight: 9, symbolWidth: 9, itemStyle: { color: INK2, fontWeight: '400', fontSize: '12px' } },
})

const tooltipStyle = { backgroundColor: '#111', borderWidth: 0, borderRadius: 8, shadow: false, padding: 10, style: { color: '#fff', fontSize: '12.5px' } } as const

function splitLineOptions(def: MetricDef, bd: Breakdown, index: Index, height: number, view: View): Highcharts.Options {
  const segs = bd.split ?? NONE
  const stacked = view === 'stacked'
  const type = stacked ? 'column' : view === 'area' ? 'area' : 'line'
  const top = Math.max(0, ...segs.flatMap((sp) => bd.cells.get(cellKey('', sp.key))!.slice(-TREND_DAYS).map((d) => d.value ?? 0)))
  const max = metricFormat(def) !== 'percent' ? undefined : stacked ? 100 : Math.min(100, Math.max(5, Math.ceil((top * 1.25) / 5) * 5))
  return {
    ...baseChart(type, height, true),
    xAxis: { type: 'datetime', lineColor: '#d6d6d2', tickLength: 0, gridLineWidth: 1, gridLineColor: GRID, gridLineDashStyle: 'Dash', crosshair: { color: '#d6d6d2', width: 1 }, labels: { style: { color: INK2, fontSize: '11.5px' }, format: '{value:%b %e}' } },
    yAxis: { title: { text: undefined }, gridLineColor: GRID, gridLineDashStyle: 'Dash', min: 0, max, labels: { style: { color: INK3, fontSize: '11.5px' }, formatter: axisFormatter(def) } },
    tooltip: {
      ...tooltipStyle,
      shared: true,
      formatter: function () {
        const pts = (this as unknown as { points?: Highcharts.Point[] }).points ?? []
        const day = pts[0]?.x as number
        return `<span style="font-size:11px;color:#b5b5b0">${fmtDateYear(day)}</span><br/>` + pts.map((p) => `<span style="color:${String(p.color)}">●</span> ${p.series.name}: <b>${fmtMetric(def, p.y ?? null, index)}</b>`).join('<br/>')
      },
    },
    plotOptions: {
      line: { lineWidth: 2, marker: { enabled: false, symbol: 'circle', radius: 3 }, connectNulls: true },
      area: { lineWidth: 2, fillOpacity: 0.12, marker: { enabled: false, symbol: 'circle', radius: 3 }, connectNulls: true },
      column: { stacking: 'normal', borderWidth: 0, borderRadius: 0, groupPadding: 0.04, pointPadding: 0.04 },
      series: { animation: { duration: 300 } },
    },
    series: segs.map((sp, i) => ({ type, name: sp.label, color: PALETTE[i % PALETTE.length], data: bd.cells.get(cellKey('', sp.key))!.slice(-TREND_DAYS).map((d) => [d.day, d.value === null ? null : Math.round(d.value * 100) / 100]) })),
  }
}

function groupedOptions(def: MetricDef, bd: Breakdown, index: Index, height: number, view: View): Highcharts.Options {
  const groups = bd.group ?? NONE
  const splits = bd.split ?? [{ key: '', label: def.name }]
  const valueOf = (g: string, sp: string) => {
    const v = aggregate(def, bd.cells.get(cellKey(g, sp))!.slice(-TREND_DAYS))
    return v === null ? null : Math.round(v * 100) / 100
  }
  if (view === 'pie' || view === 'donut') {
    return {
      ...baseChart('column', height, true),
      chart: { type: 'pie', height, backgroundColor: 'transparent', style: { fontFamily: FONT }, spacing: [8, 4, 8, 4] },
      tooltip: {
        ...tooltipStyle,
        formatter: function () {
          const p = this as unknown as Highcharts.Point & { percentage?: number }
          return `<span style="font-size:11px;color:#b5b5b0">${bd.groupName} · last ${TREND_DAYS} days</span><br/><span style="color:${String(p.color)}">●</span> ${p.name}: <b>${fmtMetric(def, p.y ?? null, index)}</b> · ${Math.round(p.percentage ?? 0)}%`
        },
      },
      plotOptions: {
        pie: {
          innerSize: view === 'donut' ? '62%' : 0,
          borderWidth: 2,
          borderColor: '#ffffff',
          showInLegend: true,
          dataLabels: { enabled: true, distance: 14, format: '{point.name} · {point.percentage:.0f}%', style: { color: INK2, fontWeight: '400', fontSize: '12px', textOutline: 'none' }, connectorColor: '#d6d6d2' },
        },
        series: { animation: { duration: 300 } },
      },
      series: [{ type: 'pie', name: def.name, data: groups.map((g, i) => ({ name: g.label, y: valueOf(g.key, '') ?? 0, color: PALETTE[i % PALETTE.length] })) }],
    }
  }
  const type = view === 'bar' ? 'bar' : 'column'
  return {
    ...baseChart(type, height, !!bd.split),
    xAxis: { categories: groups.map((g) => g.label), lineColor: '#d6d6d2', tickLength: 0, labels: { style: { color: INK2, fontSize: '11.5px' } } },
    yAxis: { title: { text: undefined }, gridLineColor: GRID, gridLineDashStyle: 'Dash', min: 0, max: metricFormat(def) === 'percent' ? 100 : undefined, labels: { style: { color: INK3, fontSize: '11.5px' }, formatter: axisFormatter(def) } },
    tooltip: {
      ...tooltipStyle,
      formatter: function () {
        const p = this as unknown as Highcharts.Point
        return `<span style="font-size:11px;color:#b5b5b0">${bd.groupName}: ${String(p.category)} · last ${TREND_DAYS} days</span><br/><span style="color:${String(p.color)}">●</span> ${bd.split ? `${p.series.name}: ` : ''}<b>${fmtMetric(def, p.y ?? null, index)}</b>`
      },
    },
    plotOptions: {
      column: { stacking: view === 'stacked' ? 'normal' : undefined, borderRadius: view === 'stacked' ? 0 : 4, borderWidth: view === 'stacked' ? 1 : 0, borderColor: '#fff', maxPointWidth: 40, groupPadding: 0.14, pointPadding: 0.06 },
      bar: { borderRadius: 4, borderWidth: 0, maxPointWidth: 22, groupPadding: 0.12, pointPadding: 0.06 },
      series: { animation: { duration: 300 } },
    },
    series: splits.map((sp, i) => ({
      type,
      name: sp.label,
      color: bd.split ? PALETTE[i % PALETTE.length] : ACCENT,
      data: groups.map((g) => valueOf(g.key, bd.split ? sp.key : '')),
    })),
  }
}

function BreakdownTable({ def, bd, index }: { def: MetricDef; bd: Breakdown; index: Index }) {
  const val = (g: string, sp: string, prior = false) => {
    const days = bd.cells.get(cellKey(g, sp))!
    return aggregate(def, prior ? days.slice(0, -TREND_DAYS) : days.slice(-TREND_DAYS))
  }
  if (bd.group) {
    const splits = bd.split ?? [{ key: '', label: `Last ${TREND_DAYS} days` }]
    return (
      <div className="table-wrap">
        <table className="table heat-table">
          <thead>
            <tr>
              <th>{bd.groupName}</th>
              {splits.map((sp) => (
                <th key={sp.key} className="num right">
                  {sp.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {bd.group.map((g) => (
              <tr key={g.key}>
                <td>{g.label}</td>
                {splits.map((sp) => (
                  <td key={sp.key} className="num right">
                    {fmtMetric(def, val(g.key, sp.key), index)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }
  return (
    <div className="table-wrap">
      <table className="table heat-table">
        <thead>
          <tr>
            <th>{bd.splitName}</th>
            <th className="num right">Last {TREND_DAYS} days</th>
            <th className="num right">Prior {TREND_DAYS} days</th>
            <th className="num right">Change</th>
          </tr>
        </thead>
        <tbody>
          {(bd.split ?? NONE).map((sp) => {
            const now = val('', sp.key)
            const before = val('', sp.key, true)
            const cmp = comparison(def, now, before)
            return (
              <tr key={sp.key}>
                <td>{sp.label}</td>
                <td className="num right">{fmtMetric(def, now, index)}</td>
                <td className="num right">{fmtMetric(def, before, index)}</td>
                <td className={`num right metric-tile-cmp ${cmp.tone}`}>{cmp.text.replace(` vs prior ${TREND_DAYS} days`, '').replace(' vs prior 90 days', '')}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ───────────── add / edit a metric ─────────────
function MetricDrawer({ id, topicId, rows, onClose, onSaved }: { id: string | null; topicId?: string; rows: ReturnType<typeof dailyActivity>; onClose: () => void; onSaved: (id: string) => void }) {
  const { state, index, toast } = useStore()
  const { metrics, hiddenBuiltins, saveMetric, restoreBuiltin } = useMetrics()
  const existing = id ? metrics.find((m) => m.id === id) : undefined
  const fields = index.liveTopics.map((t) => index.versionById.get(t.currentVersionId)).filter((v): v is NonNullable<typeof v> => !!v)

  const versionOf = (tid: string) => index.versionById.get(index.topicById.get(tid)?.currentVersionId ?? '')
  const dispositionSource = (tid: string): MetricSource | null => {
    const v = versionOf(tid)
    return v ? { kind: 'disposition', topicId: tid, match: matchOptions(v)[0]?.value ?? '*', as: allowedAs(v)[0] } : null
  }

  // New metrics start from a disposition when there is one — that's what custom metrics are mostly for.
  const [source, setSource] = useState<MetricSource>(() => existing?.source ?? dispositionSource(topicId ?? fields[0]?.topicId ?? '') ?? { kind: 'call', event: 'completed', as: 'share' })
  const [name, setName] = useState(existing?.name ?? '')
  const [nameTouched, setNameTouched] = useState(!!existing)
  const [description, setDescription] = useState(existing?.description ?? '')
  const [groupBy, setGroupBy] = useState<GroupBy>(existing?.groupBy ?? 'time')
  const [splitBy, setSplitBy] = useState<SplitBy>(existing?.splitBy ?? 'none')
  const [chart, setChart] = useState<ChartKind | null>(existing?.chart ?? null)

  const suggested = (s: MetricSource): string => {
    if (s.kind === 'call') {
      const label = CALL_EVENTS[s.event].label
      return s.as === 'count' && s.event !== 'connected' ? `${label} (calls)` : label
    }
    const v = versionOf(s.topicId)
    if (!v) return ''
    if (s.as === 'average') return `Average ${v.name.toLowerCase()}`
    const answer = matchOptions(v).find((o) => o.value === s.match)?.label ?? ''
    const what = s.match === '*' ? v.name : `${v.name}: ${answer}`
    return s.as === 'share' ? `${what} (%)` : what
  }

  const change = (s: MetricSource) => {
    setSource(s)
    if (!nameTouched) setName(suggested(s))
  }

  const toDisposition = (tid: string) => {
    const s = dispositionSource(tid)
    if (s) change(s)
  }

  // Group by / split by: dispositions with fixed answers. The metric's own field only counts as "its own answers".
  const dispV = source.kind === 'disposition' ? versionOf(source.topicId) : undefined
  const catFields = fields.filter(isCategorical)
  const own = source.kind === 'disposition' && source.as !== 'average' && dispV && isCategorical(dispV) ? source.topicId : null
  const usable = (t: string) => catFields.some((v) => v.topicId === t) && (source.kind !== 'disposition' || t !== source.topicId || t === own)
  const g: GroupBy = groupBy !== 'time' && usable(groupBy.slice(6)) ? groupBy : 'time'
  const sp: SplitBy = splitBy !== 'none' && usable(splitBy.slice(6)) && splitBy !== g ? splitBy : 'none'
  const byOptions = (exclude: string) =>
    catFields
      .filter((v) => usable(v.topicId) && `topic:${v.topicId}` !== exclude)
      .map((v) => (
        <option key={v.topicId} value={`topic:${v.topicId}`}>
          {v.topicId === own ? 'Its own answers' : v.name}
        </option>
      ))

  const draft: MetricDef = { id: existing?.id ?? uid('met'), name: name.trim() || suggested(source), description: description.trim(), source, ...(g !== 'time' && { groupBy: g }), ...(sp !== 'none' && { splitBy: sp }) }
  const preview = useMemo(() => metricSeries(draft, rows, index), [JSON.stringify(source), rows, index]) // eslint-disable-line react-hooks/exhaustive-deps
  const previewBd = useMemo(() => computeBreakdown(draft, preview, state.sessions, index), [preview, g, sp, state.sessions, index]) // eslint-disable-line react-hooks/exhaustive-deps
  // The chart type has to fit the grouping; if it no longer does, fall back to the first that fits.
  const chartChoices = viewsFor(draft, previewBd)
  const chartEff = pickView(draft, chartChoices, chart)
  draft.chart = chartEff
  const now = aggregate(draft, preview.slice(-TREND_DAYS))
  const previewCmp = comparison(draft, now, aggregate(draft, preview.slice(0, -TREND_DAYS)))
  const valid = !!draft.name && (source.kind === 'call' || !!versionOf(source.topicId))

  const save = () => {
    saveMetric(draft)
    onSaved(draft.id)
    toast(existing ? `“${draft.name}” updated.` : `“${draft.name}” added to your metrics.`)
    onClose()
  }

  const asOptions: MetricAs[] = source.kind === 'call' ? CALL_EVENTS[source.event].allowed : dispV ? allowedAs(dispV) : ['share']

  return (
    <Drawer
      xl
      title={existing ? 'Edit metric' : 'Add metric'}
      subtitle="Turn a disposition into a number you can track every day. It gets a tile, a heatmap and a trend chart."
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!valid} onClick={save}>
            {existing ? 'Save metric' : 'Add metric'}
          </Button>
        </>
      }
    >
      <div className="metric-editor">
      <div className="stack metric-editor-form" style={{ gap: 18 }}>
        {!existing && hiddenBuiltins.length > 0 && (
          <Field label="Add back a standard metric">
            <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
              {hiddenBuiltins.map((m) => (
                <Button
                  key={m.id}
                  onClick={() => {
                    restoreBuiltin(m.id)
                    onSaved(m.id)
                    toast(`“${m.name}” is back.`)
                    onClose()
                  }}
                >
                  <Plus size={12} /> {m.name}
                </Button>
              ))}
            </div>
          </Field>
        )}

        <Field
          label="1 · What to measure"
          hint={source.kind === 'call' ? CALL_EVENTS[source.event].help + (CALL_EVENTS[source.event].voice ? ' Voice calls only.' : '') : dispV?.description}
        >
          <select
            className="select"
            value={source.kind === 'call' ? `call:${source.event}` : `topic:${source.topicId}`}
            onChange={(e) => {
              const [kind, key] = e.target.value.split(/:(.*)/s)
              if (kind === 'topic') return toDisposition(key)
              const event = key as CallEvent
              const allowed = CALL_EVENTS[event].allowed
              change({ kind: 'call', event, as: source.kind === 'call' && allowed.includes(source.as) ? source.as : allowed[0] })
            }}
          >
            {fields.length > 0 && (
              <optgroup label="Dispositions">
                {fields.map((v) => (
                  <option key={v.topicId} value={`topic:${v.topicId}`}>
                    {v.name}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="Call outcomes">
              {(Object.keys(CALL_EVENTS) as CallEvent[]).map((k) => (
                <option key={k} value={`call:${k}`}>
                  {CALL_EVENTS[k].label}
                </option>
              ))}
            </optgroup>
          </select>
        </Field>

        {source.kind === 'disposition' && dispV && source.as !== 'average' && matchOptions(dispV).length > 1 && (
          <Field label="2 · Answer to count">
            <select className="select" value={source.match} onChange={(e) => change({ ...source, match: e.target.value })}>
              {matchOptions(dispV).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
        )}

        {asOptions.length > 1 && (
          <Field label="Show as" hint={source.as === 'share' ? 'The share of connected calls each day.' : 'How many calls each day.'}>
            <Segmented value={source.as} onChange={(as) => change({ ...source, as } as MetricSource)} options={asOptions.map((a) => ({ value: a, label: AS_LABEL[a] }))} />
          </Field>
        )}

        <div className="metric-by">
          <Field label="Group by" hint={g === 'time' ? 'One value per day.' : 'One bar per answer, over the last 90 days.'}>
            <select className="select" value={g} onChange={(e) => setGroupBy(e.target.value as GroupBy)}>
              <option value="time">Time (per day)</option>
              {catFields.length > 0 && <optgroup label="Answers of a disposition">{byOptions(sp)}</optgroup>}
            </select>
          </Field>
          <Field label="Split by" hint={sp === 'none' ? 'Optional.' : 'One series per answer.'}>
            <select className="select" value={sp} onChange={(e) => setSplitBy(e.target.value as SplitBy)}>
              <option value="none">None</option>
              {catFields.length > 0 && <optgroup label="Answers of a disposition">{byOptions(g)}</optgroup>}
            </select>
          </Field>
        </div>

        <Field label="Chart type" hint="How its trend card opens. Anyone can switch it on the card.">
          <div className="chart-picks" role="radiogroup" aria-label="Chart type">
            {VIEWS.filter((v) => chartChoices.includes(v.value)).map(({ value, label, icon: Icon }) => (
              <button key={value} type="button" role="radio" aria-checked={chartEff === value} className={`chart-pick ${chartEff === value ? 'on' : ''}`} onClick={() => setChart(value)}>
                <Icon size={16} />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </Field>

        <Field label="Name">
          <input
            className="input"
            value={name}
            placeholder={suggested(source)}
            onChange={(e) => {
              setName(e.target.value)
              setNameTouched(true)
            }}
          />
        </Field>
        <Field label="Description" hint="Optional. Shown when someone hovers the metric name.">
          <textarea className="textarea" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>

      </div>

      {/* Preview sits beside the form and stays in view while you scroll it. */}
      <aside className="metric-editor-preview" aria-label="Preview">
        <div className="card metric-preview">
          <div className="metric-preview-head">
            <span className="mono small faint">Preview</span>
            <h3>{draft.name || 'Untitled metric'}</h3>
            <div className="sub">{subtitle(draft, previewBd)}</div>
          </div>
          <div className="metric-preview-value">
            <span className="metric-tile-value">{fmtMetric(draft, now, index)}</span>
            <span className={`metric-tile-cmp ${previewCmp.tone}`}>{previewCmp.text}</span>
          </div>
          <div className="metric-preview-chart">
            {previewBd ? (
              <BreakdownBody def={draft} bd={previewBd} view={chartEff} index={index} height={320} />
            ) : chartEff === 'heatmap' ? (
              <Heatmap def={draft} weeks={toWeeks(preview.slice(-TREND_DAYS))} index={index} big={false} />
            ) : chartEff === 'table' ? (
              <WeekTable def={draft} weeks={toWeeks(preview.slice(-TREND_DAYS))} index={index} />
            ) : (
              <HighchartsReact highcharts={Highcharts} options={seriesOptions(draft, preview.slice(-TREND_DAYS), index, chartEff as 'line' | 'area' | 'column', 320)} immutable />
            )}
          </div>
        </div>
      </aside>
      </div>
    </Drawer>
  )
}
