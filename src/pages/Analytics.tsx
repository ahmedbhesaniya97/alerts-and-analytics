import { NavLink } from 'react-router-dom'
import { TrendsSection } from '../components/TrendsSection'
import { useAlerts } from '../lib/alertsStore'
import { useVersion } from '../lib/version'
import Alerts from './Alerts'

/**
 * Key metrics and their trends: built-in call outcomes plus custom metrics built from dispositions.
 * In V2 this page also holds Alerts, as a second tab.
 */
export default function Analytics({ tab = 'overview' }: { tab?: 'overview' | 'alerts' }) {
  const { version } = useVersion()
  const { incidents } = useAlerts()
  const open = incidents.filter((i) => i.status === 'ongoing')
  const critical = open.some((i) => i.severity === 'critical')
  const v2 = version === 'v2'

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Analytics</h1>
          <p>{v2 ? 'Your key call metrics, custom metrics built from your dispositions, and the alerts watching your calls.' : 'Your key call metrics, plus custom metrics built from your dispositions.'}</p>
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
        <TrendsSection />
      )}
    </>
  )
}
