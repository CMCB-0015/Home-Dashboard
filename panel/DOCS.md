# Panel

Connor's home dashboard. Open it at **http://192.168.86.207:8099** on the tablet,
phones or computer (home Wi-Fi only) and bookmark it.

## Settings (Configuration tab)

- **passcode** — each device enters this once. Changing it signs every device out.
- **rachio_api_key** — Rachio app → Account → API Access.
- **weather_lat / weather_lon / weather_location_name** — forecast location.
- **tide_station** — the NOAA tide station for the weather window's Tides tab. Leave empty for San Clemente (NOAA's `TWC0419`; if that sends nothing, `9410580`). To use another, find it on tidesandcurrents.noaa.gov → Tide Predictions and copy its station ID. `/api/setup-check` → `tides` shows the station in use and the next tide.
- **eufy_bridge_url** — the eufy-sdk bridge app's page in Home Assistant, where Restart is. Used by the Cameras page's "Restart the Eufy bridge" button and the "eufy bridge not answering" chip (both open it in a new tab). Leave empty for `/config/app/b0e7d1ed_eufy_sdk_bridge/info` on the address Panel is opened from (no port). If that doesn't open the page, go to Settings → Apps → eufy-sdk bridge in Home Assistant, copy the address from the browser, and paste it here.
- **brief_feed_key** — the same value as `PANEL_FEED_KEY` in The Brief's Netlify settings. Turns on sports chips in the status bar.
- **twilight_feed_key** — the same value as `PANEL_FEED_KEY` in Twilight's Netlify settings. Turns on Vandenberg launch chips in the status bar.
- **google_client_id / google_client_secret** — Panel's own Google sign-in key, for adding, editing and deleting calendar events (see Calendar below).
- **google_maps_key** — a Google Maps key for the weather radar and the Tesla map (see Weather and Tesla map below).
- **idle_dim** — master off switch for the screensaver. Off = Panel never dims, whatever the Settings menu says. **idle_minutes / idle_brightness** are only the starting values; change them in Panel's Settings menu (the menu button at the top left → Settings, at the bottom of the list).

Click **Save**, then **Restart** the app after changing settings.

## The look (2.0.0)

Two pages, **Home** and **Calendar**: tap the tabs at the top, swipe, or use the arrow keys. Every tile is a
picture of what it's doing: the car with its cable, the lamps in their own colors, the lawn, the sky.
Tap a tile's name for its page.

