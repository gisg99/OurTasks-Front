import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../../lib/api'
import { agendaKeys, draftBody, draftChanged, newDraft } from '../../lib/agenda'
import { useMe } from '../../lib/session'
import { FormError } from '../../components/Field'
import { Modal } from '../../components/Modal'
import { useToast } from '../../components/Toast'
import { t } from '../../i18n/es'
import { MeetingFields, checkDraft } from './MeetingFields'

/** Alta de una reunión; `date` y `start` (minutos) vienen del hueco elegido. */
export function NewMeetingModal({ date, start, onClose }) {
  const qc = useQueryClient()
  const toast = useToast()
  const { data: me } = useMe()
  const [initial] = useState(() => newDraft({ date, start, me }))
  const [draft, setDraft] = useState(initial)
  const [errors, setErrors] = useState({})

  const create = useMutation({
    mutationFn: () => api.post('/meetings', draftBody(draft)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: agendaKeys.all })
      toast.success(t.agenda.created)
      onClose()
    },
    onError: (err) => setErrors(err.fields || {}),
  })

  function change(next) {
    setDraft(next)
    setErrors({})
  }

  function submit(e) {
    e.preventDefault()
    const found = checkDraft(draft)
    setErrors(found)
    if (Object.keys(found).length === 0) create.mutate()
  }

  function requestClose() {
    if (create.isPending) return
    if (draftChanged(draft, initial) && !window.confirm(t.agenda.discard)) return
    onClose()
  }

  return (
    <Modal title={t.agenda.new} onClose={requestClose}>
      <form onSubmit={submit} noValidate>
        <MeetingFields draft={draft} onChange={change} errors={errors} />
        {create.isError && !create.error.fields && (
          <div style={{ marginTop: 16 }}>
            <FormError error={create.error} />
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={requestClose} disabled={create.isPending}>
            {t.common.cancel}
          </button>
          <button type="submit" className="btn btn-dark" disabled={create.isPending}>
            {create.isPending ? t.common.saving : t.agenda.create}
          </button>
        </div>
      </form>
    </Modal>
  )
}
