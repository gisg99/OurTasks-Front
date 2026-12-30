/**
 * Agenda: reuniones (/meetings en la API). El servidor guarda instantes; aquí
 * todo se muestra y se captura en la zona horaria del navegador. Los días se
 * manejan como 'YYYY-MM-DD' local.
 */

import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api, qs } from './api'
import { isDarkColor, projectColor } from './projectColor'

export const DAY_MINUTES = 24 * 60

export const agendaKeys = {
  all: ['agenda'],
  range: (from, to) => ['agenda', 'range', from, to],
  detail: (id) => ['agenda', 'detail', id],
}

// ── Días ─────────────────────────────────────────────────────────────

const pad = (n) => String(n).padStart(2, '0')

export function isoOf(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** 'YYYY-MM-DD' → Date a medianoche local (más `minutes`). */
export function dateOf(iso, minutes = 0) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d, 0, minutes)
}

export function isIsoDate(s) {
  return /^\d{4}-\d{2}-\d{2}$/.test(s || '') && isoOf(dateOf(s)) === s
}

export function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number)
  return isoOf(new Date(y, m - 1, d + n))
}

/** Mismo día de otro mes, recortado al último (31 ene → 28 feb). */
export function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number)
  const last = new Date(y, m + n, 0).getDate()
  return isoOf(new Date(y, m - 1 + n, Math.min(d, last)))
}

/** Semanas completas (domingo a sábado) que cubren el mes de `iso`. */
export function monthGrid(iso) {
  const [y, m] = iso.split('-').map(Number)
  const first = new Date(y, m - 1, 1)
  const days = Math.ceil((first.getDay() + new Date(y, m, 0).getDate()) / 7) * 7
  const start = addDays(isoOf(first), -first.getDay())
  return Array.from({ length: days }, (_, i) => addDays(start, i))
}

// ── Horas ────────────────────────────────────────────────────────────