- **Light, dark or auto:** the sun or moon button beside the clock. Auto is light from sunrise to sunset
  (today's times from the weather) and fades over by itself. Each screen keeps its own choice.
- **Any wide screen** gets the Slate's 1500 × 1000 layout, scaled to fit with no scrolling. Phones and small
  windows get one scrolling column per page.
- If one tile ever breaks, only that tile goes quiet ("This tile stopped"); it tries again by itself or when tapped.
- **To go back:** the last version before the new look is **1.38.0, commit b4deaf8**. Restore its code under a
  *higher* version number (Home Assistant only offers higher versions).

## Hiding a status chip (1.37.0)

Swipe a chip in the status bar **up** to hide it; **Undo** shows for about 4 seconds. Hidden chips stay hidden everywhere (the screensaver too) until the item changes (new time, a launch slip, an alert that fires again), then they come back. The range chip can't be hidden. The list is kept on the Lenovo (`/data`, key `status-dismissed`) and forgets entries after 3 weeks.

## Connections menu (1.34.0)

The menu button at the top left opens a menu from the left listing every connection: **On the dashboard** (each tile, with a › to its page; Weather and Sonos open their windows, Calendar and Shopping list go to the Calendar page) and **More connections** (every Home Assistant integration that has devices but no card, found automatically, plus The Brief and Twilight, each showing the next game or launch under its name, and NOAA tides). A TV row expands to Turn off / Volume / Mute; The Brief and Twilight open in the pop-up. Names come from Home Assistant; friendlier ones, and integrations to leave out, are set in `src/config/home.ts` (`HOME.connections`). **Add a connection in Home Assistant** opens Home Assistant's integrations page. **Settings** is the last row.

**TVs** (1.35.0) opens a window with both TVs side by side (LG C5, living room; Samsung The Frame, bedroom): picture, status (On | app, TV Off, Not connected) and Power (turns off; off only), Vol −, Vol +, Mute. The Frame is in Home Assistant through Google Cast only, which says Unavailable when it's off, so Panel shows that as TV Off. Which TV is which is set in `HOME.tvs` in `src/config/home.ts`.

**Bedroom fan** (1.35.0, HubSpace: `fan.bedroom_ceiling_fan` + `light.bedroom_ceiling_fan`, set in `HOME.bedroomFan`) opens a window like the HubSpace app: one switch for fan and light, brightness, white-temperature dots, fan speed, Comfort Breeze. Its light stays out of the Lights card and page and out of All off / All indoor off.

## Settings menu (1.27.0)

Settings is the last row of the **Connections menu** (1.34.0): the menu button at the top left of either page. Changes save on the Lenovo straight away (no Save / Restart). **Screensaver**: on/off, dim after 1–15 min, clock & text brightness, notification chip brightness (default 40%, 0% hides chips) and Preview now. **Holiday themes** (1.30.0): seasonal screensaver scenes, each Off / Auto (its dates, every year) / On, with scene brightness, snow, light amount and light brightness, plus Preview. Christmas runs Dec 1 – Jan 6. Every section starts collapsed. **Roborock** (1.28.0): auto-empty dust bin on/off (shows what Panel last set — the robot can't report it), Empty mode, Empty now, run-time averages, and a Run times pop-up to see each run's time and date and remove anomalies (with Undo). The version at the bottom opens **System info** (architecture, the Lenovo's hardware with live memory / storage / load, Home Assistant versions, network, update and safety-net reference).

## Idle screensaver (experimental, 1.18.0)

After **idle_minutes** (default 2) with no touch, Panel fades to a near-black screen with a faint clock, the date, the current weather and any alert, camera or launch chips. **The first tap only wakes Panel** — it never presses the button underneath. Any key wakes it on the Chromebook. An open camera live view closes when it dims (battery cameras).

- Wait, clock & text brightness and chip brightness are set in the **Settings menu** (1.27.0). The background stays near-black.
- The tablet's backlight stays on; a web page can't turn it down. ChromeOS: Settings → Power → When idle → Keep display on.
- **To turn it off:** set **idle_dim** off, Save, Restart Panel. Panel then works exactly as 1.17.0 did.
- **To remove it for good:** the baseline is **1.17.0, commit f7d09da** (GitHub branch `baseline-pre-idle-dim`). Revert the 1.18.0 idle commit, or restore f7d09da's code under a *higher* version number (Home Assistant only offers higher versions).

## If something looks wrong

- **Log tab**: shows what the dashboard is doing and any errors.
- **http://192.168.86.207:8099/api/setup-check** (after unlocking the dashboard):
  every light, speaker, thermostat and calendar name the dashboard found. Use it to
  fix names in `src/config/home.ts`.

## Quick-play buttons saved from the dashboard

Buttons saved with **Save as Quick play** in the music window are kept in the
app's own storage, so they survive restarts and updates. **Edit** beside Quick play renames or
deletes them. The buttons in `src/config/home.ts` can only be changed in code.

## Launches in the status bar

Vandenberg launches come from Twilight's feed (`statusBar.launchFeedUrl` in
`src/config/home.ts`: https://rocket-view-tracker.netlify.app/api/panel). Put the key in
**twilight_feed_key** on the Configuration tab — never in the code. A launch shows from
3 days out ("Falcon 9, Starlink, Thu 6:42 PM", or "Falcon 9, Fri, time TBD" when only
the day is set) and drops off an hour after liftoff; Twilight leaves out launched and
scrubbed ones. Panel checks every 15 minutes, every 5 within 6 hours of a set launch
time, every minute in the last hour. If chips don't appear, `/api/setup-check` →
`launches.notes` says why.

## Twilight and The Brief open in a pop-up

Tapping a launch chip opens Twilight over the dashboard, on that launch; tapping a
sports chip opens The Brief the same way. Close with the X, by swiping the top bar
down, or by tapping the dimmed edge; the dashboard stays full screen. Both apps allow
being shown inside Panel only at http://192.168.86.207:8099 (their
`frame-ancestors` setting). If one comes up blank, open Panel at that address, or add
the other address to that app's `netlify.toml`. The small arrow button next to the X
opens the app in the browser instead.

## Sports in the status bar

Games and races come from The Brief's schedule feed (`statusBar.sportsFeedUrl` in
`src/config/home.ts`; chips open `briefUrl`). The feed is protected by a shared key:
put it in **brief_feed_key** on the Configuration tab — never in the code, the repo is
public. If chips don't appear, `/api/setup-check` → `sports.notes` says why. The feed is JSON:

```json
{ "events": [
  { "id": "suns-1024", "kind": "suns", "title": "Suns vs. Portland",
    "start": "2026-10-24T19:00:00-07:00", "end": null, "channel": "ESPN", "big": false }
] }
```

`kind` is suns, dbacks, f1, golf or major. `big: true` (F1 races, golf majors) shows the
event up to 3 days ahead; everything else shows today and tomorrow. F1 chips don't
show a channel.

## Tesla

Comes from the Teslemetry integration in Home Assistant; entities are found on their
own. `/api/setup-check` → `tesla` lists what was found and what's missing (a missing
control shows dimmed on the Climate panel). "On the way home" needs the
Teslemetry **Route** or **Destination** entity enabled (Settings → Devices →
WillaWilla → entities). The dashboard never wakes the car just to refresh; the first
button press wakes it (10–30 seconds).

