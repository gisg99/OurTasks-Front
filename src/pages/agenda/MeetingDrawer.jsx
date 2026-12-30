import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, Clock, Pencil, Trash2, Video, X } from 'lucide-react'
import { api } from '../../lib/api'
import { agendaKeys, capitalize, draftBody, draftChanged, draftOf, formatTimeRange, useMeeting } from '../../lib/agenda'
import { Avatar } from '../../components/Avatar'
import { Comments } from '../../components/Comments'
import { ProjectKeyPill } from '../../components/ProjectKeyPill'
import { EmptyState, ErrorState, Skeleton } from '../../components/States'
import { useToast } from '../../components/Toast'
import { t } from '../../i18n/es'
import { MeetingFields, checkDraft } from './MeetingFields'

const LONG_DATE = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

function MeetingView({ meeting, onEdit, onDeleted }) {
  const qc = useQueryClient()
  const toast = useToast()
  const remove = useMutation({
    mutationFn: () => api.del(`/meetings/${meeting.id}`),
    onSuccess: () => {
      toast.success(t.agenda.deleted)
      onDeleted()
      qc.invalidateQueries({ queryKey: [...agendaKeys.all, 'range'] })
    },
    onError: (err) => toast.error(err.message),
  })

  return (
    <div className="drawer-content">
      <h2 className="meeting-title">{meeting.title}</h2>
      <div className="meeting-facts">
        <span>
          <CalendarDays size={17} aria-hidden="true" /> {capitalize(LONG_DATE.format(new Date(meeting.startsAt)))}
        </span>
        <span>
          <Clock size={17} aria-hidden="true" /> {formatTimeRange(meeting)}
        </span>
      </div>

      <div className="meeting-join">
        <a className="btn btn-dark" href={meeting.link} target="_blank" rel="noopener noreferrer">
          <Video size={17} aria-hidden="true" /> {t.agenda.join}
        </a>
        <span className="muted" title={meeting.link}>
          {meeting.link}
        </span>
      </div>

      {meeting.project && (
        <div className="drawer-section">
          <h3>{t.agenda.project}</h3>
          <Link className="meeting-project" to={`/projects/${meeting.project.key}`}>
            <ProjectKeyPill project={meeting.project} /> {meeting.project.name}
          </Link>
        </div>
      )}

      {meeting.reason && (
        <div className="drawer-section">
          <h3>{t.agenda.reason}</h3>
          <p className="meeting-reason">{meeting.reason}</p>
        </div>
      )}

      <div className="drawer-section">
        <h3>
          {t.agenda.members} <span className="muted">({meeting.members.length})</span>
        </h3>
        <div className="chips">
          {meeting.members.map((u) => (
            <span key={u.id} className="chip">
              <Avatar user={u} size={26} /> {u.name}
            </span>
          ))}
        </div>
        <div className="drawer-meta">
          <span>
            {t.agenda.createdBy} <strong>{meeting.createdBy.name}</strong>
          </span>
        </div>
      </div>

      {(meeting.permissions.canEdit || meeting.permissions.canDelete) && (
        <div className="head-actions">
          {meeting.permissions.canEdit && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={onEdit}>
              <Pencil size={15} /> {t.agenda.edit}
            </button>
          )}
          {meeting.permissions.canDelete && (
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={remove.isPending}
              onClick={() => window.confirm(t.agenda.confirmDelete(meeting.title)) && remove.mutate()}
            >
              <Trash2 size={15} /> {t.agenda.delete}
            </button>
          )}
        </div>
      )}

      <div className="drawer-section">
        <h3>{t.agenda.comments}</h3>
        <Comments scope="meetings" id={meeting.id} />
      </div>
    </div>
  )
}

