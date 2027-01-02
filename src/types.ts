// The shape of everything the dashboard shows. The backend returns exactly
// this, whether it's demo data or live data from each service.

export type Category =
  | 'climate' | 'lights' | 'cameras' | 'vacuum' | 'irrigation'
  | 'vehicles' | 'sonos' | 'weather' | 'calendar' | 'list'

export type ThermostatMode = 'heat' | 'cool' | 'heat_cool' | 'eco' | 'off'

export interface Thermostat {
  id: string; name: string; room: string
  currentTempF: number; targetTempF: number; humidityPct: number
  mode: ThermostatMode
  /** Modes this thermostat offers */
  modes?: ThermostatMode[]
  /** Heat · Cool mode keeps the temperature between two targets */
  targetLowF?: number | null; targetHighF?: number | null
  /** Heating or cooling right now */
  action?: 'heating' | 'cooling' | 'idle' | 'off' | null
  /** When the mode last changed (ISO time) — the card shows "Since 9:12 PM" while off */
  modeSince?: string
}

export interface Light {
  id: string; name: string; room: string; on: boolean; brightnessPct: number
  /** The light's current color as #rrggbb (white lights too), or null when unknown */
  color?: string | null
  /** Current white tone in kelvin when it's in white mode */
  kelvin?: number | null
  /** What the bulb can do */
  supports?: { color: boolean; white: boolean; dim: boolean }
  minKelvin?: number; maxKelvin?: number
  /** Outside light (patio, yard, garage...) */
  outdoor?: boolean
  /** On a timer all the time (front door, garage, side yard) */
  timer?: boolean
  /** A Hue room or zone that controls several lights at once */
  isGroup?: boolean
  available?: boolean
  /** A smart outlet (VeSync) running lights: on/off only, never touched by All off (1.29.0) */
  outlet?: boolean
  /** The outlet's power draw right now, in watts (null if it doesn't report one) */
  watts?: number | null
}

/** One of the four buttons on the Lights card */
export interface QuickLight {
  label: string
  lightId: string | null
  /** Why it isn't matched to a light */
  reason?: string
}

export interface LightScene { id: string; name: string; room: string }

/** "Bedside lamp after TV" — lives in Home Assistant, adjusted from the dashboard */
export interface BedtimeLamp {
  status: 'ready' | 'not-set-up' | 'no-tv' | 'no-lamp' | 'offline'
  enabled: boolean
  /** "20:00" */
  start: string
  end: string
  lastRun: string | null
  message?: string
}

export interface Lighting {
  quick: QuickLight[]
  scenes: LightScene[]
  /** The two Bedroom overhead cans, controllable together or separately */
  cans: { groupId: string; windowId: string; dresserId: string } | null
  bedtime: BedtimeLamp
  /** Names in src/config/home.ts that didn't match a light, with what's available */
  notes: string[]
}

export interface Camera {
  id: string; name: string; status: 'online' | 'offline'
  lastMotionAt: string | null
  snapshotUrl: string | null      // latest motion thumbnail
  liveUrl: string | null          // unused (live view runs in Panel's pop-up)
  /** Battery % (S3 Pro is a battery camera) */
  battery: number | null
  /** What the camera's AI saw last: Person, Vehicle, Pet or plain Motion */
  lastEvent: 'Person' | 'Vehicle' | 'Pet' | 'Motion' | 'Package' | 'Sound' | null
  /** Solar panel reading from the camera ("Solar Intensity"); 1 at night */
  solar: number | null
  /** The camera's "Enabled" switch is off (Stargazing, or turned off in the Eufy app) */
  off: boolean
}