Frunk and trunk: tap the ring dot on the car picture to open; it turns into an amber
"Trunk open" / "Frunk open" pill once the car reports it. Tap "Trunk open" to close
the power trunk. The frunk can only be closed by hand (Tesla doesn't allow closing it
remotely). The 4th button vents the windows (blue while vented); tap again to close
them. Uses Teslemetry's **Trunk**, **Frunk** and **Windows** cover entities.

Driving: the tile shows the car on a moving road with its speed and the road it's on, plus this
drive's time and miles so far. Driving home, the live map fills the tile: minutes left, "Home at
5:42 PM", "Connor is on the way home" and the miles to go. Turn on Teslemetry's **Shift state** and **Speed**
entities (Home Assistant → Settings → Devices → WillaWilla; both are off by default):
without them Panel can only tell the car is driving from its GPS position moving.

Zones: parked in a Home Assistant zone other than home, the tile says so — a zone
named **Work** shows "At Work". Make the zone in
Home Assistant → Settings → Areas, labels & zones → Zones. Addresses stay in Home
Assistant, not in Panel.

Tire pressure: the Tesla page has the car from above with each tire's pressure and when it last
reported (tires only report while the car is awake). A tire 5 psi or more under the recommended 42 psi
turns amber, and the Home tile says which one. Needs Teslemetry's four **Tire pressure**
entities turned on. The 42 and the 5 are `tirePsi` and `tireLowBy` in
`src/config/home.ts`.

### Tesla map

With **google_maps_key** set, the Home tile shows a live map while the car is driving home
(the car, home and the way home, with the minutes left — "Arriving" at the end), and the Tesla page gets a
big map: the car's own picture turned the way it's heading, home, a dotted trail of
this drive, and — while navigating home — Google's route home in blue, with the arrival time
and any traffic delay. Drag or zoom to look around; the arrow button follows the car again.
The Home tile only shows a map while the car is navigating home; the Tesla page always shows
where the car is.

One-time setup (same Google Cloud project and key as the radar):
1. Cloud Console → APIs & Services → Library → **Routes API** → **Enable**.
2. Credentials → the Maps key → **API restrictions**: add **Routes API** next to Maps JavaScript
   API → Save. Keep the website restriction (`http://192.168.86.207:8099/*`): Panel sends that
   address with its route requests.
3. For the road name while driving ("I-5 S, San Juan Capistrano"): Library → **Geocoding
   API** → **Enable**, and add **Geocoding API** to the key's API restrictions. The browser
   asks Google at most once a minute while the car drives (never while parked). Without it the
   road name is simply left out.
4. Home Assistant → Settings → Devices → WillaWilla → enable the **GPS heading** and
   **Traffic delay** entities (both are off by default). Without them the car's picture follows the
   drive and the traffic line is hidden.

Panel asks Google for the route at most once a minute, and only while the car is navigating
home (the free monthly allowance covers this many times over). `/api/setup-check` →
`tesla.map` says whether the route requests work, and why not if Google refuses. If Panel is
opened at a different address, set `PANEL_URL` to it.

## Vacuum

Comes from the Roborock integration. Home Assistant only offers the Roborock map as a
picture, so the dashboard draws its own floor plan from `vacuum.rooms` in
`src/config/home.ts` and matches each room by name to the rooms in the Roborock app
(`match` lists the names to try). `/api/setup-check` → `vacuum` shows the Roborock room
names and which ones matched — if a preset or room is greyed out, fix the name there or
in `match`.

