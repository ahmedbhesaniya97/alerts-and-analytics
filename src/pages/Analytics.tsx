import { useEffect, useMemo, useState } from 'react'
import { NavLink, useNavigate, useSearchParams } from 'react-router-dom'
import { ChartEditor, ChartsSection, type ChartEditorTarget } from '../components/ChartsSection'
import { FilterBar } from '../components/Shared'
import { TrendsSection } from '../components/TrendsSection'
import { filterSessions } from '../lib/analytics'
import { useAlerts } from '../lib/alertsStore'
import { useStore } from '../lib/store'
import { useVersion } from '../lib/version'
import Alerts from './Alerts'

/**
 * Call trends and the charts the user designed from their dispositions.
 * In V2 this page also holds Alerts, as a second tab.
 */
export default function Analytics({ tab = 'overview' }: { tab?: 'overview' | 'alerts' }) {
  const { state, index, clock } = useStore()
  const { version } = useVersion()
  const { incidents } = useAlerts()
  const open = incidents.filter((i) => i.status === 'ongoing')
  const critical = open.some((i) => i.severity === 'critical')
  const v2 = version === 'v2'
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const [chartEditor, setChartEditor] = useState<ChartEditorTarget>(null)

  // The Structured output page links here with ?chart=<fieldId> to start a chart from that field.
  useEffect(() => {
    const topicId = params.get('chart')
    if (topicId) {
      setChartEditor({ id: null, topicId })
      setParams({}, { replace: true })
    }
  }, [params, setParams])
  const sessions = useMemo(() => filterSessions(state, index, clock), [state, index, clock])

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Analytics</h1>
          <p>{v2 ? 'Call trends, charts built from your dispositions, and the alerts watching your calls.' : 'Call trends and charts built from your dispositions. Click any number or chart value to see the calls behind it.'}</p>
        </div>
      </div>

      {v2 && (
        <div className="page-tabs" role="tablist" aria-label="Analytics sections">
          <NavLink to="/analytics" end role="tab" aria-selected={tab === 'overview'} className={tab === 'overview' ? 'on' : ''}>
            Overview
          </NavLink>
          <NavLink to="/analytics/alerts" role="tab" aria-selected={tab === 'alerts'} className={tab === 'alerts' ? 'on' : ''}>
            Alerts
            {open.length > 0 && (
              <span className={`nav-count ${critical ? 'bad' : 'warn'}`} title={`${open.length} open incident${open.length === 1 ? '' : 's'}`}>
                {open.length}
              </span>
            )}
          </NavLink>
        </div>
      )}

      {v2 && tab === 'alerts' ? (
        <Alerts embedded />
      ) : (
        <>
      <FilterBar dateOnly />

      <TrendsSection />

      <ChartsSection sessions={sessions} onEdit={setChartEditor} onNewTopic={() => nav('/structured-output?new=1')} />

        </>
      )}

      {chartEditor && <ChartEditor key={chartEditor.id ?? `new-${chartEditor.topicId ?? ''}`} target={chartEditor} onClose={() => setChartEditor(null)} />}
    </>
  )
}
