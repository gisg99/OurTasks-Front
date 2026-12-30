import { useEffect, useMemo, useRef, useState } from 'react'
import { DAY_MINUTES, dateOf, formatTime, formatTimeRange, layoutDay, meetingStyle } from '../../lib/agenda'
import { AssigneeStack } from '../../components/TaskCard'
import { t } from '../../i18n/es'

// Debe coincidir con --hour en agenda.css.
const HOUR_PX = 60
const HOURS = Array.from({ length: 24 }, (_, h) => h)
const px = (minutes) => (minutes / 60) * HOUR_PX

function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30 * 1000)
    return () => clearInterval(id)
  }, [])
  return now
}

/**
 * Mapa de horas de un día. Picar una hora libre crea una reunión ahí. Se monta
 * con key={date} para que cada día arranque en su primera reunión.
 */
export function DayView({ date, today, meetings, onSlot, onMeeting }) {
  const scrollRef = useRef(null)
  const now = useNow()
  const blocks = useMemo(() => layoutDay(meetings, date), [meetings, date])
  const nowMinutes = now.getHours() * 60 + now.getMinutes()

  // Posición inicial: la primera reunión del día o, sin reuniones, las 8 am.
  const [anchor] = useState(() => blocks[0]?.start ?? 8 * 60)
  useEffect(() => {
    scrollRef.current.scrollTop = Math.max(0, px(anchor) - HOUR_PX / 2)
  }, [anchor])

  return (
    <div className="agenda-timeline" ref={scrollRef}>
      <div className="agenda-hours" style={{ height: px(DAY_MINUTES) }}>
        {HOURS.map((h) => {
          const label = formatTime(dateOf(date, h * 60))
          return (
            <div key={h} className="agenda-hour">
              <span className="agenda-hour-label">{label}</span>
              <button
                type="button"
                className="agenda-slot"
                aria-label={t.agenda.newAt(label)}
                onClick={() => onSlot(h * 60)}
              />
            </div>
          )
        })}
        <div className="agenda-blocks">
          {blocks.map(({ meeting: m, start, end, column, columns }) => (
            <button
              key={m.id}
              type="button"
              className={`agenda-block${end - start < 50 ? ' short' : ''}`}
              style={{
                ...meetingStyle(m),
                top: px(start) + 1,
                height: px(end - start) - 3,
                left: `${(column / columns) * 100}%`,
                width: `calc(${100 / columns}% - 6px)`,
              }}
              title={`${formatTimeRange(m)} · ${m.title}`}
              onClick={() => onMeeting(m.id)}
            >
              <strong>{m.title}</strong>
              <span className="agenda-block-time">
                {formatTimeRange(m)}
                {m.project && ` · ${m.project.key}`}
              </span>
              {end - start >= 90 && columns < 4 && <AssigneeStack users={m.members} max={5} />}
            </button>
          ))}
          {date === today && <div className="agenda-now" style={{ top: px(nowMinutes) }} aria-hidden="true" />}
        </div>
      </div>
    </div>
  )
}