The map is Connor's Roborock map, cleaned up (`public/images/vacuum-map/`, one picture per
room). To re-do it after the robot remaps the house: take a new Edit Room screenshot and
have Claude clean it up again and re-measure the room tap areas (`vacuum.rooms[].rects`).

**Scheduled cleans:** the clock beside Start on the Vacuum page (or hold a preset) → Later.
Kept by Panel on the Lenovo, one time only. At the time it's skipped if the robot is already
cleaning, cleaned the same rooms in the last 2 hours, the dock can't mop (for mopping runs) or
the battery is under 20% — a chip says why, with Run now.

**Drawn areas** need the map lined up with the robot's own map, once: Vacuum page → Areas →
1 · robot on the dock → Read position; 2 · start a clean, pause it far from the dock (the far
side of the Master bedroom), tap that spot. Saved on the Lenovo. Rooms work without it.

**Finish time:** "Done ~time" is the **average of the last 5 runs** of the same kind
(same rooms and passes; vacuum + mop, vacuum only and mop only kept separately), not
counting pauses. One run is enough for a first estimate; it gets better as runs 2–5 come in.
The time is set at the start and only moves while paused. For a set of rooms that hasn't
been run before, it adds up each room's 5-run average instead (a room is timed until the
robot reaches the next room of the run, so detours stay with the room it's working on).
No time if there's nothing to go on yet; past the usual time it says "Finishing up".
Runs sent to the dock early aren't learned. Kitchen starts from one 24-minute run.
`/api/setup-check` → `vacuum.roomTimes` lists each average and the runs behind it.
The same averages give an **estimate before you start**: the Vacuum page shows it at the top
as you pick rooms (and on the map and Start button), and every preset shows its time. While it cleans,
the Home tile's percent is the time cleaned so far out of the time the whole run should take. Mopping uses Medium
water unless another level is picked on the Vacuum page (`vacuum.waterDefault` in
`src/config/home.ts`).

## Calendar

The Calendar page shows every Google calendar Home Assistant has (`calendars: ['*']` in
`src/config/home.ts`; list names instead to pick, or add names to `hiddenCalendars`).
Each calendar gets its own color; pin one in `calendarColors`. **Week** is seven columns, today first and
wider, each with its weather; **Month** is the whole month. The chips above the
calendar hide or show a calendar on that screen only. The status bar shows events from
the calendars switched on in **Settings → Calendar → Available calendars** (saved on the
Lenovo, every screen follows). The first time, only `statusBar.calendars` (Family) is on;
after that, a calendar Panel hasn't seen before starts **on** (it shows up within 5 minutes),
so turn it off there if you don't want its chips. Tapping an event shows its details and a Google map of
its location; maps always open in Google Maps. Tapping a date in Week opens that day's weather; in Month it
opens the day.

**Times (1.7.0):** type into the start or end box ("1030a", "2:15 pm", "14:00") or tap the hour,
minute and AM / PM in the picker under it. On the tablet the first tap opens the picker without the
keyboard; tap the box again to type.

**Adding, editing and deleting (1.6.0).** The **+** adds an event today;
**press and hold any day** (week or month) to add one on that
day. Family is picked by default. Event details have **Edit · Delete**. A repeating event
asks "This event / This and following" (delete) or "This event / All events" (save).
Delete is one tap with a 5-second **Undo**; it goes to Google when the bar runs out.

Reading still comes from Home Assistant. Changes go straight to Google through Panel's
own link (Home Assistant's Google connection can't edit an event), then Panel asks Home
Assistant to sync, so a change shows at once ("Saving" until Google confirms).

One-time setup:
1. Google Cloud Console → the **Home Assistant Dashboard** project → APIs & Services →
   Credentials → Create credentials → OAuth client ID → **Desktop app**, named "Panel".
2. Paste the Client ID and Client secret into **google_client_id** and
   **google_client_secret**, Save, Restart Panel.
3. On the dashboard tap **+** → **Open Google sign-in** → pick the account → Allow.
   Google ends on a page that won't load (`http://127.0.0.1:8099/google-linked?…`);
   copy that whole address and paste it into Panel → **Link**.

The OAuth consent screen of the project must be **In production** (not Testing), or Google
ends the sign-in after 7 days. The lasting sign-in is saved in Panel's `/data` folder
(`google-calendar.json`); `/api/setup-check` → `googleCalendarLink` shows its state and the
calendars Google reports. To undo: Google Account → Security → Third-party access → remove it.

