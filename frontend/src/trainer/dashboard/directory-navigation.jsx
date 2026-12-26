import { createContext, useLayoutEffect, useMemo } from 'react'
import { useLocation } from 'react-router-dom'
import { useStore } from '../../store/useStore.js'

export const DirectoryNavigation = createContext(null)

export function isDirectoryProfile(location, pending) {
  return location.pathname === pending.profilePath && location.state?.directoryEntry === pending.directoryKey
}

export function isDirectoryReturn(location, pending) {
  return (location.pathname === pending.directoryPath && location.key === pending.directoryKey) ||
    (location.pathname === '/trainer/athletes' && location.state?.directoryEntry === pending.directoryKey)
}

// The active page remounts across paths. Keep only the current directory round trip.
export function DirectoryNavigationScope({ children }) {
  const location = useLocation()
  const ownerId = useStore(state => state.user?.id)
  const pending = useMemo(() => ({ current: null }), [ownerId])
  useLayoutEffect(() => useStore.subscribe?.((next, previous) => {
    if (next.user?.id !== previous.user?.id) pending.current = null
  }), [pending])
  useLayoutEffect(() => {
    const trip = pending.current
    if (trip && !isDirectoryProfile(location, trip) && !isDirectoryReturn(location, trip)) {
      pending.current = null
    }
  }, [location, pending])
  return <DirectoryNavigation.Provider value={{ location, pending: ownerId ? pending : null }}>{children}</DirectoryNavigation.Provider>
}