/** One motion in a camera's history (the camera window, 2.2.0) */
export interface CameraEvent {
  id: string
  /** The recording's start, or when the picture came (ISO) */
  at: string
  /** Person / Motion from the HomeBase; Pet, Vehicle… from an Away push */
  label: string
  /** The HomeBase has a recording of it */
  clip: boolean
  /** The clip's length in seconds, once Panel has fetched it */
  dur: number | null
  /** The picture (960 px) and its thumbnail (320 px); null when there's none yet */
  pic: string | null
  thumb: string | null
}
/** GET /api/camera-events?camera=… */
export interface CameraEvents {
  camera: string
  events: CameraEvent[]
  /** Clips from the HomeBase: listed fine, not read yet, the eufy integration too old, no HomeBase 3, a problem, or sample data */
  clips: 'ok' | 'starting' | 'update' | 'none' | 'error' | 'demo'
  note: string | null
  version: number
}

/** HomeBase Security mode; 'other' = disarmed, schedule or a custom mode set in the Eufy app */
export type GuardMode = 'home' | 'away' | 'other'

/** One room on the dashboard's floor plan (shapes from src/config/home.ts) */
export interface VacuumRoom {
  id: string; name: string; color: string
  /** Which box gets the label */
  main: number
  rects: number[][]
  /** The Roborock room number (null = the name didn't match a Roborock room) */
  segment: number | null
}

/** Average seconds, by mode: whole runs (by runKey) and single rooms (by room id) */
/** A clean set to start later ("Start at…"), kept by Panel — not a Roborock schedule */
export interface ScheduledClean {
  id: string
  at: string
  createdAt: string
  /** skipped: at the time the robot was busy / had just cleaned / the dock or battery wasn't ready (see reason) */
  state: 'pending' | 'skipped' | 'missed'
  reason: string | null
  name: string
  /** The Start command it will send */
  cmd: { action: 'preset' | 'clean'; preset?: string; rooms?: string[]; vacuum?: boolean; mop?: boolean; suction?: string; water?: string; route?: string; passes?: number; name?: string }
  /** Rooms it cleans (all rooms for a full clean) */
  rooms: string[]
}

export interface VacuumEstimates {
  runs: Partial<Record<'vacmop' | 'vac' | 'mop', Record<string, number>>>
  rooms: Partial<Record<'vacmop' | 'vac' | 'mop', Record<string, number>>>
}

export interface VacuumPreset {
  id: string; name: string
  /** "Vacuum + mop" */
  sub: string
  color: string
  rooms: string[]
  vacuum: boolean; mop: boolean
  available: boolean
  reason?: string
}

export interface VacuumState {
  name: string
  state: 'docked' | 'cleaning' | 'paused' | 'returning' | 'idle' | 'error'
  batteryPct: number | null
  /** What's wrong when state is "error" (stuck, brush jammed…) */
  error: string | null
  dock: {
    cleanWater: 'ok' | 'empty' | null
    dirtyWater: 'ok' | 'full' | null
    mopDrying: boolean | null
    dryingMinutes: number | null
    /** Other dock problem, in words */
    problem: string | null
  }
  /** Room the robot is in (our room id), when Home Assistant says */
  currentRoom: string | null
  /** The run started from the dashboard (or a full clean) */
  run: { name: string; rooms: string[]; startedAt: string; mode?: 'vacmop' | 'vac' | 'mop'; reps?: number } | null
  /** When the run should be done (average of the last 5 runs of this kind, or of its rooms); null when there's nothing to go on yet */
  finishAt?: string | null
  /** Running past its typical time: shown as "Finishing up" instead of a time */
  finishingUp?: boolean
  /** Learned times (seconds, average of the last 5) for estimating a run before it starts */
  estimates?: VacuumEstimates
  /**
   * Dock dust bin (Settings → Roborock). autoEmpty = what Panel last set (HA can't
   * read it back; null = never set from Panel). emptyMode from the dock's Empty mode select.
   */
  dust?: { autoEmpty: boolean | null; emptyMode: string | null; emptyModeOptions: string[] }
  cleanMinutes: number | null
  cleanAreaFt2: number | null
  /** Current Roborock settings, as Roborock names them */
  suction: string | null
  suctionOptions: string[]
  mopIntensity: string | null
  mopIntensityOptions: string[]
  mopRoute: string | null
  mopRouteOptions: string[]
  rooms: VacuumRoom[]
  presets: VacuumPreset[]
  /** Drawn areas work (the floor plan is lined up with the robot's map) */
  areas: boolean
  /** Lining the map up with the robot's own (Areas → Line up the map) */
  lineUp?: { dockRead: boolean; done: boolean; fromConfig: boolean }
  /** Cleans set to start later (kept by Panel on the Lenovo), soonest first */
  scheduled?: ScheduledClean[]
  lastCleanAt: string | null
}

