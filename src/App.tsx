import { Routes, Route } from 'react-router-dom'
import { HomeProvider, useHome } from './lib/useHome'
import { LockScreen } from './components/LockScreen'
import { Notice } from './components/Notice'
import { IdleOverlay } from './components/IdleOverlay'
import { Safe } from './components/home/bits'
import { Pager } from './pages/Pager'
import { ClimatePage } from './pages/details/ClimatePage'
import { LightsPage } from './pages/details/LightsPage'
import { CamerasPage } from './pages/details/CamerasPage'
import { VacuumPage } from './pages/details/VacuumPage'
import { IrrigationPage } from './pages/details/IrrigationPage'
import { VehiclesPage } from './pages/details/VehiclesPage'
import { AlertsPage } from './pages/details/AlertsPage'

/** Shown only if a whole page breaks; it also tries again by itself after a few seconds */
function Stopped() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-5 p-6 text-center">
      <h1 className="font-display text-[30px] font-semibold">This screen stopped</h1>
      <button type="button" onClick={() => window.location.assign('/')} className="h-15 rounded-full bg-ink px-8 text-[17px] font-semibold text-on-ink">Start it again</button>
    </div>
  )
}

function Screens() {
  const { lock } = useHome()
  if (lock !== 'open') return <LockScreen />
  return (
    <Safe instead={() => <Stopped />}>
      <Routes>
        <Route path="/" element={<Pager />} />
        <Route path="/climate" element={<ClimatePage />} />
        <Route path="/lights" element={<LightsPage />} />
        <Route path="/cameras" element={<CamerasPage />} />
        <Route path="/vacuum" element={<VacuumPage />} />
        <Route path="/irrigation" element={<IrrigationPage />} />
        <Route path="/vehicles" element={<VehiclesPage />} />
        <Route path="/alerts" element={<AlertsPage />} />
        <Route path="/sonos" element={<Pager />} />
        <Route path="*" element={<Pager />} />
      </Routes>
      <IdleOverlay />
    </Safe>
  )
}

export default function App() {
  return (
    <HomeProvider>
      <Screens />
      <Notice />
    </HomeProvider>
  )
}
