import { useProjects } from '../../lib/projects'
import { DAY_MINUTES, endMinutes, toMinutes, toTime } from '../../lib/agenda'
import { Field } from '../../components/Field'
import { UserPicker } from '../../components/UserPicker'
import { t } from '../../i18n/es'

/** Campos de una reunión, compartidos por el alta (modal) y la edición (panel). */
export function MeetingFields({ draft, onChange, errors, currentProject }) {
  const projects = useProjects({ pageSize: 100 })
  const set = (k) => (e) => onChange({ ...draft, [k]: e.target.value })

  // El proyecto ya ligado puede no venir en el listado (p. ej. archivado).
  const options = projects.data?.items || []
  const missing = currentProject && !options.some((p) => p.id === currentProject.id)

  /** Al mover el inicio se conserva la duración. */
  function setStart(e) {
    const start = e.target.value
    const next = { ...draft, start }
    if (start && draft.start && draft.end) {
      const duration = endMinutes(draft.end) - toMinutes(draft.start)
      if (duration > 0) next.end = toTime(Math.min(toMinutes(start) + duration, DAY_MINUTES))
    }
    onChange(next)
  }

  return (
    <div className="form-grid">
      <Field label={t.agenda.name} value={draft.title} onChange={set('title')} maxLength={200} error={errors.title} />
      <div className="meeting-when">
        <Field label={t.agenda.date} type="date" value={draft.date} onChange={set('date')} error={errors.date} />
        <Field label={t.agenda.start} type="time" value={draft.start} onChange={setStart} error={errors.starts_at} />
        <Field label={t.agenda.end} type="time" value={draft.end} onChange={set('end')} error={errors.ends_at} />
      </div>
      <Field
        label={t.agenda.link}
        type="text"
        inputMode="url"
        placeholder={t.agenda.linkPlaceholder}
        value={draft.link}
        onChange={set('link')}
        maxLength={2000}
        error={errors.link}
      />
      <div>
        <UserPicker label={t.agenda.members} value={draft.members} onChange={(members) => onChange({ ...draft, members })} />
        {errors.member_ids && <span className="field-error">{errors.member_ids}</span>}
      </div>
      <Field
        label={t.agenda.project}
        optional
        as="select"
        value={draft.project_id}
        onChange={set('project_id')}
        error={errors.project_id}
      >
        <option value="">{t.agenda.noProject}</option>
        {missing && (
          <option value={currentProject.id}>
            {currentProject.key} · {currentProject.name}
          </option>
        )}
        {options.map((p) => (
          <option key={p.id} value={p.id}>
            {p.key} · {p.name}
          </option>
        ))}
      </Field>
      <Field
        label={t.agenda.reason}
        optional
        as="textarea"
        rows={3}
        maxLength={5000}
        style={{ padding: '12px 18px', resize: 'vertical' }}
        value={draft.reason}
        onChange={set('reason')}
        error={errors.reason}
      />
    </div>
  )
}

/** Errores que se detectan sin ir al servidor; objeto vacío si todo está bien. */
// eslint-disable-next-line react-refresh/only-export-components
export function checkDraft(draft, { scheduleChanged = true } = {}) {
  const errors = {}
  if (!draft.title.trim()) errors.title = t.agenda.required
  if (!draft.link.trim()) errors.link = t.agenda.required
  if (draft.members.length === 0) errors.member_ids = t.agenda.membersRequired
  if (!draft.date) errors.date = t.agenda.required
  if (!draft.start) errors.starts_at = t.agenda.required
  if (!draft.end) errors.ends_at = t.agenda.required
  else if (scheduleChanged && draft.start && endMinutes(draft.end) <= toMinutes(draft.start)) {
    errors.ends_at = t.agenda.endBeforeStart
  }
  return errors
}
