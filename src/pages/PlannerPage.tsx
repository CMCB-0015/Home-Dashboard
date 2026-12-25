import { CalendarBoard } from '../components/home/CalendarBoard'
import { ShoppingStrip } from '../components/home/ShoppingStrip'
import { Connected } from '../components/home/bits'

/** The second page: the calendar, with the shopping list along the bottom */
export function PlannerPage() {
  return (
    <div className="page cal">
      <Connected cat="calendar" tile="t-cal" title="Calendar"><CalendarBoard /></Connected>
      <Connected cat="list" tile="t-shop" title="Shopping list"><ShoppingStrip /></Connected>
    </div>
  )
}