/** 570 → "09:30"; el fin del día (1440) es "00:00". */
export function toTime(minutes) {
  const m = minutes % DAY_MINUTES
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`
}

export function toMinutes(time) {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

/** Como hora de fin, "00:00" es la medianoche con la que termina el día. */
export function endMinutes(time) {
  return toMinutes(time) || DAY_MINUTES
}

export const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1)

const TIME_FMT = new Intl.DateTimeFormat('es-MX', { hour: 'numeric', minute: '2-digit' })

export const formatTime = (value) => TIME_FMT.format(new Date(value))
export const formatTimeRange = (m) => `${formatTime(m.startsAt)} – ${formatTime(m.endsAt)}`

// ── Reuniones ────────────────────────────────────────────────────────

export function useMeetings(firstDay, lastDay) {
  const from = dateOf(firstDay).toISOString()
  const to = dateOf(addDays(lastDay, 1)).toISOString()
  return useQuery({
    queryKey: agendaKeys.range(from, to),
    queryFn: async () => (await api.get(`/meetings${qs({ from, to })}`)).items,
    placeholderData: keepPreviousData,
  })
}

export function useMeeting(id) {
  return useQuery({
    queryKey: agendaKeys.detail(id),
    queryFn: async () => (await api.get(`/meetings/${encodeURIComponent(id)}`)).meeting,
  })
}

/** Reuniones que tocan el día `iso` (una que cruza la medianoche sale en ambos). */
export function meetingsOfDay(meetings, iso) {
  const start = dateOf(iso)
  const end = dateOf(addDays(iso, 1))
  return meetings.filter((m) => new Date(m.startsAt) < end && new Date(m.endsAt) > start)
}

/** Color del proyecto ligado, o lila si no tiene. */
export function meetingStyle(meeting) {
  if (!meeting.project) return { background: 'var(--lilac)', color: 'var(--ink)' }
  const background = projectColor(meeting.project)
  return { background, color: isDarkColor(background) ? 'var(--text-on-dark)' : 'var(--ink)' }
}

/** Alto mínimo de un bloque, en minutos: que quepa una línea de texto. */
const MIN_BLOCK = 30

/**
 * Acomoda las reuniones del día en el mapa de horas. Las que se enciman se
 * reparten en columnas: cada bloque lleva su columna y cuántas tiene su grupo.
 */
export function layoutDay(meetings, iso) {
  const dayStart = dateOf(iso)
  const dayEnd = dateOf(addDays(iso, 1))
  const clock = (d) => d.getHours() * 60 + d.getMinutes()
  const blocks = meetingsOfDay(meetings, iso)
    .map((meeting) => {
      const s = new Date(meeting.startsAt)
      const e = new Date(meeting.endsAt)
      const start = Math.min(s <= dayStart ? 0 : clock(s), DAY_MINUTES - MIN_BLOCK)
      const end = Math.max(e >= dayEnd ? DAY_MINUTES : clock(e), start + MIN_BLOCK)
      return { meeting, start, end, column: 0, columns: 1 }
    })
    .sort((a, b) => a.start - b.start || b.end - a.end)

  let group = []
  let groupEnd = 0
  const closeGroup = () => {
    const columns = Math.max(0, ...group.map((b) => b.column)) + 1
    for (const b of group) b.columns = columns
    group = []
  }
  for (const b of blocks) {
    if (b.start >= groupEnd) closeGroup()
    const busy = new Set(group.filter((o) => o.end > b.start).map((o) => o.column))
    while (busy.has(b.column)) b.column += 1
    group.push(b)
    groupEnd = Math.max(groupEnd, b.end)
  }
  closeGroup()
  return blocks
}

// ── Borrador del formulario ──────────────────────────────────────────

export function newDraft({ date, start, me }) {
  const from = Math.min(start, DAY_MINUTES - 15)
  return {
    title: '',
    reason: '',
    link: '',
    date,
    start: toTime(from),
    end: toTime(Math.min(from + 60, DAY_MINUTES)),
    project_id: '',
    members: [me],
  }
}

export function draftOf(meeting) {
  const start = new Date(meeting.startsAt)
  const end = new Date(meeting.endsAt)
  return {
    title: meeting.title,
    reason: meeting.reason,
    link: meeting.link,
    date: isoOf(start),
    start: toTime(start.getHours() * 60 + start.getMinutes()),
    end: toTime(end.getHours() * 60 + end.getMinutes()),
    project_id: meeting.project?.id || '',
    members: meeting.members,
  }
}

const memberKey = (d) => d.members.map((u) => u.id).sort().join()

export function draftChanged(a, b) {
  return memberKey(a) !== memberKey(b) || Object.keys(a).some((k) => k !== 'members' && a[k] !== b[k])
}

/**
 * Cuerpo para la API. Con `original` solo van los campos que cambiaron, así no
 * se pisa lo que el formulario no puede representar (p. ej. un proyecto que
 * quien edita no puede ver, o un horario que cruza la medianoche).
 */
export function draftBody(draft, original = null) {
  const changed = (...keys) => !original || keys.some((k) => draft[k] !== original[k])
  const body = {}
  if (changed('title')) body.title = draft.title.trim()
  if (changed('reason')) body.reason = draft.reason.trim()
  if (changed('link')) body.link = withHttps(draft.link)
  if (changed('project_id')) body.project_id = draft.project_id || null
  if (changed('date', 'start', 'end')) {
    body.starts_at = dateOf(draft.date, toMinutes(draft.start)).toISOString()
    body.ends_at = dateOf(draft.date, endMinutes(draft.end)).toISOString()
  }
  if (!original || memberKey(draft) !== memberKey(original)) body.member_ids = draft.members.map((u) => u.id)
  return body
}

/** Las ligas suelen pegarse sin esquema: "meet.google.com/abc". */
function withHttps(link) {
  const s = link.trim()
  return !s || /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`
}