export interface IrrigationZone {
  id: string; name: string; isWatering: boolean; minutesLeft: number | null
  rainDelay: boolean; nextRunAt: string | null; lastRunAt: string | null
  /** Paused mid-run from the dashboard; resumes on its own at resumesAt */
  isPaused?: boolean; resumesAt?: string | null
}

export interface QuickRun {
  id: string
  label: string
  /** zone = runs one zone for some minutes; schedule = runs a whole Rachio schedule */
  kind?: 'zone' | 'schedule'
  /** Default minutes (zone runs) */
  minutes?: number
  /** Zone names it waters (shown when holding a schedule chip) */
  zoneNames?: string[]
  lastRunAt?: string | null
  /** e.g. "2 min" or "Schedule" */
  detail: string
  available: boolean
  /** Why it's unavailable (name didn't match), shown on the detail page */
  reason?: string
  /** Zones it waters, so the screen can update right away */
  zoneIds?: string[]
}

/** One scheduled run on the week strip */
export interface IrrigationRun {
  /** scheduleId + start time */
  id: string
  scheduleId: string | null
  name: string
  at: string
  /** Estimated length */
  minutes: number | null
  zoneNames: string[]
  skipped: boolean
  /** Why Rachio skipped it (MANUAL, WEATHER, …) */
  skipCause?: string | null
  /** Rachio can only skip a schedule's next run */
  canSkip: boolean
  reason?: string
}

/** What's watering right now (for the countdown ring) */
export interface IrrigationWatering {
  zoneId: string
  zoneName: string
  /** Current zone: when it started and how long it runs */
  zoneStartedAt: string | null
  zoneSeconds: number | null
  /** While paused: seconds that were left when it paused */
  pausedRemainingSec?: number | null
  nextZone: string | null
  schedule: string | null
  doneAt: string | null
  /** Every zone in this run, in order, with its run time (seasonal shift applied) */
  zones?: RunZone[]
  /** Position of the current zone in `zones` (0-based) */
  index?: number
}

/** One zone in the running schedule's list */
export interface RunZone {
  zoneId: string
  name: string
  /** Run time in seconds (null if unknown) */
  seconds: number | null
  state: 'done' | 'now' | 'next' | 'skipped'
}

export interface IrrigationSummary {
  nextRun: { name: string; at: string; minutes?: number | null } | null
  /** The next 7 days, today first (local dates YYYY-MM-DD) */
  week?: { date: string; runs: IrrigationRun[] }[]
  watering?: IrrigationWatering | null
  /** A scheduled run that didn't start (rain, wind or skipped in the Rachio app) */
  lastSkipped?: { name: string; at: string } | null
  quickRuns: QuickRun[]
  /** "Skip tomorrow's runs" button state */
  skipTomorrow: { available: boolean; skipped: boolean; label: string }
  /** Quick runs set to start later, kept by Panel (not Rachio), soonest first */
  scheduled?: ScheduledQuickRun[]
}

/** A quick run set to start later ("Start at…") */
export interface ScheduledQuickRun {
  id: string
  at: string
  createdAt: string
  /** pending = waiting for its time; waiting = due, but something else is watering / Rachio busy; missed = didn't start (Run now or dismiss) */
  state: 'pending' | 'waiting' | 'missed'
  reason: string | null
  /** A whole Rachio schedule (e.g. "Lawns"): its name. Zones/minutes are Rachio's estimate; the schedule's own times that day are used */
  schedule?: string | null
  zones: { zoneId: string; name: string; minutes: number }[]
}

