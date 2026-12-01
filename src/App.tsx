import { useState } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AudioLines, ChevronsUpDown, LayoutGrid, Loader2, Menu, PanelLeft } from 'lucide-react'
import { DrillDrawer, SessionDrawer, SimulateModal } from './components/Shared'
import { Button, Toasts } from './components/ui'
import { fmtDateTime } from './lib/analytics'
import { useStore } from './lib/store'
import { useAlerts } from './lib/alertsStore'
import { useVersion } from './lib/version'
import AlertEditor from './pages/AlertEditor'
import Alerts from './pages/Alerts'
import Analytics from './pages/Analytics'
import Sessions from './pages/Sessions'
import Settings from './pages/Settings'
import StructuredOutput from './pages/StructuredOutput'

const NAV_V1 = [
  { to: '/analytics', label: 'Analytics' },
  { to: '/alerts', label: 'Alerts' },
]
// V2: Alerts lives in a tab on the Analytics page.
const NAV_V2 = [{ to: '/analytics', label: 'Analytics' }]

/** Redirects to another path, keeping the query string (e.g. ?tab=alerts). */
function Redirect({ to }: { to: string }) {
  const { search } = useLocation()
  return <Navigate to={`${to}${search}`} replace />
}

export default function App() {
  const { state, queue, clock } = useStore()
  const { incidents } = useAlerts()
  const openAlerts = incidents.filter((i) => i.status === 'ongoing')
  const critical = openAlerts.some((i) => i.severity === 'critical')
  const [menu, setMenu] = useState(false)
  const [simulate, setSimulate] = useState(false)
  const { pathname } = useLocation()
  const { version, setVersion } = useVersion()
  const v2 = version === 'v2'
  const NAV = v2 ? NAV_V2 : NAV_V1
  const inAlerts = pathname.startsWith('/alerts') || pathname.startsWith('/analytics/alerts')
  // Which sidebar item is current. In V2 the alert editor still belongs to Analytics.
  const activeNav = v2 ? '/analytics' : inAlerts ? '/alerts' : '/analytics'
  const crumbs = v2 && inAlerts ? ['Analytics', 'Alerts'] : [inAlerts ? 'Alerts' : 'Analytics']
  // V2 has no Alerts item, so open incidents are counted on Analytics.
  const badgeOn = v2 ? '/analytics' : '/alerts'
  const initials = state.workspace.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || 'WS'
  const fastForwarded = clock - Date.now() > 60_000

  return (
    <div className="shell">
      {menu && <div className="scrim" onClick={() => setMenu(false)} />}
      <aside className={`sidebar ${menu ? 'open' : ''}`}>
        <div className="sidebar-inner">
          <div className="brand">
            <span className="brand-mark">
              <AudioLines size={14} />
            </span>
            <PanelLeft size={15} color="var(--ink-3)" />
          </div>
          <div className="switcher">
            <span className="avatar">{initials}</span>
            <div className="grow">
              <div className="name truncate">{state.workspace}</div>
              <div className="sub">Voice agents · {state.agents.length}</div>
            </div>
            <ChevronsUpDown size={14} color="var(--ink-3)" />
          </div>
          <div className="version-switch" role="radiogroup" aria-label="Prototype version">
            <span className="mono">Version</span>
            <div className="seg">
              {(['v1', 'v2'] as const).map((v) => (
                <button key={v} role="radio" aria-checked={version === v} className={version === v ? 'on' : ''} title={v === 'v1' ? 'Analytics and Alerts as separate pages' : 'Alerts as a tab inside Analytics'} onClick={() => setVersion(v)}>
                  {v.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          <nav>
            <div className="nav-group mono">
              <LayoutGrid size={14} /> Workspace
            </div>
            <div className="nav">
              {NAV.map((n) => (
                <NavLink key={n.to} to={n.to} onClick={() => setMenu(false)} className={activeNav === n.to ? 'active' : ''}>
                  {n.label}
                  {n.to === badgeOn && openAlerts.length > 0 && (
                    <span className={`nav-count ${critical ? 'bad' : 'warn'}`} title={`${openAlerts.length} open incident${openAlerts.length === 1 ? '' : 's'}`}>
                      {openAlerts.length}
                    </span>
                  )}
                </NavLink>
              ))}
            </div>
          </nav>
          <div className="sidebar-foot">
            <div className="small muted" style={{ padding: '0 6px' }}>
              Demo workspace. Calls and AI extraction are simulated in your browser.
            </div>
            <div className="switcher">
              <span className="avatar">JD</span>
              <div className="grow">
                <div className="name">John Doe</div>
                <div className="sub">Owner</div>
              </div>
            </div>
          </div>
        </div>
      </aside>

      <main className="main">
        <div className="topbar">
          <div className="crumbs mono">
            <Button className="menu-btn" icon onClick={() => setMenu(true)} aria-label="Open menu">
              <Menu size={14} />
            </Button>
            <span className="hide-sm">{state.workspace}</span>
            <span className="sep hide-sm">▶</span>
            {crumbs.map((c, i) => (
              <span key={c} className={i === crumbs.length - 1 ? 'faint' : 'hide-sm'}>
                {i > 0 && <span className="sep">▶ </span>}
                {c}
              </span>
            ))}
          </div>
          <div className="row">
            {queue ? (
              <span className="row small muted" aria-live="polite">
                <Loader2 size={13} className="spin" />
                Extracting {queue.done} of {queue.total}
                <span className="progress hide-sm" style={{ width: 90, marginTop: 0 }}>
                  <i style={{ width: `${(queue.done / queue.total) * 100}%` }} />
                </span>
              </span>
            ) : (
              fastForwarded && (
                <span className="small faint hide-sm" title="Simulated calls moved the demo clock forward">
                  Demo clock · {fmtDateTime(clock)}
                </span>
              )
            )}
          </div>
        </div>

        <Routes>
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/analytics/alerts" element={v2 ? <Analytics tab="alerts" /> : <Redirect to="/alerts" />} />
          <Route path="/alerts" element={v2 ? <Redirect to="/analytics/alerts" /> : <Alerts />} />
          <Route path="/alerts/new" element={<AlertEditor />} />
          <Route path="/alerts/:id" element={<AlertEditor />} />
          <Route path="/structured-output" element={<StructuredOutput />} />
          <Route path="/sessions" element={<Sessions onSimulate={() => setSimulate(true)} />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/analytics" replace />} />
        </Routes>
      </main>

      <DrillDrawer />
      <SessionDrawer />
      {simulate && <SimulateModal onClose={() => setSimulate(false)} />}
      <Toasts />
    </div>
  )
}