## Weather

The tile shows the sky as it is: the sun rides an arc from sunrise to sunset (the moon rides it at night), with
clouds, rain, fog or stars, and the next six days underneath. **Tap it anywhere for the weather window**, or tap
a day to open it on that day: hour by hour, seven days as low-to-high bars, and humidity, dew point, air quality,
wind, gusts and UV (tap one to see it hour by hour), plus **Radar**, **Rain** or **Tides** (Radar is always the one that opens).
Each hour with .01 in or more of rain shows the amount with a small blue bar that grows with it (full height at .30 in).
**Rain** shows the last 24 hours, a Now line and the next 24, with both totals; press and hold anywhere on it to read an
hour (its time, amount and chance), slide to read others, and let go to hide it. The last 24 hours are Open-Meteo's own
estimate for the house (one small extra request, `past_hours=24`), not a rain gauge; while the backup is in use they show —. On Tides the week turns into the next seven days of tides
(highest high and lowest low, with their times; orange is below 0 ft); tap a day for all of its highs and lows.

Data: Open-Meteo, every 10 minutes; if Open-Meteo doesn't answer, the National Weather Service
(api.weather.gov) takes over automatically and Open-Meteo is tried again at every refresh. Settings → Weather
shows which source is in use, and `/api/setup-check` → `weather` shows each source's last result. The backup has
no UV index, air quality or past rain, so those are blank while it's in use.