/** The Tesla (WillaWilla), from Teslemetry through Home Assistant */
export interface TirePsi { psi: number; at: string }

export interface Tesla {
  name: string
  /** Awake and talking to Teslemetry (asleep cars wake on the first command) */
  online: boolean
  batteryPct: number | null
  rangeMi: number | null
  charging: 'charging' | 'starting' | 'complete' | 'stopped' | 'unplugged' | 'no_power'
  plugged: boolean
  chargeLimitPct: number | null
  chargeLimitMin: number
  chargeLimitMax: number
  /** Requested charging current, and the most the charger allows */
  chargeAmps: number | null
  chargeAmpsMax: number
  /** Live while charging */
  chargerAmps: number | null
  chargeRateMph: number | null
  doneAt: string | null
  portOpen: boolean | null
  /** Scheduled charging (null when Home Assistant doesn't show it) */
  schedule: { enabled: boolean; time: string | null } | null
  locked: boolean | null
  insideF: number | null
  outsideF: number | null
  climateOn: boolean
  targetF: number | null
  minF: number
  maxF: number
  /** Seat levels: 1–3 heat, −1 to −3 cooling, 0 off */
  driver: number
  passenger: number
  rear: number
  /** Front seats can cool */
  coolingSeats: boolean
  /** null = this control isn't in Home Assistant */
  wheel: boolean | null
  frontDefrost: boolean | null
  rearDefrost: boolean | null
  frunkOpen: boolean | null
  trunkOpen: boolean | null
  /** Windows vented (Teslemetry "Vent windows"); null = not in Home Assistant */
  windowsVented?: boolean | null
  atHome: boolean
  driving: boolean
  speedMph: number | null
  /** Only when the navigation destination is Home — never a guess */
  /** The Home Assistant zone the car is in, other than home (e.g. "Work") */
  zone?: string | null
  /** This drive so far (while driving) */
  drive?: { startedAt: string | null; miles: number | null } | null
  /** Tire pressures in psi, each with when it last reported (Teslemetry tire pressure entities) */
  tires?: { fl: TirePsi | null; fr: TirePsi | null; rl: TirePsi | null; rr: TirePsi | null } | null
  /** Recommended cold tire pressure */
  tirePsi?: number
  enRouteHome: { minutes: number | null; miles: number | null; arriveAt: string | null; near: string | null; trafficDelayMin?: number | null } | null
  location: { lat: number; lon: number } | null
  /** Compass heading of the car (0 = north): reported by the car, or worked out from the drive */
  heading?: number | null
  /** Where the car has been on this drive (while driving) */
  trail?: { lat: number; lon: number }[] | null
  /** Google's route from the car to home, while navigating home (needs the Routes API on the Maps key) */
  routeAhead?: { lat: number; lon: number }[] | null
  /** Home's position (Home Assistant's home zone) */
  home?: { lat: number; lon: number } | null
  updatedAt: string
}

export interface Vehicle {
  id: string; name: string; detail: string; kind: 'ev' | 'phev'
  color: string
  batteryPct: number; rangeMi: number
  fuelPct?: number; fuelRangeMi?: number
  charging: 'charging' | 'complete' | 'plugged' | 'unplugged'
  locked: boolean; insideTempF: number | null
  updatedAt: string
  canCommand: boolean
}

