import { useMemo, useRef, useState, type ReactNode } from 'react'
import Highcharts from 'highcharts'
import HighchartsReact from 'highcharts-react-official'
import { BarChart3, CalendarRange, Download, Grid3x3, Maximize2, Table2 } from 'lucide-react'
import { fmtDate, fmtDateYear, fmtNum } from '../lib/analytics'
import { useStore } from '../lib/store'
import { TREND_DAYS, dailyActivity, fmtTalk, mondayIndex, ratio, totals, type DayActivity } from '../lib/trends'
import { Button, Modal, Segmented } from './ui'

const INK2 = '#4d4d4a'
const INK3 = '#8a8a85'
const GRID = '#ededea'
const FONT = "'Inter Variable', Inter, system-ui, sans-serif"
const ACCENT = '#2a78d6'
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const monthFmt = new Intl.DateTimeFormat('en-US', { month: 'short' })

type Metric = 'connected' | 'transferred' | 'talk'
type Measure = 'rate' | 'count'

/** Trends and the conversation heatmap. Both cover the last 90 days and follow the agent filter. */
export function TrendsSection() {
  const { state, clock } = useStore()
  const agentId = state.filters.agentId
  // Recompute once per hour of the demo clock, not on every tick.
  const hour = Math.floor(clock / 3_600_000)
  const rows = useMemo(() => dailyActivity(agentId, clock), [agentId, hour]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section id="trends">
      <div style={{ marginTop: 28, marginBottom: 12 }}>
        <h2 className="section-title" style={{ margin: 0 }}>
          Trends
        </h2>
        <div className="section-sub" style={{ margin: '4px 0 0' }}>
          Every call your agents handled, per day for the last {TREND_DAYS} days. The date filter above doesn’t apply here.
        </div>
      </div>
      <div className="trends-grid">
        <TrendsCard rows={rows} />
        <HeatmapCard rows={rows} />
      </div>
    </section>
  )
}

// ───────────── trends ─────────────
function TrendsCard({ rows }: { rows: DayActivity[] }) {
  const [metric, setMetric] = useState<Metric>('connected')
  const [measure, setMeasure] = useState<Measure>('rate')
  const half = Math.floor(rows.length / 2)
  const all = totals(rows)
  const prev = totals(rows.slice(0, half))
  const recent = totals(rows.slice(half))

  const connectRate = ratio(all.connected, all.dialled)
  const transferRate = ratio(all.transferred, all.connected)
  const avgTalk = ratio(all.talkSec, all.connected)

  const tiles: { key: Metric; label: string; value: string; foot: string; delta: ReactNode }[] = [
    {
      key: 'connected',
      label: 'Calls connected',
      value: fmtNum(all.connected),
      foot: `${pctText(connectRate)} of ${fmtNum(all.dialled)} dialled`,
      delta: <Delta now={ratio(recent.connected, recent.dialled)} before={ratio(prev.connected, prev.dialled)} points goodWhenUp />,
    },
    {
      key: 'transferred',
      label: 'Calls transferred',
      value: fmtNum(all.transferred),
      foot: `${pctText(transferRate)} of connected calls`,
      delta: <Delta now={ratio(recent.transferred, recent.connected)} before={ratio(prev.transferred, prev.connected)} points goodWhenUp={false} />,
    },
    {
      key: 'talk',
      label: 'Avg talk time',
      value: fmtTalk(avgTalk),
      foot: `Per connected call · ${fmtNum(Math.round(all.talkSec / 3600))} h in total`,
      delta: <Delta now={ratio(recent.talkSec, recent.connected)} before={ratio(prev.talkSec, prev.connected)} format={(d) => `${d > 0 ? '+' : '−'}${fmtTalk(Math.abs(d))}`} />,
    },
  ]

  const effective: Measure = metric === 'talk' ? 'count' : measure
  const options = useMemo(() => trendOptions(rows, metric, effective), [rows, metric, effective])
  const active = tiles.find((t) => t.key === metric)!

  return (
    <div className="card">
      <div className="trend-tiles" role="tablist" aria-label="Trend metric">
        {tiles.map((t) => (
          <button key={t.key} role="tab" aria-selected={metric === t.key} className={`trend-tile ${metric === t.key ? 'on' : ''}`} onClick={() => setMetric(t.key)}>
            <span className="label">{t.label}</span>
            <span className="value">{t.value}</span>
            <span className="foot">{t.foot}</span>
            <span className="delta-row">{t.delta}</span>
          </button>
        ))}
      </div>
      <div className="card-head" style={{ paddingTop: 14 }}>
        <div className="grow">
          <h3>{chartTitle(metric, effective)}</h3>
          <div className="sub">Per day, last {TREND_DAYS} days · change is last 45 days vs the 45 before</div>
        </div>
        {metric !== 'talk' && (
          <Segmented
            value={measure}
            onChange={setMeasure}
            options={[
              { value: 'rate', label: metric === 'connected' ? 'Connect rate' : 'Transfer rate' },
              { value: 'count', label: 'Calls' },
            ]}
          />
        )}
      </div>
      <div className="card-body" aria-label={`${active.label} chart`}>
        <HighchartsReact highcharts={Highcharts} options={options} immutable />
      </div>
    </div>
  )
}