**Radar** (its button on the tile, or in the window) loops the last hour of National Weather Service radar in 5-minute
frames (Iowa State University's free tile service, `nexrad-n0q`), on a Google map
centered on the house, blending each frame into the next (it waits until all 12 frames
have loaded before playing). Tap the map in the window for the full screen: there, tap the timeline to
stop on a frame, and pinch or +/− to zoom. It needs **google_maps_key**: in the same Google Cloud
project turn on **Maps JavaScript API** (Google wants a billing account on the project; the
free monthly allowance covers a home dashboard), create an **API key**, restrict it to that
API and to `http://192.168.86.207:8099/*`, paste it in, Save, Restart.

## Cameras (Eufy)

**One-time setup (done Nov 8, 2026):** the **eufy-sdk bridge** app (repository
`https://github.com/mega-yfue/ha-eufy-sdk-addon`, signed in with the secondary Eufy account, country `US`)
and the **eufy-sdk** integration (Marketplace → custom repository `https://github.com/mega-yfue/ha-eufy-sdk`,
host = the Lenovo's address, port 3000). Panel finds the cameras on its own, by device; renaming a camera
in the Eufy app needs no change here.

- **Home page:** the latest motion pictures ("Last event") with nothing on them. A gold ring means someone is
  there now. Words show only when something is wrong: Off, Offline, battery 20% or less. Tap a camera for its
  camera window.
- **Camera window (2.2.0):** opens on the newest motion: the picture big, what it was (Person, Motion; Pet or
  Vehicle when an Away alert said so), when, and **Play clip**. On the right, every event of the last 14 days
  by day, All or People; Newer / Older step through them. **Live** wakes the camera, only when tapped.
  - **Pictures:** Panel saves each new "Last event" picture as it arrives (960 px and a small one), even with no
    screen open, for 14 days, in `/data/camera-events` on the Lenovo. Not saved: the first two minutes after
    Home Assistant reconnects and the minutes after a Home/Away change (re-stamped old pictures).
  - **Clips** need the eufy-sdk integration **0.9.0 or newer** (with the bridge app 0.10.0): it lists each
    HomeBase 3 camera's recordings in Home Assistant's media browser. The HomeBase lists only today, so Panel
    reads the lists every 4 minutes (sooner after motion, every minute just before midnight) and remembers them;
    a remembered clip stays playable about two weeks. Playing one takes a few seconds: Home Assistant fetches it
    from the HomeBase over the home network, without waking the camera. Played clips are kept (400 MB at most).
  - **H.265:** the S3 Pro records H.265, which some screens can't play. Such a screen asks for an H.264 copy,
    which Panel makes with ffmpeg (in the app since 2.2.0) and keeps. Screens that can play H.265 get the
    original.
  - A picture goes with the recording that started up to 6 minutes before it; a picture with no recording shows
    as "Picture only", and a recording with no picture gets one from its clip once it's played.
  - `/api/setup-check` → `cameras` → `events`: whether the lists load, how many recordings and pictures are kept,
    and whether the video converter is there.
- **Cameras page** (the Cameras title on the Home page): each camera's picture and live view, what each camera
  saw ("Detection"), Battery and Solar Intensity, and the bridge's Restart link.
- **Live view** uses Home Assistant's own WebRTC (no extra setting). It ends when the window closes, when the
  screen stops checking in for 30 seconds, and after 10 minutes, so a battery camera is never left streaming.
- **Stargazing** turns the **Front Yard camera off** for an hour (its "Enabled" switch; Garage stays on; Panel
  never touches "Spotlight Enabled"). Since 1.29.0 it also turns **Front Door** off, dims **Garage** to 60%
  and turns the **Front Yard Landscape** outlet off — only the ones that are on, and Garage only if it's
  brighter than 60%. Tap again to restart the hour, × to end. At the end each one goes back the way it was,
  unless something else changed it during the hour (a Hue timer, a scene, a VeSync schedule): then that
  change wins. Survives an app restart. Which lights: `stargazing` in `src/config/home.ts`.
- **Motion chips:** 3 minutes for motion now; motion between 10 PM and 6 AM stays until 9 AM.
- **Nothing showing?** Open `/api/setup-check` → `cameras`: each camera lists the entities it found. A
  `null` means that entity is missing or disabled in Home Assistant (Settings → Devices & services → eufy-sdk →
  the camera → entities).
- **Bridge log noise:** `get_devs_list failed (10003)` repeats with a shared (secondary) account; harmless.
- The secondary Eufy account must stay **signed out of the Eufy app** on phones (Eufy allows one session).

## Landscape lights (VeSync outlets, 1.29.0)

The two VeSync smart outlets show on the **Lights** page with the Hue lights, in their Home Assistant area:
**Front Yard Landscape** (`switch.front_yard`) and **Backyard Landscape** (`switch.backyard_landscape_lights`).
Each row has an on/off switch, a plug picture and the power it's drawing ("24 W"; 0 W while on can mean
a bulb or wire problem).

- **Indoor** and **All** (the off buttons) never touch them: they're meant to stay on and run on the VeSync app's own
  schedules. Only their own switch and Stargazing change them.
- Panel finds them by their exact ids in `src/config/home.ts` (`lights.outlets`), not by name, so the Front
  Yard camera can never be mixed up with them. If one is missing, the Lights page Setup check says so.

## Shopping list (Bring!)

**One-time setup:** in Home Assistant, Settings → Devices & services → Add integration → **Bring!**, and sign
in with your Bring! email and password (if you signed up with Google or Apple, set a password in the Bring! app
first). Each Bring! list then shows under **To-do lists** in Home Assistant's sidebar, and Panel finds them on
its own — no names to set in Panel. Optional: use a second Bring! account invited to your lists, so Panel never
uses your main login.

- **Tap** an item = checked off (it fades out; tap again while it fades to undo). **Tap a pale + item** at the end = back on
  the list. **Press and hold** an item = details ("2 lbs") and Remove.
- **Lists** shows every Bring! list side by side with what's on it; tap one to switch the strip to it.
  Remembered per screen.
- Changes from the dashboard reach Bring! at once; changes in the Bring! app show here within about 90 seconds.
- `/api/setup-check` → `shopping` lists the Bring! lists Panel found. If a renamed list keeps its old name,
  reload the Bring! integration in Home Assistant (Settings → Devices & services → Bring! → ⋮ → Reload).

## Irrigation

Quick runs come from `src/config/irrigation.ts`: tap to start, hold to choose the time, add zones or start
later. Tap a day in the 7-day row for its runs, each with Skip. Rachio's API can only skip a schedule's **next**
run and has no "unskip", so later runs say so and an undo has to be done in the Rachio app. The sprinkler on the
lawn sprays while a zone waters and stops when it's paused.

## Sonos (2.0.0)

- **Volume:** minus and plus move exactly one; hold to repeat; slide on the number to go further (it shows large
  while you slide). For a group, every speaker moves by the same amount, so their balance stays.
- **Speakers and music window:** tap the album picture, the song or the volume number. Tap a speaker to add it or
  drop it while the music plays; **Patio**, **Garage** and **Everywhere** regroup in one tap (set in
  `HOME.sonos.groupChips`). Dropping the last speaker pauses the music.
- To start different music on another speaker, use a Quick play button; each has its own speakers and volume.