/** Edición con borrador: nada se guarda hasta "Guardar cambios". */
function MeetingEdit({ meeting, onDone, dirtyRef }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [original] = useState(() => draftOf(meeting))
  const [draft, setDraft] = useState(original)
  const [errors, setErrors] = useState({})
  const dirty = draftChanged(draft, original)

  useEffect(() => {
    dirtyRef.current = dirty
    return () => {
      dirtyRef.current = false
    }
  }, [dirty, dirtyRef])

  const save = useMutation({
    mutationFn: () => api.patch(`/meetings/${meeting.id}`, draftBody(draft, original)),
    onSuccess: (data) => {
      qc.setQueryData(agendaKeys.detail(meeting.id), data.meeting)
      qc.invalidateQueries({ queryKey: [...agendaKeys.all, 'range'] })
      toast.success(t.common.saved)
      onDone()
    },
    onError: (err) => {
      setErrors(err.fields || {})
      toast.error(err.message)
    },
  })

  function change(next) {
    setDraft(next)
    setErrors({})
  }

  function submit(e) {
    e.preventDefault()
    const scheduleChanged = ['date', 'start', 'end'].some((k) => draft[k] !== original[k])
    const found = checkDraft(draft, { scheduleChanged })
    setErrors(found)
    if (Object.keys(found).length === 0) save.mutate()
  }

  return (
    <form className="meeting-edit" onSubmit={submit} noValidate>
      <div className="drawer-content">
        <MeetingFields draft={draft} onChange={change} errors={errors} currentProject={meeting.project} />
      </div>
      <footer className={`drawer-footer${dirty ? ' dirty' : ''}`}>
        <span className="drawer-footer-note" aria-live="polite">
          {dirty ? t.tasks.unsaved : t.tasks.noChanges}
        </span>
        <button type="button" className="btn btn-ghost" onClick={onDone} disabled={save.isPending}>
          {t.common.cancel}
        </button>
        <button type="submit" className="btn btn-dark" disabled={!dirty || save.isPending}>
          {save.isPending ? t.common.saving : t.tasks.saveChanges}
        </button>
      </footer>
    </form>
  )
}

/** Panel lateral de una reunión (/agenda?meeting=<id>): detalle, edición y comentarios. */
export function MeetingDrawer({ id, onClose }) {
  const meeting = useMeeting(id)
  const [editing, setEditing] = useState(false)
  const panelRef = useRef(null)
  const titleId = useId()
  const dirtyRef = useRef(false)

  const requestClose = useRef(() => {})
  useEffect(() => {
    requestClose.current = () => {
      if (dirtyRef.current && !window.confirm(t.agenda.discard)) return
      onClose()
    }
  })

  // Solo al montar, igual que TaskDrawer: no robar el foco al escribir.
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !e.defaultPrevented && requestClose.current()
    document.addEventListener('keydown', onKey)
    panelRef.current?.focus()
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  let body
  if (meeting.isPending) {
    body = (
      <div className="drawer-content">
        <Skeleton height={40} />
        <Skeleton height={120} radius={18} />
        <Skeleton height={200} radius={18} />
      </div>
    )
  } else if (meeting.isError) {
    body = (
      <div className="drawer-content">
        {meeting.error.status === 404 ? (
          <EmptyState title={t.common.notFoundTitle} body={t.agenda.notFound} />
        ) : (
          <ErrorState error={meeting.error} onRetry={() => meeting.refetch()} />
        )}
      </div>
    )
  } else if (editing) {
    body = <MeetingEdit meeting={meeting.data} onDone={() => setEditing(false)} dirtyRef={dirtyRef} />
  } else {
    body = <MeetingView meeting={meeting.data} onEdit={() => setEditing(true)} onDeleted={onClose} />
  }

  return createPortal(
    <div className="drawer-backdrop" onMouseDown={(e) => e.target === e.currentTarget && requestClose.current()}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={panelRef} tabIndex={-1}>
        <header className="drawer-head">
          <span id={titleId} className="pill dark">
            {editing ? t.agenda.editing : t.agenda.meeting}
          </span>
          <button
            type="button"
            className="icon-btn light"
            onClick={() => requestClose.current()}
            aria-label={t.tasks.closePanel}
            style={{ marginLeft: 'auto' }}
          >
            <X size={18} />
          </button>
        </header>
        {body}
      </aside>
    </div>,
    document.body,
  )
}
