import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Shuffle, Save, DoorOpen } from 'lucide-react'
import { CharacterSprite } from '../components/CharacterSprite'
import { ErrorState, FullPageLoader } from '../components/States'
import { useToast } from '../components/Toast'
import { charSrc, useManifest, useMyAvatar, useSaveAvatar } from '../lib/world'
import { t } from '../i18n/es'

const SLOTS = [
  { slot: 'body', optional: false },
  { slot: 'face', optional: false },
  { slot: 'hair', optional: true },
  { slot: 'clothes', optional: false },
  { slot: 'shoes', optional: false },
]

// Las piezas grises (cabello/ropa/zapatos) se tiñen al color elegido. Cada slot
// teñible guarda su color en esta llave del `appearance`.
const COLOR_KEY = { hair: 'hairColor', clothes: 'clothesColor', shoes: 'shoesColor' }

// Paleta natural para el cabello (el primero es el color por defecto).
const HAIR_COLORS = [
  '#1c1a1a', // negro
  '#3b2a20', // castaño oscuro
  '#5a3a22', // castaño
  '#8a5a2b', // castaño claro
  '#d8b060', // rubio
  '#9c3b2a', // pelirrojo
  '#d8d4d0', // platino
  '#3a6ea5', // azul
  '#3f8f5a', // verde
  '#e06a9c', // rosa
  '#7a4fa3', // morado
]

// Paleta amplia para ropa y zapatos.
const ITEM_COLORS = [
  '#2b2b2f', // negro/grafito
  '#5b6472', // gris
  '#e8e6e2', // blanco hueso
  '#c0392b', // rojo
  '#e0792b', // naranja
  '#e0b94a', // mostaza
  '#3f8f5a', // verde
  '#1f8a84', // teal
  '#2f5fb0', // azul
  '#3a3f8f', // índigo
  '#8e4fb0', // morado
  '#d46aa0', // rosa
]

const paletteFor = (slot) => (slot === 'hair' ? HAIR_COLORS : ITEM_COLORS)

// ¿La pieza elegida en `slot` es teñible? (gris). El manifest trae el flag.
function slotTintable(manifest, slot, id) {
  if (!id || !COLOR_KEY[slot]) return false
  const p = manifest.characters?.[slot]?.find((x) => x.id === id)
  return !!(p && p.tintable)
}

const sameAppearance = (a, b) =>
  a && b &&
  a.body === b.body && a.face === b.face && a.hair === b.hair &&
  a.clothes === b.clothes && a.shoes === b.shoes &&
  a.hairColor === b.hairColor && a.clothesColor === b.clothesColor && a.shoesColor === b.shoesColor &&
  a.nameColor === b.nameColor

function SlotPicker({ slot, optional, options, value, onPick }) {
  return (
    <div className="oficina-slot">
      <h3>{t.oficina.slots[slot]}</h3>
      <div className="oficina-options">
        {optional && (
          <button
            type="button"
            className={`oficina-opt${!value ? ' active' : ''}`}
            onClick={() => onPick(null)}
            title={t.oficina.none}
          >
            <span className="oficina-opt-none">∅</span>
          </button>
        )}
        {options.map((p) => (
          <button
            type="button"
            key={p.id}
            className={`oficina-opt${value === p.id ? ' active' : ''}`}
            onClick={() => onPick(p.id)}
            title={p.id}
          >
            <img src={charSrc(slot, p.id)} alt="" draggable={false} />
          </button>
        ))}
      </div>
    </div>
  )
}

function ColorPicker({ label, palette, value, onPick }) {
  return (
    <div className="oficina-slot">
      <h3>{label}</h3>
      <div className="oficina-options">
        {palette.map((c) => (
          <button
            type="button"
            key={c}
            className={`oficina-swatch${value === c ? ' active' : ''}`}
            style={{ background: c }}
            onClick={() => onPick(c)}
            title={c}
          />
        ))}
        <label className="oficina-swatch oficina-swatch-custom" title={t.oficina.customColor}>
          <span>+</span>
          <input
            type="color"
            value={value || '#000000'}
            onChange={(e) => onPick(e.target.value)}
          />
        </label>
      </div>
    </div>
  )
}