function chartTitle(metric: Metric, measure: Measure) {
  if (metric === 'talk') return 'Average talk time per connected call'
  if (metric === 'connected') return measure === 'rate' ? 'Share of dialled calls that connected' : 'Calls connected'
  return measure === 'rate' ? 'Share of connected calls transferred' : 'Calls transferred'
}

const pctText = (r: number | null) => (r === null ? '—' : `${Math.round(r * 100)}%`)

/** Change between the two halves of the window. Rates are compared in percentage points. */
function Delta({ now, before, points, goodWhenUp, format }: { now: number | null; before: number | null; points?: boolean; goodWhenUp?: boolean; format?: (d: number) => string }) {
  if (now === null || before === null) return null
  const d = points ? (now - before) * 100 : now - before
  const flat = points ? Math.abs(d) < 0.5 : Math.abs(d) < 1
  const text = flat ? 'No change' : format ? format(d) : `${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(1)} pts`
  const tone = flat || goodWhenUp === undefined ? '' : d > 0 === goodWhenUp ? 'good' : 'bad'
  return <span className={`delta ${tone}`}>{flat ? text : `${d > 0 ? '▲' : '▼'} ${text}`}</span>
}

function trendOptions(rows: DayActivity[], metric: Metric, measure: Measure): Highcharts.Options {
  const isRate = measure === 'rate'
  const data = rows.map((r) => {
    if (metric === 'talk') return r.connected ? Math.round((r.talkSec / r.connected / 60) * 100) / 100 : null
    const num = metric === 'connected' ? r.connected : r.transferred
    const den = metric === 'connected' ? r.dialled : r.connected
    return isRate ? (den ? Math.round((num / den) * 1000) / 10 : null) : num
  })
  const name = metric === 'talk' ? 'Avg talk time' : metric === 'connected' ? (isRate ? 'Connect rate' : 'Calls connected') : isRate ? 'Transfer rate' : 'Calls transferred'
  const color = metric === 'connected' ? ACCENT : metric === 'transferred' ? '#eb6834' : '#1baf7a'
  const values = data.filter((v): v is number => v !== null)
  const maxRate = isRate ? Math.min(100, Math.ceil((Math.max(...values, 0) + 10) / 20) * 20) : undefined

  return {
    chart: { type: 'line', height: 260, backgroundColor: 'transparent', style: { fontFamily: FONT }, spacing: [8, 4, 8, 4] },
    title: { text: undefined },
    credits: { enabled: false },
    accessibility: { enabled: false },
    legend: { enabled: false },
    xAxis: {
      type: 'datetime',
      lineColor: '#d6d6d2',
      tickLength: 0,
      gridLineWidth: 1,
      gridLineColor: GRID,
      gridLineDashStyle: 'Dash',
      crosshair: { color: '#d6d6d2', width: 1 },
      labels: { style: { color: INK2, fontSize: '11.5px' }, format: '{value:%b %e}' },
    },
    yAxis: {
      title: { text: undefined },
      gridLineColor: GRID,
      gridLineDashStyle: 'Dash',
      min: 0,
      max: maxRate,
      tickInterval: isRate ? 20 : undefined,
      allowDecimals: metric === 'talk',
      labels: { style: { color: INK3, fontSize: '11.5px' }, format: isRate ? '{value}%' : metric === 'talk' ? '{value} min' : '{value}' },
    },
    tooltip: {
      backgroundColor: '#111',
      borderWidth: 0,
      borderRadius: 8,
      shadow: false,
      padding: 10,
      style: { color: '#fff', fontSize: '12.5px' },
      formatter: function () {
        const i = (this as unknown as Highcharts.Point).index
        const r = rows[i]
        const v = this.y ?? null
        const val = v === null ? '—' : metric === 'talk' ? fmtTalk(r.talkSec / r.connected) : isRate ? `${fmtNum(v)}%` : fmtNum(v)
        const detail = metric === 'talk' ? `${fmtNum(r.connected)} connected calls` : metric === 'connected' ? `${fmtNum(r.connected)} of ${fmtNum(r.dialled)} dialled` : `${fmtNum(r.transferred)} of ${fmtNum(r.connected)} connected`
        return `<span style="font-size:11px;color:#b5b5b0">${fmtDateYear(r.day)}</span><br/><span style="color:${color}">●</span> ${name}: <b>${val}</b><br/><span style="font-size:11px;color:#b5b5b0">${detail}</span>`
      },
    },
    plotOptions: { line: { lineWidth: 2, marker: { enabled: false, symbol: 'circle', radius: 3 }, connectNulls: true, animation: { duration: 300 } } },
    series: [{ type: 'line', name, color, data: rows.map((r, i) => [r.day, data[i]]) }],
  }
}

