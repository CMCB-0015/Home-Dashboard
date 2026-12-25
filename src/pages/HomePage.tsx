import { CameraRow } from '../components/home/CameraRow'
import { CarTile } from '../components/home/CarTile'
import { ClimateTile } from '../components/home/ClimateTile'
import { IrrigationTile } from '../components/home/IrrigationTile'
import { LightsTile } from '../components/home/LightsTile'
import { MusicStrip } from '../components/home/MusicStrip'
import { VacuumTile } from '../components/home/VacuumTile'
import { WeatherTile } from '../components/home/WeatherTile'
import { StatusBar } from '../components/StatusBar'
import { useBoard } from '../components/home/board'
import { Connected, SafeTile } from '../components/home/bits'

/** The first page. Where each tile sits is in look.css (.fit for the Slate, .phone for phones). */
export function HomePage() {
  const { fit, goTo } = useBoard()
  return (
    <div className="page">
      {!fit && <StatusBar onOpenPlanner={() => goTo(1)} />}
      <Connected cat="vehicles" tile="t-car" title="Tesla" to="/vehicles"><CarTile /></Connected>
      <Connected cat="climate" tile="t-clim" title="Climate" to="/climate"><ClimateTile /></Connected>
      <SafeTile tile="t-wx" title="Weather"><WeatherTile /></SafeTile>
      <Connected cat="lights" tile="t-lights" title="Lights" to="/lights"><LightsTile /></Connected>
      <Connected cat="vacuum" tile="t-vac" title="Vacuum" to="/vacuum"><VacuumTile /></Connected>
      <Connected cat="irrigation" tile="t-irr" title="Irrigation" to="/irrigation"><IrrigationTile /></Connected>
      <Connected cat="cameras" tile="t-cams" title="Cameras" to="/cameras"><CameraRow /></Connected>
      <Connected cat="sonos" tile="t-son" title="Music"><MusicStrip /></Connected>
    </div>
  )
}
