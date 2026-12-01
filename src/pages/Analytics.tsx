import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ChartEditor, ChartsSection, type ChartEditorTarget } from '../components/ChartsSection'
import { FilterBar } from '../components/Shared'
import { TrendsSection } from '../components/TrendsSection'
import { filterSessions } from '../lib/analytics'
import { useStore } from '../lib/store'

/** Overview numbers and the charts the user designed from their structured output fields. */
export default function Analytics() {
  const { state, index, clock } = useStore()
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
          <p>Call trends and charts built from your dispositions. Click any number or chart value to see the calls behind it.</p>
        </div>
      </div>

      <FilterBar dateOnly />

      <TrendsSection />

      <ChartsSection sessions={sessions} onEdit={setChartEditor} onNewTopic={() => nav('/structured-output?new=1')} />

      {chartEditor && <ChartEditor key={chartEditor.id ?? `new-${chartEditor.topicId ?? ''}`} target={chartEditor} onClose={() => setChartEditor(null)} />}
    </>
  )
}
