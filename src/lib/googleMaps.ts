// Google Maps (JavaScript API) for Panel: one loader shared by every map
// (weather radar, Tesla), the dark and light styles that match the dashboard, and a
// flag for when Google refuses the key. The key is Panel's google_maps_key setting.

interface Ink { land: string; sea: string; park: string; road: string; highway: string; line: string; text: string; seaText: string }
const style = (c: Ink) => [
  { elementType: 'geometry', stylers: [{ color: c.land }] },
  { elementType: 'labels.text.fill', stylers: [{ color: c.text }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: c.land }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: c.sea }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: c.seaText }] },
  { featureType: 'water', elementType: 'labels.text.stroke', stylers: [{ color: c.sea }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: c.road }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: c.highway }] },
  { featureType: 'road', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'road.local', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ visibility: 'on' }, { color: c.park }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'administrative', elementType: 'geometry.stroke', stylers: [{ color: c.line }] },
  { featureType: 'administrative.land_parcel', stylers: [{ visibility: 'off' }] },
]
const DARK = style({ land: '#25323d', sea: '#14252f', park: '#253a33', road: '#364552', highway: '#465867', line: '#3b5563', text: '#9db2c1', seaText: '#6f8897' })
const LIGHT = style({ land: '#f4f5f0', sea: '#c3deec', park: '#dcebd2', road: '#dfe3e2', highway: '#ccd4d9', line: '#c9cfcf', text: '#45606f', seaText: '#5d8296' })
/** The map's colors for the theme, and the plain color behind the tiles while they load */
export const mapLook = (dark: boolean) => ({ styles: dark ? DARK : LIGHT, backgroundColor: dark ? '#14252f' : '#c3deec' })

/* eslint-disable @typescript-eslint/no-explicit-any */
let mapsLoad: Promise<any> | null = null
let authFailed = false
/** Google rejected the key (wrong key, API not turned on, or the website restriction) */
export const mapsAuthFailed = () => authFailed

export function loadMaps(key: string): Promise<any> {
  const w = window as any
  if (w.google?.maps?.Map) return Promise.resolve(w.google.maps)
  if (mapsLoad) return mapsLoad
  mapsLoad = new Promise((resolve, reject) => {
    w.__panelMapsReady = () => resolve(w.google.maps)
    // Google calls this when it doesn't accept the key
    w.gm_authFailure = () => { authFailed = true; window.dispatchEvent(new Event('panel-maps-auth')) }
    const s = document.createElement('script')
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&callback=__panelMapsReady`
    s.async = true
    s.onerror = () => { mapsLoad = null; reject(new Error('Couldn’t load Google Maps. Check the internet connection')) }
    document.head.appendChild(s)
  })
  return mapsLoad
}