export interface SonosState {
  /** The speaker running what's shown (the group's lead speaker) */
  id?: string
  /** Speakers playing it, e.g. "Patio 1 + Patio 2" */
  room: string
  groupSize: number
  playing: boolean; title: string; subtitle: string
  artUrl: string | null
  positionSec: number; durationSec: number; volumePct: number
  shuffle?: boolean
  /** The Favorite or preset it was started from on the dashboard, when known */
  from?: string | null
  /** Every Sonos speaker, for the Sonos page */
  speakers?: SonosSpeaker[]
  /** Sonos Favorites (Tidal playlists saved in the Sonos app) */
  favorites?: SonosFavorite[]
  /** Quick-play buttons from src/config/home.ts */
  presets?: SonosPreset[]
  /** One-tap speaker groups on the Sonos page */
  groupChips?: { label: string; speakerIds: string[] }[]
}

export interface SonosSpeaker {
  id: string; name: string; room: string | null
  available: boolean
  volumePct: number
  state: string
  /** Speakers in its group, lead speaker first (just itself when alone) */
  group: string[]
}

export interface SonosFavorite { id: string; name: string; kind: string; art: string | null }

export interface SonosPreset {
  id: string; name: string
  /** "Patio 1 + Patio 2" */
  where: string
  /** "Vol 30" */
  volume: string
  shuffle: boolean
  available: boolean
  /** Why it can't play (a name didn't match) */
  reason?: string
  /** The Sonos Favorite it plays */
  favorite?: string
  /** Saved from the Sonos page (can be renamed or deleted there) */
  saved?: boolean
}

export interface QueueItem { position: number; title: string; artist: string; current: boolean }

export type WeatherIcon = 'sun' | 'moon' | 'pcloudy' | 'pcloudy-night' | 'cloudy' | 'fog' | 'rain' | 'storm' | 'snow'

export interface WeatherHour {
  time: string; tempF: number; rainChancePct: number
  /** Rain in this hour, inches */
  rainIn: number
  icon: WeatherIcon
  /** Dew point, °F (one decimal) */
  dewF?: number
  /** Relative humidity, % */
  humidityPct?: number
  windMph?: number; windDir?: string; gustMph?: number
  /** Not sent by the backup weather source */
  uvIndex?: number; aqi?: number
}

export interface WeatherDay {
  date: string; icon: WeatherIcon; condition: string
  highF: number; lowF: number; rainChancePct: number
  /** Total rain for the day, inches */
  rainIn: number
  sunrise: string; sunset: string
  windMph: number; windDir: string; gustMph: number
  /** Not sent by the backup weather source */
  uvIndex?: number
  humidityMin: number; humidityMax: number
  /** The day's average humidity, % */
  humidityAvg?: number
  /** The day's average dew point, °F */
  dewPointF: number
}

export interface TideEvent {
  /** When (ISO, UTC) */
  time: string
  /** Feet above mean lower low water (the 0 ft line); negative = a minus tide */
  ft: number
  high: boolean
}

/** Tide highs and lows from NOAA for about the next 9 days */
export interface Tides {
  station: string
  stationName: string | null
  events: TideEvent[]
  updatedAt: string
}

export interface WeatherSourceStatus {
  name: string
  role: 'main' | 'backup'
  /** null = not tried yet */
  ok: boolean | null
  lastOk: string | null
  lastTry: string | null
  error: string | null
}

/** Which weather source is in use (Settings → Weather) */
export interface WeatherStatus {
  source: 'open-meteo' | 'nws' | null
  sourceName: string | null
  updatedAt: string | null
  sources: WeatherSourceStatus[]
}

export interface Weather {
  /** Rain hour by hour over the 24 whole hours before this one (2.3.0), oldest first. Missing
   * when the backup forecast is in use or the request didn't answer. */
  rainPast?: { time: string; inches: number }[]
  /** Where rainPast came from, e.g. "Open-Meteo estimate" */
  rainPastSource?: string
  location: string
  /** Where this forecast came from ("Open-Meteo" or "National Weather Service") */
  source?: string
  updatedAt: string
  /** For the radar map */
  lat?: number; lon?: number
  current: {
    tempF: number; feelsLikeF: number; condition: string; icon: WeatherIcon
    humidityPct: number; dewPointF: number
    windMph: number; windDir: string; gustMph?: number
    rainChancePct: number; uvIndex?: number; aqi: number | null
    isDay?: boolean
  }
  today: { highF: number; lowF: number; sunrise: string; sunset: string }
  /** Every 2 hours from now (older layout) */
  hourly: { time: string; tempF: number; rainChancePct: number }[]
  /** Every hour from midnight today, 7 days */
  hours?: WeatherHour[]
  /** The rest of tonight (sunset to tomorrow's sunrise), worded for night: the Today column after dark */
  tonight?: { icon: WeatherIcon; condition: string }
  /** Today first, then the next 6 days */
  daily: (Pick<WeatherDay, 'date' | 'icon' | 'highF' | 'lowF' | 'rainChancePct'> & Partial<WeatherDay>)[]
}

