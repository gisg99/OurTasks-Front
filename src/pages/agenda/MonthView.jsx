import { dateOf, formatTime, formatTimeRange, meetingStyle, meetingsOfDay } from '../../lib/agenda'
import { t } from '../../i18n/es'

const MAX_VISIBLE = 3
const DAY_LABEL = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })

/** Calendario del mes. Picar un día abre su mapa de horas; picar una reunión, su panel. */
export function MonthView({ days, month, today, meetings, onDay, onMeeting }) {
  return (
    <div className="agenda-month">
      <div className="agenda-weekdays" aria-hidden="true">
        {t.agenda.weekdays.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="agenda-days">
        {days.map((iso) => {
          const list = meetingsOfDay(meetings, iso)
          // Si solo sobra una, se muestra en lugar de un "+1 más".
          const visible = list.length === MAX_VISIBLE + 1 ? list : list.slice(0, MAX_VISIBLE)
          const outside = iso.slice(0, 7) !== month
          return (
            <div key={iso} className={`agenda-day${outside ? ' outside' : ''}${iso === today ? ' today' : ''}`}>
              <button
                type="button"
                className="agenda-day-open"
                aria-label={`${DAY_LABEL.format(dateOf(iso))}: ${t.agenda.count(list.length)}`}
                aria-current={iso === today ? 'date' : undefined}
                onClick={() => onDay(iso)}
              >
                <span className="agenda-day-number">{Number(iso.slice(8))}</span>
              </button>
              {visible.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="agenda-chip"
                  style={meetingStyle(m)}
                  title={`${formatTimeRange(m)} · ${m.title}`}
                  onClick={() => onMeeting(m.id)}
                >
                  <span className="agenda-chip-time">{formatTime(m.startsAt)}</span> {m.title}
                </button>
              ))}
              {list.length > visible.length && (
                <span className="agenda-more">{t.agenda.more(list.length - visible.length)}</span>
              )}
              {list.length > 0 && (
                <span className="agenda-dots" aria-hidden="true">
                  {list.slice(0, 4).map((m) => (
                    <i key={m.id} style={{ background: meetingStyle(m).background }} />
                  ))}
                </span>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
