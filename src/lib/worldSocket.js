import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'

/**
 * Conexión al mundo (Fase 2) por WebSocket. Expone el estado de jugadores y
 * chat, y reconecta con backoff si se cae. El movimiento es por DESTINO: el
 * server reparte la posición objetivo y cada cliente interpola (ver MundoPage).
 *
 * Autenticación: se pide por HTTP (ya con cookie) un ticket de un solo uso y se
 * manda en ?ticket= al abrir el WS. Así funciona tanto en mismo origen (dev /
 * unificado) como cuando el WS va directo a otro origen (front Vercel + API
 * Render): define VITE_WS_URL con el endpoint completo del backend.
 */

const WS_PATH = '/api/zyncro/mundo/ws'
// Endpoint completo del WS en producción cross-origin (p.ej.
// wss://backend.onrender.com/api/zyncro/mundo/ws). Vacío = mismo origen.
const WS_ENDPOINT = import.meta.env.VITE_WS_URL || ''
const CHAT_KEEP = 60

export function useWorldSocket(enabled = true) {
  const [status, setStatus] = useState('connecting') // connecting | open | closed
  const [selfId, setSelfId] = useState(null)
  const [players, setPlayers] = useState({}) // id → { id, name, slot, appearance, x, y, facing }
  const [messages, setMessages] = useState([]) // { id, name, text, ts }
  const [decor, setDecor] = useState({}) // id → { id, userId, decorId, x, y, flipped }
  const [assets, setAssets] = useState({}) // id → { id, userId, label, heightFrac, width, height }
  const [ghosts, setGhosts] = useState({}) // id → { id, name, appearance, x, y, facing, lastSeen }
  const [ready, setReady] = useState(false) // true tras el primer welcome

  const wsRef = useRef(null)
  const timerRef = useRef(null)
  const stoppedRef = useRef(false)
  const selfIdRef = useRef(null)

  useEffect(() => {
    if (!enabled) return undefined
    stoppedRef.current = false
    let attempt = 0

    const retry = () => {
      if (stoppedRef.current) return
      attempt += 1
      timerRef.current = setTimeout(connect, Math.min(1000 * attempt, 5000))
    }

    const connect = async () => {
      // Pide un ticket por HTTP (lleva la cookie). Si falla (sin sesión o backend
      // caído), marca cerrado y reintenta con backoff.
      let ticket
      try {
        ({ ticket } = await api.post('/mundo/ws-ticket'))
      } catch {
        if (stoppedRef.current) return
        setStatus('closed')
        retry()
        return
      }
      if (stoppedRef.current) return

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
      const base = WS_ENDPOINT || `${proto}//${window.location.host}${WS_PATH}`
      const ws = new WebSocket(`${base}?ticket=${encodeURIComponent(ticket)}`)
      wsRef.current = ws
      setStatus('connecting')

      // Un socket "viejo" (p.ej. el que StrictMode crea y descarta en dev, o uno
      // que ya reemplazamos) no debe tocar el estado ni disparar reconexión:
      // solo el socket vigente (wsRef.current === ws) manda.
      const isCurrent = () => wsRef.current === ws

      ws.onopen = () => {
        if (!isCurrent()) return
        attempt = 0
        setStatus('open')
      }
      ws.onerror = () => {
        try { ws.close() } catch { /* noop */ }
      }
      ws.onclose = () => {
        if (!isCurrent()) return
        setStatus('closed')
        retry()
      }
      ws.onmessage = (ev) => {
        if (!isCurrent()) return
        let msg
        try { msg = JSON.parse(ev.data) } catch { return }
        switch (msg.type) {
          case 'welcome':
            selfIdRef.current = msg.selfId
            setSelfId(msg.selfId)
            setPlayers(Object.fromEntries((msg.players || []).map((p) => [p.id, p])))
            setGhosts(Object.fromEntries((msg.ghosts || []).map((g) => [g.id, g])))
            setMessages(msg.messages || [])
            setDecor(Object.fromEntries((msg.decor || []).map((d) => [d.id, d])))
            setAssets(Object.fromEntries((msg.assets || []).map((a) => [a.id, a])))
            setReady(true)
            break
          case 'join':
            setPlayers((prev) => ({ ...prev, [msg.player.id]: msg.player }))
            setGhosts((prev) => { // deja de ser fantasma: se reconectó
              if (!prev[msg.player.id]) return prev
              const next = { ...prev }
              delete next[msg.player.id]
              return next
            })
            break
          case 'ghost':
            setPlayers((prev) => {
              if (!prev[msg.ghost.id]) return prev
              const next = { ...prev }
              delete next[msg.ghost.id]
              return next
            })
            setGhosts((prev) => ({ ...prev, [msg.ghost.id]: msg.ghost }))
            break
          case 'move':
            setPlayers((prev) =>
              prev[msg.id]
                ? { ...prev, [msg.id]: { ...prev[msg.id], x: msg.x, y: msg.y, facing: msg.facing } }
                : prev,
            )
            break
          case 'leave':
            setPlayers((prev) => {
              if (!prev[msg.id]) return prev
              const next = { ...prev }
              delete next[msg.id]
              return next
            })
            break
          case 'chat':
            setMessages((prev) => [...prev.slice(-(CHAT_KEEP - 1)), msg])
            break
          case 'decor':
            setDecor((prev) => ({ ...prev, [msg.item.id]: msg.item }))
            break
          case 'decorRemove':
            setDecor((prev) => {
              if (!prev[msg.id]) return prev
              const next = { ...prev }
              delete next[msg.id]
              return next
            })
            break
          case 'asset':
            setAssets((prev) => ({ ...prev, [msg.asset.id]: msg.asset }))
            break
          case 'assetRemove':
            setAssets((prev) => {
              if (!prev[msg.id]) return prev
              const next = { ...prev }
              delete next[msg.id]
              return next
            })
            break
          default:
            break
        }
      }
    }

    connect()
    return () => {
      stoppedRef.current = true
      clearTimeout(timerRef.current)
      try { wsRef.current?.close() } catch { /* noop */ }
    }
  }, [enabled])

  const send = useCallback((obj) => {
    const ws = wsRef.current
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj))
  }, [])

  const sendMove = useCallback(
    (x, y, facing) => {
      send({ type: 'move', x, y, facing })
      // Optimista: mueve mi propio avatar sin esperar el eco del server.
      const id = selfIdRef.current
      if (id) setPlayers((prev) => (prev[id] ? { ...prev, [id]: { ...prev[id], x, y, facing } } : prev))
    },
    [send],
  )

  const sendChat = useCallback((text) => send({ type: 'chat', text }), [send])

  const sendDecorAdd = useCallback((decorId, x, y) => send({ type: 'decorAdd', decorId, x, y }), [send])
  const sendDecorMove = useCallback((id, x, y, flipped, z) => send({ type: 'decorMove', id, x, y, flipped, z }), [send])
  const sendDecorRemove = useCallback((id) => send({ type: 'decorRemove', id }), [send])

  return { status, ready, selfId, players, ghosts, messages, decor, assets, sendMove, sendChat, sendDecorAdd, sendDecorMove, sendDecorRemove }
}