export interface CalendarEvent {
  id: string; title: string; location: string | null
  start: string; end: string | null; allDay: boolean; color: string
  /** Which calendar it's on ("Family") */
  calendar?: string
  description?: string | null
  /** Home Assistant's calendar it's on (calendar.family) — needed to change it */
  calendarId?: string
  /** Google's id for the event or series (iCalUID) */
  uid?: string | null
  /** One occurrence of a repeating event: Google's id for that occurrence */
  recurrenceId?: string | null
  /** Part of a repeating series */
  repeating?: boolean
  /** Just changed from the dashboard; Google has it, Home Assistant hasn't caught up yet */
  saving?: boolean
}

export interface CalendarInfo {
  id: string; name: string; color: string
  /** Panel can add and change events on it (Google says you're an owner or editor) */
  writable?: boolean
}

/** Panel's own link to Google Calendar, for adding, editing and deleting events */
export interface CalendarWrite {
  /** The Google client ID and secret are in the Configuration tab */
  configured: boolean
  /** Linked to a Google account */
  linked: boolean
  account: string | null
  problem: string | null
}

/** One item on a Bring! list (through Home Assistant's to-do lists) */
export interface ShoppingItem {
  /** Home Assistant's id for the item */
  id: string
  text: string
  /** Bring!'s "specification": amount or note ("2 lbs", "organic"); empty if none */
  spec: string
  /** Checked off — Bring! keeps these as "Recently" items, the card shows them as Recent chips */
  done: boolean
}

/** A Bring! list, named as it is in Bring! */
export interface ShoppingListInfo {
  /** Home Assistant's to-do entity, e.g. todo.home */
  id: string
  name: string
  /** Items still to buy */
  open: number
  /** False while Bring! (or the integration) isn't responding */
  available: boolean
}

export interface ShoppingState {
  lists: ShoppingListInfo[]
  /** Each list's items, by list id (open ones first, then recently bought) */
  items: Record<string, ShoppingItem[]>
}

/** A game or race from The Brief's schedule feed, for the status bar */
export interface SportsEvent {
  id: string
  /** suns · dbacks · f1 · golf · major */
  kind: string
  /** "Suns vs. Portland", "Mexico City GP", "The Masters · Round 3" */
  title: string
  start: string
  end?: string | null
  /** TV channel (not shown for F1, always Apple TV) */
  channel?: string | null
  /** Big events (F1 races, golf majors) show up to 3 days ahead */
  big?: boolean
  /** This game's page in The Brief */
  link?: string | null
}

/** A Vandenberg launch from Twilight's feed, for the status bar */
export interface LaunchEvent {
  id: string
  /** "Falcon 9" */
  vehicle: string
  /** "Starlink 17-4" (null when the feed has none) */
  mission: string | null
  /** Launch time (or the day, when not firm) */
  t0: string
  /** false = only the day is known ("time TBD") */
  firm: boolean
  /** Go · Hold · TBD */
  status: string
  /** Twilight opened to this launch */
  url: string | null
}

export type Severity = 'info' | 'warning' | 'critical'

export interface AlertItem {
  id: string; category: Category; severity: Severity
  message: string; deviceName: string; timestamp: string
  /** Opens in a new browser tab when the chip is tapped (a path = on Home Assistant, port 8123) */
  link?: string
}

