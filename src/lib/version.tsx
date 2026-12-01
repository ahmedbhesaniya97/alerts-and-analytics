import { createContext, useContext, useState, type ReactNode } from 'react'

/**
 * Which layout the prototype shows.
 * v1: Analytics and Alerts are separate pages in the sidebar.
 * v2: a single Analytics page, with Alerts as a tab inside it.
 */
export type AppVersion = 'v1' | 'v2'

const KEY = 'voice-analytics-version'
const Ctx = createContext<{ version: AppVersion; setVersion: (v: AppVersion) => void }>({ version: 'v1', setVersion: () => {} })

function read(): AppVersion {
  try {
    return localStorage.getItem(KEY) === 'v2' ? 'v2' : 'v1'
  } catch {
    return 'v1'
  }
}

export function VersionProvider({ children }: { children: ReactNode }) {
  const [version, set] = useState<AppVersion>(read)
  const setVersion = (v: AppVersion) => {
    set(v)
    try {
      localStorage.setItem(KEY, v)
    } catch {
      // Private mode etc.: the choice just won't survive a reload.
    }
  }
  return <Ctx.Provider value={{ version, setVersion }}>{children}</Ctx.Provider>
}

export const useVersion = () => useContext(Ctx)