function Creator({ manifest, avatar }) {
  const toast = useToast()
  const save = useSaveAvatar()
  const [appearance, setAppearance] = useState(avatar)

  // Si el avatar del servidor cambia (primer load / refetch), re-sincroniza el
  // estado local. Patrón de React: ajustar estado en render al cambiar el prop,
  // guardando la última referencia sincronizada (evita un useEffect con setState).
  const [syncedFrom, setSyncedFrom] = useState(avatar)
  if (syncedFrom !== avatar) {
    setSyncedFrom(avatar)
    setAppearance(avatar)
  }

  // Al elegir una pieza teñible sin color previo, se le pone un color por
  // defecto; al quitarla o si no es teñible, se limpia su color.
  const pick = (slot) => (id) =>
    setAppearance((a) => {
      const next = { ...a, [slot]: id }
      const ck = COLOR_KEY[slot]
      if (ck) {
        if (!slotTintable(manifest, slot, id)) next[ck] = null
        else if (!a[ck]) next[ck] = paletteFor(slot)[0]
      }
      return next
    })
  const setColor = (key, c) => setAppearance((a) => ({ ...a, [key]: c }))
  const dirty = !sameAppearance(appearance, avatar)

  const randomize = () => {
    const pickOne = (slot, allowNone) => {
      const list = manifest.characters[slot] || []
      if (allowNone && Math.random() < 0.25) return null
      return list.length ? list[Math.floor(Math.random() * list.length)].id : null
    }
    const randColor = (slot, id) => {
      if (!slotTintable(manifest, slot, id)) return null
      const pal = paletteFor(slot)
      return pal[Math.floor(Math.random() * pal.length)]
    }
    const hair = pickOne('hair', true)
    const clothes = pickOne('clothes', false)
    const shoes = pickOne('shoes', false)
    setAppearance({
      body: pickOne('body', false),
      face: pickOne('face', false),
      hair,
      clothes,
      shoes,
      hairColor: randColor('hair', hair),
      clothesColor: randColor('clothes', clothes),
      shoesColor: randColor('shoes', shoes),
      nameColor: ITEM_COLORS[Math.floor(Math.random() * ITEM_COLORS.length)],
    })
  }

  const onSave = () =>
    save.mutate(appearance, {
      onSuccess: () => toast.success(t.oficina.saved),
      onError: (err) => toast.error(err.message),
    })

  if (!appearance) return null

  return (
    <div className="oficina-creator">
      <div className="oficina-stage card outlined">
        <CharacterSprite appearance={appearance} manifest={manifest} width={240} height={320} />
        <Link to="/oficina/mundo" className="btn btn-dark oficina-enter">
          <DoorOpen size={16} /> {t.oficina.enterWorld}
        </Link>
      </div>

      <div className="oficina-panel">
        <div className="oficina-panel-head">
          <div>
            <h2>{t.oficina.create}</h2>
            <p className="muted">{t.oficina.subtitle}</p>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={randomize}>
            <Shuffle size={16} /> {t.oficina.random}
          </button>
        </div>

        {SLOTS.map(({ slot, optional }) => (
          <div key={slot}>
            <SlotPicker
              slot={slot}
              optional={optional}
              options={manifest.characters[slot] || []}
              value={appearance[slot]}
              onPick={pick(slot)}
            />
            {slotTintable(manifest, slot, appearance[slot]) && (
              <ColorPicker
                label={t.oficina.colors[slot]}
                palette={paletteFor(slot)}
                value={appearance[COLOR_KEY[slot]]}
                onPick={(c) => setColor(COLOR_KEY[slot], c)}
              />
            )}
          </div>
        ))}

        <ColorPicker
          label={t.oficina.nameColor}
          palette={ITEM_COLORS}
          value={appearance.nameColor}
          onPick={(c) => setColor('nameColor', c)}
        />
        <p className="oficina-name-preview">
          <span style={appearance.nameColor ? { color: appearance.nameColor } : undefined}>{t.oficina.yourName}</span>
        </p>

        <div className="oficina-actions">
          <button type="button" className="btn btn-dark" onClick={onSave} disabled={!dirty || save.isPending}>
            <Save size={16} /> {save.isPending ? t.common.saving : t.oficina.save}
          </button>
          {dirty && <span className="muted">{t.oficina.unsaved}</span>}
        </div>
      </div>
    </div>
  )
}

export function OficinaPage() {
  const manifestQ = useManifest()
  const avatarQ = useMyAvatar()

  const ready = manifestQ.data && avatarQ.data
  const error = manifestQ.error || avatarQ.error

  const content = useMemo(() => {
    if (error) return <ErrorState error={error} onRetry={() => { manifestQ.refetch(); avatarQ.refetch() }} />
    if (!ready) return <FullPageLoader />
    return <Creator manifest={manifestQ.data} avatar={avatarQ.data} />
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, error, manifestQ.data, avatarQ.data])

  return (
    <div className="page oficina-page">
      <div className="page-head">
        <div>
          <h1>{t.oficina.title}</h1>
          <p className="muted">{t.oficina.comingSoon}</p>
        </div>
      </div>
      {content}
    </div>
  )
}