// ───────────── heatmap ─────────────
type HeatView = 'heatmap' | 'daily' | 'weekly' | 'table'
const VIEWS: { value: HeatView; label: string; icon: typeof Grid3x3 }[] = [
  { value: 'heatmap', label: 'Heatmap', icon: Grid3x3 },
  { value: 'daily', label: 'Per day', icon: BarChart3 },
  { value: 'weekly', label: 'Per week', icon: CalendarRange },
  { value: 'table', label: 'Table', icon: Table2 },
]

interface Week {
  /** Monday of the week. */
  start: number
  /** Mon..Sun; null when the day is outside the 90 days. */
  days: (DayActivity | null)[]
}

function toWeeks(rows: DayActivity[]): Week[] {
  const weeks: Week[] = []
  for (const r of rows) {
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

function HeatmapCard({ rows }: { rows: DayActivity[] }) {
  const [view, setView] = useState<HeatView>('heatmap')
  const [expanded, setExpanded] = useState(false)
  const weeks = useMemo(() => toWeeks(rows), [rows])
  const title = 'Connected conversations'
  const sub = `Connected conversations per day, last ${TREND_DAYS} days`

  const download = () => {
    const lines = ['Date,Weekday,Dialled,Connected,Transferred,Avg talk time (s)']
    for (const r of rows) lines.push([new Date(r.day).toISOString().slice(0, 10), WEEKDAYS[mondayIndex(r.day)], r.dialled, r.connected, r.transferred, r.connected ? Math.round(r.talkSec / r.connected) : ''].join(','))
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'connected-conversations-90d.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const toolbar = (
    <div className="row heat-tools">
      {view === 'heatmap' && <HeatLegend />}
      <div className="seg icon-seg" role="radiogroup" aria-label="View">
        {VIEWS.map(({ value, label, icon: Icon }) => (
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

  const body = (big: boolean) => (
    <>
      {view === 'heatmap' && <Heatmap weeks={weeks} big={big} />}
      {view === 'daily' && <HighchartsReact highcharts={Highcharts} options={columnOptions(rows.map((r) => ({ x: r.day, y: r.connected, label: fmtDateYear(r.day) })), big ? 420 : 300, 'day')} immutable />}
      {view === 'weekly' && <HighchartsReact highcharts={Highcharts} options={columnOptions(weeks.map((w) => ({ x: w.start, y: w.days.reduce((s, d) => s + (d?.connected ?? 0), 0), label: weekLabel(w) })), big ? 420 : 300, 'week')} immutable />}
      {view === 'table' && <HeatTable weeks={weeks} />}
    </>
  )

  return (
    <>
      <div className="card">
        <div className="card-head heat-head">
          <div className="grow" style={{ minWidth: 0 }}>
            <h3>{title}</h3>
            <div className="sub">{sub}</div>
          </div>
          {toolbar}
        </div>
        <div className="card-body">{body(false)}</div>
      </div>
      {expanded && (
        <Modal wide title={title} subtitle={sub} onClose={() => setExpanded(false)}>
          <div className="heat-head" style={{ justifyContent: 'flex-end', marginBottom: 12 }}>
            {toolbar}
          </div>
          {body(true)}
        </Modal>
      )}
    </>
  )
}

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

function HeatLegend() {
  return (
    <span className="heat-legend" aria-hidden>
      fewer
      <i style={{ background: `linear-gradient(90deg, ${heatColor(0)}, ${heatColor(1)})` }} />
      more
    </span>
  )
}

function Heatmap({ weeks, big }: { weeks: Week[]; big: boolean }) {
  const wrap = useRef<HTMLDivElement>(null)
  const [tip, setTip] = useState<{ x: number; y: number; r: DayActivity } | null>(null)
  const all = weeks.flatMap((w) => w.days).filter((d): d is DayActivity => !!d)
  const max = Math.max(...all.map((d) => d.connected), 1)
  const min = Math.min(...all.map((d) => d.connected))
  const today = all[all.length - 1]?.day

  // Month label sits over the first week that contains the 1st (or the first column).
  const months = weeks.map((w, i) => {
    const firstOfMonth = w.days.find((d) => d && new Date(d.day).getDate() === 1)
    if (firstOfMonth) return monthFmt.format(firstOfMonth.day)
    if (i === 0) return monthFmt.format(w.days.find(Boolean)!.day)
    return ''
  })

  const show = (e: React.MouseEvent | React.FocusEvent, r: DayActivity) => {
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
              const t = max === min ? 1 : (r.connected - min) / (max - min)
              return (
                <button
                  key={w.start}
                  className={`heat-cell ${r.day === today ? 'today' : ''}`}
                  style={{ background: r.connected ? heatColor(t) : 'var(--panel)' }}
                  aria-label={`${fmtDateYear(r.day)}: ${fmtNum(r.connected)} connected conversations`}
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
            <b>{fmtNum(tip.r.connected)} connected</b>
            <span className="muted-tip">
              {tip.r.dialled ? Math.round((tip.r.connected / tip.r.dialled) * 100) : 0}% of {fmtNum(tip.r.dialled)} dialled · {fmtNum(tip.r.transferred)} transferred
            </span>
          </div>
        )}
      </div>
    </div>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <span className="heat-day">{label}</span>
      {children}
    </>
  )
}

function HeatTable({ weeks }: { weeks: Week[] }) {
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
            <th className="num right">Total</th>
          </tr>
        </thead>
        <tbody>
          {[...weeks].reverse().map((w) => (
            <tr key={w.start}>
              <td>{weekLabel(w)}</td>
              {w.days.map((d, i) => (
                <td key={i} className="num right">
                  {d ? fmtNum(d.connected) : <span className="muted">—</span>}
                </td>
              ))}
              <td className="num right">
                <b>{fmtNum(w.days.reduce((s, d) => s + (d?.connected ?? 0), 0))}</b>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function columnOptions(points: { x: number; y: number; label: string }[], height: number, unit: 'day' | 'week'): Highcharts.Options {
  return {
    chart: { type: 'column', height, backgroundColor: 'transparent', style: { fontFamily: FONT }, spacing: [8, 4, 8, 4] },
    title: { text: undefined },
    credits: { enabled: false },
    accessibility: { enabled: false },
    legend: { enabled: false },
    xAxis: { type: 'datetime', lineColor: '#d6d6d2', tickLength: 0, labels: { style: { color: INK2, fontSize: '11.5px' }, format: '{value:%b %e}' } },
    yAxis: { title: { text: undefined }, gridLineColor: GRID, gridLineDashStyle: 'Dash', min: 0, allowDecimals: false, labels: { style: { color: INK3, fontSize: '11.5px' } } },
    tooltip: {
      backgroundColor: '#111',
      borderWidth: 0,
      borderRadius: 8,
      shadow: false,
      padding: 10,
      style: { color: '#fff', fontSize: '12.5px' },
      formatter: function () {
        const p = points[(this as unknown as Highcharts.Point).index]
        return `<span style="font-size:11px;color:#b5b5b0">${unit === 'week' ? `Week of ${p.label}` : p.label}</span><br/><span style="color:${ACCENT}">●</span> Connected: <b>${fmtNum(p.y)}</b>`
      },
    },
    plotOptions: { column: { color: ACCENT, borderRadius: 3, borderWidth: 0, groupPadding: 0.08, pointPadding: unit === 'week' ? 0.12 : 0.04, maxPointWidth: 40 }, series: { animation: { duration: 300 }, states: { inactive: { opacity: 1 } } } },
    series: [{ type: 'column', name: 'Connected', data: points.map((p) => [p.x, p.y]) }],
  }
}