export interface HomeState {
  /** Build of the screens the server serves; screens reload when it changes */
  build?: string
  thermostats: Thermostat[]
  lights: Light[]
  /** Lights card setup: quick buttons, scenes, bedroom cans, bedtime lamp */
  lighting?: Lighting
  cameras: Camera[]
  guardMode: GuardMode
  /** Stargazing: motion lights off until this time (ISO), null when off */
  stargazingUntil: string | null
  /** The eufy-sdk bridge app's page in Home Assistant (Restart); a path = on this machine */
  eufyBridgeUrl?: string
  /** Changes when a camera's event history does (a new picture, recording or clip length): the open camera window refetches */
  cameraEventsVersion?: number
  /** The vacuum card (null = not found in Home Assistant) */
  vacuum?: VacuumState | null
  irrigationZones: IrrigationZone[]
  irrigation: IrrigationSummary
  vehicles: Vehicle[]
  /** The Tesla card (null = not found in Home Assistant) */
  tesla?: Tesla | null
  sonos: SonosState | null
  weather: Weather | null
  weatherStatus?: WeatherStatus
  /** Tide highs and lows (null = NOAA not reached yet) */
  tides?: Tides | null
  calendar: CalendarEvent[]
  /** The calendars shown, with their colors */
  calendars?: CalendarInfo[]
  /** The days the calendar list covers (the month view asks the server for others) */
  calendarRange?: { start: string; end: string }
  /** Google Maps key for the weather radar (a browser key; empty = radar shows how to add one) */
  mapsKey?: string | null
  /**
   * Screensaver (Settings menu, saved on the Lenovo). enabled = on in the menu AND
   * `idle_dim` on in the app's Configuration (master = that switch). brightness = clock
   * & text %, chips = notification chip % (0 hides them).
   */
  idle?: { enabled: boolean; on?: boolean; master?: boolean; minutes: number; brightness: number; chips?: number }
  /** Holiday screensaver themes (1.30.0), by theme id; saved on the Lenovo, kept year to year */
  holidays?: Record<string, HolidaySettings>
  /** Whether the calendar can add, edit and delete events (Panel's Google link) */
  calendarWrite?: CalendarWrite
  /** Upcoming games and races from The Brief (empty until its schedule feed exists) */
  sports?: SportsEvent[]
  /** Upcoming Vandenberg launches from Twilight */
  launches?: LaunchEvent[]
  /** Bring! shopping lists (null = no Bring! list in Home Assistant yet) */
  shopping?: ShoppingState | null
  /** The Connections menu's "More connections": everything without a card (1.34.0) */
  connections?: Connection[]
  /** Status chips swiped away (1.37.0): "<chip id>|<fingerprint>" keys, see statusItems.ts */
  dismissedChips?: string[]
  /** Calendar ids whose events become status-bar chips (Settings → Calendar); null/absent = the statusBar.calendars default */
  chipCalendars?: string[] | null
  /** The TVs pop-up (1.35.0) */
  tvs?: TvState[]
  /** The bedroom fan pop-up (1.35.0); null = not in Home Assistant */
  bedroomFan?: BedroomFan | null
  /** The GE Profile range (1.36.0): Range window + the red "on" chip; null = not in Home Assistant */
  range?: RangeState | null
  alerts: AlertItem[]
  /**
   * Where each section's data comes from:
   * live = real data · demo = made-up sample data (testing without Home Assistant)
   * off = not connected yet, so the card shows as a placeholder
   */
  sources?: Partial<Record<Category, 'live' | 'demo' | 'off'>>
  /** False when the dashboard is running but can't reach Home Assistant */
  homeAssistant?: 'connected' | 'connecting' | 'not-configured'
}

