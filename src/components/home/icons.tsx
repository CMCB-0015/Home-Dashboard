// The two icons lucide doesn't have, drawn to match it (24 × 24, round strokes)

const svg = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const

/** The Roborock, from above */
export function VacIcon({ size = 24, strokeWidth = 2 }: { size?: number; strokeWidth?: number }) {
  return <svg {...svg} width={size} height={size} strokeWidth={strokeWidth}><circle cx="12" cy="12" r="9.2" /><circle cx="12" cy="14" r="2.6" /><path d="M4.3 8.9c4.5-1.9 10.9-1.9 15.4 0" /></svg>
}

/** The car's side windows */
export function CarWindowIcon({ size = 24, strokeWidth = 2 }: { size?: number; strokeWidth?: number }) {
  return <svg {...svg} width={size} height={size} strokeWidth={strokeWidth}><path d="M4 18V9.5C4 6.5 6.5 5 9.5 5H20v13ZM4 13h16M9 9.5v-2M13 9.5v-2M17 9.5v-2" /></svg>
}
