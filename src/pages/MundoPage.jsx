import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { UserCog, Send, Sofa, FlipHorizontal2, Trash2, Check, Upload, X, ChevronUp, ChevronDown } from 'lucide-react'
import { CharacterSprite } from '../components/CharacterSprite'
import { ErrorState, FullPageLoader } from '../components/States'
import { useManifest, decorSrc } from '../lib/world'
import { useWorldSocket } from '../lib/worldSocket'
import { api, uploadMundoAsset } from '../lib/api'
import { t } from '../i18n/es'

/** URL de la imagen de un asset subido (servida por el backend desde la BD). */
const assetImg = (id) => `/api/zyncro/mundo/assets/${id}/image`

/** Estilo del tag de nombre: fondo = color favorito al 50% (o nada si no hay). */
const nameBg = (hex) => {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return undefined
  const n = parseInt(hex.slice(1), 16)
  return { background: `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, 0.5)` }
}

// Zona caminable (debe coincidir con BOUNDS del backend).
const BOUNDS = { minX: 0.03, maxX: 0.97, minY: 0.2, maxY: 0.97 }
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const SPEED = 0.55 // avance en unidades normalizadas por segundo

// Escala REAL de cada mueble, como fracción de la altura del escenario.
// (Los dibujos de las hojas vienen todos del mismo tamaño, así que NO se puede
// usar su tamaño en px; cada objeto define aquí qué tan alto se ve en el mundo.)
// El ancho se calcula solo, conservando la proporción del dibujo.
// Referencia: el avatar mide ~0.13. Sube/baja un número para ese objeto, o
// DECOR_SCALE para todos a la vez.
const DECOR_SCALE = 1
const DECOR_H = {
  // Grandes / de piso
  lamp_01: 0.18,
  bookshelf_01: 0.17,
  plant_02: 0.15,
  gaming_chair_01: 0.15,
  chair_01: 0.14,
  fridge_01: 0.135,
  whiteboard_01: 0.125,
  rug_01: 0.12,
  sofa_01: 0.12,
  poster_01: 0.115,
  gamer_desk_01: 0.11,
  desk_01: 0.105,
  beanbag_01: 0.10,
  // Medianos
  gamer_pc_01: 0.10,
  pc_01: 0.095,
  plant_01: 0.09,
  lavalamp_01: 0.09,
  teddy_01: 0.075,
  monitor_01: 0.07,
  // Chicos (de escritorio)
  bottle_01: 0.06,
  books_01: 0.055,
  frappe_01: 0.05,
  soccerball_01: 0.04,
  switch_01: 0.038,
}
const DECOR_H_DEFAULT = 0.1

// Máximo de muebles colocados por persona (debe coincidir con el backend).
const MAX_DECOR = 16
// Base de z-index del avatar: por encima de cualquier capa de decoración
// (la capa z de un mueble está acotada, así el avatar siempre queda al frente).
const AVATAR_Z = 2000000

// Preview del uploader: el avatar de referencia mide UP_AV px; un mueble de
// altura heightFrac se muestra proporcional (ref: avatar = 0.13).
const UP_AV = 70
const UP_RATIO = UP_AV / 0.13

/** Un avatar en el mundo. Se registra en el loop de animación del padre, que
 *  escribe su posición (left/top) directo al DOM para moverse suave. */
function WorldAvatar({ player, manifest, size, isMe, bubble, register }) {
  const ref = useRef(null)
  // Posición inicial (solo del primer render): el loop toma el control después.
  const initial = useRef({ x: player.x, y: player.y })
  useEffect(() => {
    register(player.id, ref.current, initial.current)
    return () => register(player.id, null)
  }, [player.id, register])

  return (
    <div ref={ref} className={`mundo-avatar${isMe ? ' me' : ''}`} style={{ width: size }}>
      {bubble && <div className="mundo-bubble">{bubble.text}</div>}
      <CharacterSprite appearance={player.appearance} manifest={manifest} width={size} height={size} facing={player.facing} />
      <div className="mundo-name" style={nameBg(player.appearance?.nameColor)}>
        <span className="mundo-name-dot" aria-hidden="true" />
        {player.name}
      </div>
    </div>
  )
}