/** One holiday theme's choices (Settings → Holiday themes, 1.30.0) */
export interface HolidaySettings {
  /** off = never; auto = during the theme's dates every year; on = always */
  mode: 'off' | 'auto' | 'on'
  /** Scene brightness, 30–100 % */
  scene: number
  snow: 'off' | 'light' | 'normal' | 'heavy'
  lights: 'few' | 'normal' | 'lots' | 'max'
  /** Light brightness, 25–100 % */
  glow: number
}

/**
 * One row in the Connections menu's "More connections" (1.34.0): a Home Assistant
 * integration that has no card, or one of Panel's own feeds (The Brief, Twilight, NOAA).
 */
export interface Connection {
  /** ha:<integration> or feed:<name> */
  id: string
  name: string
  /** Short status, e.g. Live · On · Off · Offline · No key */
  status: string
  /** ok = green · idle = grey · warn = amber */
  tone: 'ok' | 'idle' | 'warn'
  /** Dot color */
  color: string
  /** A TV or speaker: the quick buttons act on this media player */
  player?: string
  /** Whether that player is muted (the Mute button shows Unmute) */
  muted?: boolean
  /** Panel's other apps: opens in the pop-up */
  app?: { kind: 'brief' | 'twilight'; url: string }
  /** Opens one of Panel's own pop-ups instead of expanding (1.35.0; range 1.36.0) */
  opens?: 'tvs' | 'fan' | 'range'
}

/** One TV in the TVs pop-up (1.35.0) */
export interface TvState {
  id: string
  room: string
  name: string
  image: string
  /** Image aspect ratio, e.g. "449 / 255" */
  ratio: string
  /** offline = Home Assistant can't reach it (never just because it's off) */
  state: 'on' | 'off' | 'offline'
  /** What's on, e.g. Netflix (only while on, when the TV reports it) */
  app?: string | null
  muted?: boolean
  /** Why it's offline (setup problem), for the console / setup check */
  reason?: string
}

/** The master bedroom ceiling fan + light (HubSpace, 1.35.0) */
export interface BedroomFan {
  name: string
  room: string
  light: { on: boolean; available: boolean; brightness: number; kelvin: number | null; minK: number | null; maxK: number | null } | null
  fan: { on: boolean; available: boolean; percentage: number; speeds: number; breeze: string | null; preset: string | null } | null
}

/** The oven mode buttons in the Range window (1.36.0) */
export type RangeModeId = 'warm' | 'bake' | 'conv' | 'airfry' | 'broil'

/**
 * The GE Profile range (gas, single oven), through the GE Home (SmartHQ) integration (1.36.0).
 * The cooktop only reports on or off (no burners).
 */
export interface RangeState {
  name: string
  room: string
  /** Home Assistant can reach the range */
  available: boolean
  oven: {
    on: boolean
    preheating: boolean
    /** What to call it: "Bake", "Conv Bake", "Warm", "Broil", "Air Fry", or the range's own name for other modes */
    label: string
    /** Which button that is (null = a mode started at the range that isn't one of the five) */
    mode: RangeModeId | null
    /** Set temperature (°F); null for Warm / Broil or while off */
    setTemp: number | null
    /** The big number (°F): what the range's display shows while it's on, else the oven's real temperature */
    temp: number | null
    /** When it turned on (ISO) */
    since: string | null
    /** Cook timer / kitchen timer left, in seconds (null = not set) */
    cookTimer: number | null
    kitchenTimer: number | null
    /** Start needs Remote Enable pressed on the range */
    remoteEnabled: boolean
    minTemp: number
    maxTemp: number
    /** The five mode buttons; available = this oven offers it in Home Assistant */
    modes: { id: RangeModeId; label: string; available: boolean; fixed: boolean }[]
  }
  /** The oven light (null = no light control) */
  light: { on: boolean } | null
  cooktop: { on: boolean; since: string | null } | null
  /** Home Assistant lost the range while something was on: shown until it reports again (or 3 h oven / 1 h cooktop) */
  lost: { since: string; oven: boolean; cooktop: boolean } | null
}
