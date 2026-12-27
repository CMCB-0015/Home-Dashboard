import { CameraWindow } from '../cameras/CameraWindow'
import { ListsWindow } from './ListsWindow'
import { MusicWindow } from './MusicWindow'
import { WeatherWindow } from './WeatherWindow'
import { useBoard } from './board'

/** The windows over the board: weather, speakers and music, shopping lists, a camera's events */
export function Windows() {
  const { win, close } = useBoard()
  if (!win) return null
  if (win.kind === 'weather') return <WeatherWindow key={win.day} day={win.day} tab={win.tab} onClose={close} />
  if (win.kind === 'music') return <MusicWindow onClose={close} />
  if (win.kind === 'camera') return <CameraWindow key={win.id} startId={win.id} onClose={close} />
  return <ListsWindow onClose={close} />
}