/** Tiempo relativo "hace X" para la última conexión de un fantasma. */
function lastSeenText(iso) {
  if (!iso) return ''
  const diff = Date.now() - new Date(iso).getTime()
  const min = Math.floor(diff / 60000)
  if (min < 1) return t.mundo.justLeft
  if (min < 60) return `${t.mundo.ago} ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `${t.mundo.ago} ${h} h`
  const d = Math.floor(h / 24)
  return `${t.mundo.ago} ${d} ${d === 1 ? t.mundo.day : t.mundo.days}`
}

/** Un usuario desconectado: se queda en su última posición, en modo fantasma. */
function GhostAvatar({ ghost, manifest, size }) {
  return (
    <div
      className="mundo-avatar mundo-ghost"
      style={{ width: size, left: `${ghost.x * 100}%`, top: `${ghost.y * 100}%`, zIndex: Math.round(ghost.y * 1000) }}
    >
      <div className="mundo-ghost-sprite">
        <CharacterSprite appearance={ghost.appearance} manifest={manifest} width={size} height={size} facing={ghost.facing} />
      </div>
      <div className="mundo-name mundo-ghost-name">
        <span className="mundo-name-dot ghost" aria-hidden="true" />
        {ghost.name}
        <span className="mundo-ghost-ago">{lastSeenText(ghost.lastSeen)}</span>
      </div>
    </div>
  )
}

function World({ manifest }) {
  const { status, ready, selfId, players, ghosts, messages, decor, assets, sendMove, sendChat, sendDecorAdd, sendDecorMove, sendDecorRemove } =
    useWorldSocket(true)

  const [editing, setEditing] = useState(false)
  const decorMeta = useMemo(
    () => Object.fromEntries((manifest.decor || []).map((d) => [d.id, d])),
    [manifest],
  )

  // Resuelve un decorId (de fábrica o subido) a su imagen, proporción y escala.
  const decorInfo = useCallback(
    (decorId) => {
      const b = decorMeta[decorId]
      if (b) return { src: decorSrc(decorId), w: b.w, h: b.h, heightFrac: DECOR_H[decorId] ?? DECOR_H_DEFAULT }
      const a = assets[decorId]
      if (a) return { src: assetImg(decorId), w: a.width, h: a.height, heightFrac: a.heightFrac }
      return null
    },
    [decorMeta, assets],
  )

  const stageRef = useRef(null)
  const [stageH, setStageH] = useState(0)
  const nodesRef = useRef(new Map())
  const dispRef = useRef(new Map())
  const playersRef = useRef(players)
  // El loop de animación (efecto que corre una vez) lee los destinos vía este
  // ref; lo mantenemos al día fuera del render.
  useEffect(() => { playersRef.current = players }, [players])

  // Tamaño del escenario (para escalar los avatares).
  useEffect(() => {
    const el = stageRef.current
    if (!el) return undefined
    const ro = new ResizeObserver(() => setStageH(el.clientHeight))
    ro.observe(el)
    setStageH(el.clientHeight)
    return () => ro.disconnect()
  }, [])

  // Registro de nodos + posición inicial (la maneja el loop, no React).
  const register = useCallback((id, node, initial) => {
    if (node) {
      nodesRef.current.set(id, node)
      if (!dispRef.current.has(id)) {
        const d = { x: initial?.x ?? 0.5, y: initial?.y ?? 0.6 }
        dispRef.current.set(id, d)
        node.style.left = `${d.x * 100}%`
        node.style.top = `${d.y * 100}%`
      }
    } else {
      nodesRef.current.delete(id)
      dispRef.current.delete(id)
    }
  }, [])

  // Loop de interpolación: cada avatar avanza hacia su destino (player.x/y).
  useEffect(() => {
    let raf
    let last = performance.now()
    const tick = (now) => {
      const dt = Math.min((now - last) / 1000, 0.1)
      last = now
      const ps = playersRef.current
      const disp = dispRef.current
      for (const id of Object.keys(ps)) {
        const p = ps[id]
        let d = disp.get(id)
        if (!d) { d = { x: p.x, y: p.y }; disp.set(id, d) }
        const dx = p.x - d.x
        const dy = p.y - d.y
        const dist = Math.hypot(dx, dy)
        if (dist > 0.0004) {
          const step = Math.min(dist, SPEED * dt)
          d.x += (dx / dist) * step
          d.y += (dy / dist) * step
        } else {
          d.x = p.x; d.y = p.y
        }
        const node = nodesRef.current.get(id)
        if (node) {
          node.style.left = `${d.x * 100}%`
          node.style.top = `${d.y * 100}%`
          // Los avatares SIEMPRE por encima de la decoración (z máx); entre ellos,
          // el que está más abajo va al frente.
          node.style.zIndex = String(AVATAR_Z + Math.round(d.y * 1000))
        }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])

  const onStageClick = (e) => {
    if (!selfId || editing) return // en modo decorar, el clic no mueve
    const rect = stageRef.current.getBoundingClientRect()
    const x = clamp((e.clientX - rect.left) / rect.width, BOUNDS.minX, BOUNDS.maxX)
    const y = clamp((e.clientY - rect.top) / rect.height, BOUNDS.minY, BOUNDS.maxY)
    const me = players[selfId]
    const facing = me && x < me.x ? 'left' : 'right'
    sendMove(x, y, facing)
  }

  // Arrastre de un mueble propio (modo decorar). Solo estado, sin refs.
  const [drag, setDrag] = useState(null) // { id, flipped, x, y }
  const onDecorPointerDown = (e, item) => {
    if (!editing || item.userId !== selfId) return
    e.stopPropagation()
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* noop */ }
    setDrag({ id: item.id, flipped: item.flipped, x: item.x, y: item.y })
  }
  const onDecorPointerMove = (e) => {
    const rect = stageRef.current.getBoundingClientRect()
    const x = clamp((e.clientX - rect.left) / rect.width, BOUNDS.minX, BOUNDS.maxX)
    const y = clamp((e.clientY - rect.top) / rect.height, BOUNDS.minY, BOUNDS.maxY)
    setDrag((d) => (d ? { ...d, x, y } : d))
  }
  const onDecorPointerUp = () => {
    if (drag) sendDecorMove(drag.id, drag.x, drag.y, drag.flipped)
    setDrag(null)
  }

  const decorFull = Object.values(decor).filter((d) => d.userId === selfId).length >= MAX_DECOR
  const addDecor = (decorId) => {
    if (decorFull) return // tope de MAX_DECOR por persona
    const me = players[selfId]
    const x = me ? clamp(me.x, BOUNDS.minX, BOUNDS.maxX) : 0.5
    const y = me ? clamp(me.y, BOUNDS.minY, BOUNDS.maxY) : 0.6
    sendDecorAdd(decorId, x, y)
  }

  // Subir un mueble PNG a la librería compartida.
  const [uploadOpen, setUploadOpen] = useState(false)
  const [upFile, setUpFile] = useState(null)
  const [upUrl, setUpUrl] = useState('')
  const [upLabel, setUpLabel] = useState('')
  const [upH, setUpH] = useState(0.1)
  const [upBusy, setUpBusy] = useState(false)
  const [upErr, setUpErr] = useState('')
  useEffect(() => () => { if (upUrl) URL.revokeObjectURL(upUrl) }, [upUrl])

  const onPickFile = (e) => {
    const f = e.target.files?.[0]
    if (!f) return
    if (f.type !== 'image/png') { setUpErr(t.mundo.onlyPng); return }
    setUpErr('')
    setUpFile(f)
    setUpUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return URL.createObjectURL(f) })
    setUpLabel(f.name.replace(/\.png$/i, '').slice(0, 40))
  }
  const resetUpload = () => {
    setUpUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return '' })
    setUpFile(null); setUpLabel(''); setUpH(0.1); setUpErr(''); setUpBusy(false)
  }
  const submitUpload = async () => {
    if (!upFile || upBusy) return
    setUpBusy(true); setUpErr('')
    try {
      await uploadMundoAsset(upFile, { label: upLabel.trim() || 'Mueble', height: upH })
      resetUpload(); setUploadOpen(false)
    } catch (err) {
      setUpErr(err?.message || t.mundo.uploadError); setUpBusy(false)
    }
  }
  const deleteAsset = async (id) => {
    if (!window.confirm(t.mundo.confirmDeleteAsset)) return
    try { await api.del(`/mundo/assets/${id}`) } catch { /* el socket mantiene el estado real */ }
  }

  // Mis objetos colocados, ordenados de FRENTE a atrás (para la tabla de capas).
  const ownDecor = useMemo(
    () => Object.values(decor)
      .filter((d) => d.userId === selfId)
      .sort((a, b) => (b.z ?? 0) - (a.z ?? 0) || b.y - a.y),
    [decor, selfId],
  )

  // Sube ('front') o baja ('back') un escalón la capa de un mueble propio.
  // Reasigna z = posición secuencial (atrás→frente) y envía solo los que cambian.
  const reorderDecor = (id, dir) => {
    const back = Object.values(decor)
      .filter((d) => d.userId === selfId)
      .sort((a, b) => (a.z ?? 0) - (b.z ?? 0) || a.y - b.y)
    const i = back.findIndex((d) => d.id === id)
    if (i < 0) return
    const j = dir === 'front' ? i + 1 : i - 1
    if (j < 0 || j >= back.length) return
    const arr = back.slice()
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
    arr.forEach((d, idx) => { if ((d.z ?? 0) !== idx) sendDecorMove(d.id, d.x, d.y, d.flipped, idx) })
  }

  // Globos de chat: el último mensaje de cada quien, por unos segundos.
  const [bubbles, setBubbles] = useState({})
  const lastTsRef = useRef(0)
  useEffect(() => {
    if (!messages.length) return undefined
    const m = messages[messages.length - 1]
    if (m.ts <= lastTsRef.current) return undefined
    lastTsRef.current = m.ts
    setBubbles((prev) => ({ ...prev, [m.id]: m }))
    const timer = setTimeout(() => {
      setBubbles((prev) => {
        if (prev[m.id]?.ts !== m.ts) return prev
        const next = { ...prev }
        delete next[m.id]
        return next
      })
    }, 6000)
    return () => clearTimeout(timer)
  }, [messages])

  const [draft, setDraft] = useState('')
  const onSend = (e) => {
    e.preventDefault()
    const text = draft.trim()
    if (!text) return
    sendChat(text)
    setDraft('')
  }

  const list = Object.values(players)
  const size = Math.max(26, Math.round(stageH * 0.13))
  const decorList = Object.values(decor)
  const ghostList = Object.values(ghosts)

  return (
    <div className="mundo">
      <div className="mundo-main">
        <div
          ref={stageRef}
          className="mundo-stage"
          style={{ backgroundImage: 'url(/world/office-bg.png)' }}
          onClick={onStageClick}
          role="presentation"
        >
          {status !== 'open' && (
            <div className="mundo-status">{status === 'closed' ? t.mundo.reconnecting : t.mundo.connecting}</div>
          )}
          {stageH > 0 && decorList.map((item) => {
            const info = decorInfo(item.decorId)
            if (!info) return null
            const mine = item.userId === selfId
            const live = drag && drag.id === item.id ? drag : item
            const h = info.heightFrac * DECOR_SCALE * stageH
            const w = h * (info.w / info.h)
            return (
              <div
                key={item.id}
                className={`mundo-decor${editing && mine ? ' editable' : ''}`}
                style={{
                  left: `${live.x * 100}%`,
                  top: `${live.y * 100}%`,
                  width: w,
                  height: h,
                  zIndex: (item.z ?? 0) * 2000 + Math.round(live.y * 1000),
                }}
                onPointerDown={(e) => onDecorPointerDown(e, item)}
                onPointerMove={onDecorPointerMove}
                onPointerUp={onDecorPointerUp}
              >
                <img
                  src={info.src}
                  alt=""
                  draggable={false}
                  style={{ transform: item.flipped ? 'scaleX(-1)' : undefined }}
                />
                {editing && mine && (
                  <div className="mundo-decor-tools">
                    <button
                      type="button"
                      title={t.mundo.flip}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => { e.stopPropagation(); sendDecorMove(item.id, item.x, item.y, !item.flipped) }}
                    >
                      <FlipHorizontal2 size={14} />
                    </button>
                    <button
                      type="button"
                      title={t.mundo.remove}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => { e.stopPropagation(); sendDecorRemove(item.id) }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </div>
            )
          })}
          {stageH > 0 && ghostList.map((g) => (
            <GhostAvatar key={g.id} ghost={g} manifest={manifest} size={size} />
          ))}
          {stageH > 0 && list.map((p) => (
            <WorldAvatar
              key={p.id}
              player={p}
              manifest={manifest}
              size={size}
              isMe={p.id === selfId}
              bubble={bubbles[p.id]}
              register={register}
            />
          ))}
          {!ready && (
            <div className="mundo-loader">
              <div className="mundo-loader-ring" />
              <p>{t.mundo.loadingWorld}</p>
            </div>
          )}
        </div>
        <p className="mundo-hint muted">{editing ? t.mundo.decorHint : t.mundo.hint}</p>
      </div>

      <aside className="mundo-side card outlined">
        <div className="mundo-side-head">
          <h2>{t.mundo.online} · {list.length}</h2>
          <Link to="/oficina" className="btn btn-ghost btn-sm">
            <UserCog size={16} /> {t.mundo.editCharacter}
          </Link>
        </div>

        <div className="mundo-chat-log">
          {messages.length === 0 && <p className="muted mundo-chat-empty">{t.mundo.noMessages}</p>}
          {messages.map((m, i) => (
            <div key={`${m.ts}-${i}`} className={`mundo-chat-msg${m.id === selfId ? ' me' : ''}`}>
              <span className="mundo-chat-name">{m.name}</span>
              <span className="mundo-chat-text">{m.text}</span>
            </div>
          ))}
        </div>

        <form className="mundo-chat-form" onSubmit={onSend}>
          <input
            type="text"
            value={draft}
            maxLength={300}
            placeholder={t.mundo.chatPlaceholder}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button type="submit" className="btn btn-dark btn-sm" disabled={!draft.trim()}>
            <Send size={16} />
          </button>
        </form>

        <div className={`mundo-decor-panel${editing ? ' editing' : ''}`}>
          <button
            type="button"
            className={`btn btn-sm ${editing ? 'btn-dark' : 'btn-ghost'} mundo-decor-toggle`}
            onClick={() => setEditing((v) => !v)}
          >
            {editing ? <><Check size={16} /> {t.mundo.doneDecorating}</> : <><Sofa size={16} /> {t.mundo.decorate}</>}
          </button>
          {editing && (
            <div className="mundo-decor-scroll">
              {ownDecor.length > 0 && (
                <div className="mundo-layers">
                  <div className="mundo-layers-title">{t.mundo.layers} · {ownDecor.length}/{MAX_DECOR}</div>
                  <ul className="mundo-layers-list">
                    {ownDecor.map((d, idx) => {
                      const info = decorInfo(d.decorId)
                      const label = assets[d.decorId]?.label ?? d.decorId
                      return (
                        <li key={d.id} className="mundo-layer">
                          {info && <img src={info.src} alt="" className="mundo-layer-thumb" draggable={false} />}
                          <span className="mundo-layer-name" title={label}>{label}</span>
                          <button
                            type="button"
                            title={t.mundo.bringForward}
                            disabled={idx === 0}
                            onClick={() => reorderDecor(d.id, 'front')}
                          >
                            <ChevronUp size={15} />
                          </button>
                          <button
                            type="button"
                            title={t.mundo.sendBack}
                            disabled={idx === ownDecor.length - 1}
                            onClick={() => reorderDecor(d.id, 'back')}
                          >
                            <ChevronDown size={15} />
                          </button>
                          <button
                            type="button"
                            className="mundo-layer-del"
                            title={t.mundo.remove}
                            onClick={() => sendDecorRemove(d.id)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}

              {decorFull && <p className="muted mundo-decor-full">{t.mundo.decorFull}</p>}

              <div className="mundo-decor-palette">
                {(manifest.decor || []).map((d) => (
                  <button
                    type="button"
                    key={d.id}
                    className="mundo-decor-opt"
                    title={d.id}
                    disabled={decorFull}
                    onClick={() => addDecor(d.id)}
                  >
                    <img src={decorSrc(d.id)} alt="" draggable={false} />
                  </button>
                ))}
                {Object.values(assets).map((a) => (
                  <div key={a.id} className="mundo-decor-opt uploaded" title={a.label}>
                    <button type="button" className="mundo-decor-opt-add" disabled={decorFull} onClick={() => addDecor(a.id)}>
                      <img src={assetImg(a.id)} alt={a.label} draggable={false} />
                    </button>
                    <button
                      type="button"
                      className="mundo-decor-del"
                      title={t.mundo.remove}
                      onClick={() => deleteAsset(a.id)}
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>

              <button type="button" className="btn btn-ghost btn-sm mundo-up-open" onClick={() => setUploadOpen(true)}>
                <Upload size={16} /> {t.mundo.uploadAsset}
              </button>
            </div>
          )}
        </div>
      </aside>

      {uploadOpen && (
        <div className="mundo-modal-backdrop" role="presentation" onClick={() => { resetUpload(); setUploadOpen(false) }}>
          <div className="mundo-up mundo-up-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="mundo-up-head">
              <span>{t.mundo.uploadAsset}</span>
              <button type="button" className="mundo-up-x" onClick={() => { resetUpload(); setUploadOpen(false) }}>
                <X size={18} />
              </button>
            </div>
            <label className="mundo-up-file">
              <input type="file" accept="image/png" onChange={onPickFile} />
              {upFile ? upFile.name : t.mundo.choosePng}
            </label>
            {upUrl && (
              <>
                <div className="mundo-up-preview">
                  <img className="mundo-up-ref" src="/world/characters/body/body_01.png" alt="" style={{ height: UP_AV }} />
                  <img className="mundo-up-item" src={upUrl} alt="" style={{ height: upH * UP_RATIO }} />
                </div>
                <input
                  type="range"
                  min="0.03"
                  max="0.4"
                  step="0.005"
                  value={upH}
                  onChange={(e) => setUpH(Number(e.target.value))}
                />
                <input
                  type="text"
                  className="mundo-up-label"
                  maxLength={40}
                  value={upLabel}
                  placeholder={t.mundo.nameLabel}
                  onChange={(e) => setUpLabel(e.target.value)}
                />
              </>
            )}
            {upErr && <p className="mundo-up-err">{upErr}</p>}
            <button type="button" className="btn btn-dark btn-sm" disabled={!upFile || upBusy} onClick={submitUpload}>
              {upBusy ? t.mundo.uploading : t.mundo.upload}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export function MundoPage() {
  const manifestQ = useManifest()

  return (
    <div className="page mundo-page">
      <div className="page-head">
        <div>
          <h1>{t.mundo.title}</h1>
          <p className="muted">{t.mundo.subtitle}</p>
        </div>
      </div>
      {manifestQ.error ? (
        <ErrorState error={manifestQ.error} onRetry={() => manifestQ.refetch()} />
      ) : !manifestQ.data ? (
        <FullPageLoader />
      ) : (
        <World manifest={manifestQ.data} />
      )}
    </div>
  )
}
