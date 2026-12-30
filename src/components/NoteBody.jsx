import { Fragment, useEffect, useState } from 'react'
import { Check, Copy, Eye, EyeOff, ExternalLink } from 'lucide-react'
import { copyText, parseNoteBody, safeHref } from '../lib/noteTokens'
import { useToast } from './Toast'
import { t } from '../i18n/es'

function CopyButton({ value, label }) {
  const toast = useToast()
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return undefined
    const id = setTimeout(() => setDone(false), 1500)
    return () => clearTimeout(id)
  }, [done])
  return (
    <button
      type="button"
      className="note-token-btn"
      aria-label={done ? t.common.copied : label}
      title={done ? t.common.copied : label}
      onClick={async () => {
        try {
          await copyText(value)
          setDone(true)
        } catch {
          toast.error(t.notes.tokens.copyFailed)
        }
      }}
    >
      {done ? <Check size={13} /> : <Copy size={13} />}
    </button>
  )
}

function Secret({ value }) {
  const [shown, setShown] = useState(false)
  return (
    <span className="note-token note-token-secret">
      <span className="note-token-value">{shown ? value : '••••••••'}</span>
      <button
        type="button"
        className="note-token-btn"
        aria-label={shown ? t.notes.tokens.hide : t.notes.tokens.show}
        title={shown ? t.notes.tokens.hide : t.notes.tokens.show}
        aria-pressed={shown}
        onClick={() => setShown((s) => !s)}
      >
        {shown ? <EyeOff size={13} /> : <Eye size={13} />}
      </button>
      <CopyButton value={value} label={t.notes.tokens.copySecret} />
    </span>
  )
}

/** Cuerpo de la nota con sus textos especiales (enlace, clave, copiar) ya interactivos. */
export function NoteBody({ body }) {
  return parseNoteBody(body).map((p, i) => {
    if (p.type === 'text') return <Fragment key={i}>{p.value}</Fragment>
    if (p.type === 'clave') return <Secret key={i} value={p.value} />
    if (p.type === 'copiar')
      return (
        <span key={i} className="note-token">
          <span className="note-token-value">{p.value}</span>
          <CopyButton value={p.value} label={t.common.copy} />
        </span>
      )
    const href = safeHref(p.value)
    if (!href) return <Fragment key={i}>{p.value}</Fragment>
    return (
      <a key={i} className="note-token note-token-link" href={href} target="_blank" rel="noopener noreferrer" title={href}>
        <span className="note-token-value">{p.value}</span>
        <ExternalLink size={12} aria-hidden="true" />
      </a>
    )
  })
}
