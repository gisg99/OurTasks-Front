import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { CalendarDays, ChevronLeft, ChevronRight, Clock, Plus } from 'lucide-react'
import { addDays, addMonths, capitalize, dateOf, isIsoDate, meetingsOfDay, monthGrid, useMeetings } from '../../lib/agenda'
import { localToday } from '../../lib/tasks'
import { ErrorState, Skeleton } from '../../components/States'
import { t } from '../../i18n/es'
import { DayView } from './DayView'
import { MeetingDrawer } from './MeetingDrawer'
import { MonthView } from './MonthView'
import { NewMeetingModal } from './NewMeetingModal'

const MONTH_TITLE = new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric' })
const DAY_TITLE = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })

/** Hora propuesta con el botón "Nueva reunión": la siguiente en punto si es hoy, si no las 9. */
function suggestedStart(date) {
  return date === localToday() ? (new Date().getHours() + 1) * 60 : 9 * 60
}

/**
 * /agenda — calendario del mes y mapa de horas por día. El estado vive en la
 * URL (?date=&view=day&meeting=) para que "atrás" y los links funcionen.
 */
export function AgendaPage() {
  const [params, setParams] = useSearchParams()
  const today = localToday()
  const date = isIsoDate(params.get('date')) ? params.get('date') : today
  const isDay = params.get('view') === 'day'
  const openId = params.get('meeting')
  // Hueco donde se está creando una reunión: { date, start } o null.
  const [slot, setSlot] = useState(null)

  // Ambas vistas piden el mes completo: pasar de un día a otro sale del caché.
  const month = date.slice(0, 7)
  const days = useMemo(() => monthGrid(`${month}-01`), [month])
  const meetings = useMeetings(days[0], days[days.length - 1])

  const go = (changes) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      for (const [k, v] of Object.entries(changes)) {
        if (v) next.set(k, v)
        else next.delete(k)
      }
      return next
    })

  const move = (n) => go({ date: isDay ? addDays(date, n) : addMonths(date, n) })
  const openMeeting = (id) => go({ meeting: id })

  let content
  // Con datos de otro mes (placeholder) el calendario se vería vacío.
  if (meetings.isPending || meetings.isPlaceholderData) {
    content = (
      <div role="status" aria-label={t.common.loading}>
        <Skeleton height={560} radius={24} />
      </div>
    )
  } else if (meetings.isError) {
    content = <ErrorState error={meetings.error} onRetry={() => meetings.refetch()} />
  } else if (isDay) {
    content = (
      <DayView
        key={date}
        date={date}
        today={today}
        meetings={meetings.data}
        onSlot={(start) => setSlot({ date, start })}
        onMeeting={openMeeting}
      />
    )
  } else {
    content = (
      <MonthView
        days={days}
        month={month}
        today={today}
        meetings={meetings.data}
        onDay={(iso) => go({ date: iso, view: 'day' })}
        onMeeting={openMeeting}
      />
    )
  }

  const title = capitalize(isDay ? DAY_TITLE.format(dateOf(date)) : MONTH_TITLE.format(dateOf(date)))
  const dayCount = isDay && meetings.data ? meetingsOfDay(meetings.data, date).length : null

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{t.agenda.title}</h1>
          <p className="muted">{t.agenda.subtitle}</p>
        </div>
        <button type="button" className="btn btn-dark" onClick={() => setSlot({ date, start: suggestedStart(date) })}>
          <Plus size={18} /> {t.agenda.new}
        </button>
      </div>

      <div className="agenda-bar">
        <div className="agenda-nav">
          <button
            type="button"
            className="icon-btn light"
            aria-label={isDay ? t.agenda.prevDay : t.agenda.prevMonth}
            onClick={() => move(-1)}
          >
            <ChevronLeft size={20} />
          </button>
          <button
            type="button"
            className="icon-btn light"
            aria-label={isDay ? t.agenda.nextDay : t.agenda.nextMonth}
            onClick={() => move(1)}
          >
            <ChevronRight size={20} />
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => go({ date: '' })}>
            {t.agenda.today}
          </button>
        </div>
        <h2 aria-live="polite">
          {title} {dayCount !== null && <small className="muted">{t.agenda.count(dayCount)}</small>}
        </h2>
        <div className="segmented" role="group" aria-label={t.projects.viewLabel}>
          <button type="button" aria-pressed={!isDay} onClick={() => go({ view: '' })}>
            <CalendarDays size={14} /> {t.agenda.viewMonth}
          </button>
          <button type="button" aria-pressed={isDay} onClick={() => go({ view: 'day' })}>
            <Clock size={14} /> {t.agenda.viewDay}
          </button>
        </div>
      </div>

      {content}

      {slot && <NewMeetingModal date={slot.date} start={slot.start} onClose={() => setSlot(null)} />}
      {openId && <MeetingDrawer key={openId} id={openId} onClose={() => go({ meeting: '' })} />}
    </div>
  )
}
