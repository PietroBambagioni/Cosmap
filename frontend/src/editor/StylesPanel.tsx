import { useState } from 'react'
import { addStyle, deleteStyle, duplicateStyle, styleUsage, type StyleKind } from '../model/styleCommands'
import type { ResolvedLinkLook, ResolvedTextLook, ResolvedWorldLook } from '../model/styles'
import type { LinkLook, TextLook, WorldLook } from '../model/types'
import { useDoc, useDocument, type DocDraft } from '../store/document'
import { TextField } from '../ui/fields'
import { useTabs } from '../ui/useTabs'
import { LinkLookEditor, TextLookEditor, WorldLookEditor } from './LookEditors'

const KINDS = [
  { kind: 'world', label: 'Worlds' },
  { kind: 'link', label: 'Links' },
  { kind: 'text', label: 'Text' },
  { kind: 'defaults', label: 'Defaults' },
] as const

type Kind = (typeof KINDS)[number]['kind']
const KIND_IDS = KINDS.map((k) => k.kind)

export function StylesPanel() {
  const [kind, setKind] = useState<Kind>('world')
  const aria = useTabs(KIND_IDS, kind, setKind)
  return (
    <div className="styles-panel">
      <div className="row segmented" {...aria.list} aria-label="Style kind">
        {KINDS.map((k) => (
          <button key={k.kind} {...aria.tab(k.kind)} className={kind === k.kind ? 'active' : ''}>
            {k.label}
          </button>
        ))}
      </div>
      <div {...aria.panel}>{kind === 'defaults' ? <DefaultsEditor /> : <StyleList kind={kind} />}</div>
    </div>
  )
}

function StyleList({ kind }: { kind: StyleKind }) {
  const doc = useDoc()
  const apply = useDocument((s) => s.apply)
  const [open, setOpen] = useState<string | null>(null)
  const styles = doc.styles[kind] as { id: string; name: string }[]
  return (
    <div>
      <button
        onClick={() => {
          let id = ''
          apply((d) => {
            id = addStyle(d, kind, `New ${kind} style`)
          })
          setOpen(id)
        }}
      >
        Add {kind} style
      </button>
      <ul className="style-list">
        {styles.map((style, i) => (
          <StyleItem
            key={style.id}
            kind={kind}
            id={style.id}
            name={style.name}
            isDefault={i === 0}
            // what the elements that use it take once it is gone: the default, or the next style if it is the default
            fallback={styles.length > 1 ? styles[i === 0 ? 1 : 0]!.name : null}
            usage={styleUsage(doc, kind, style.id)}
            open={open === style.id}
            onToggle={() => setOpen(open === style.id ? null : style.id)}
          />
        ))}
      </ul>
    </div>
  )
}

function StyleItem({
  kind,
  id,
  name,
  isDefault,
  fallback,
  usage,
  open,
  onToggle,
}: {
  kind: StyleKind
  id: string
  name: string
  isDefault: boolean
  /** The style that takes this one's place when it is deleted; null for the only style, which cannot be. */
  fallback: string | null
  usage: number
  open: boolean
  onToggle: () => void
}) {
  const doc = useDoc()
  const apply = useDocument((s) => s.apply)
  const [confirming, setConfirming] = useState(false)
  const editStyle = (fn: (style: { name: string; look: object }) => void, gesture?: string) =>
    apply((d) => {
      const style = (d.styles[kind] as { id: string; name: string; look: object }[]).find((s) => s.id === id)
      if (style) fn(style)
    }, gesture)
  return (
    <li className="style-item" data-testid={`style-${name}`}>
      <div className="row">
        <button className="icon" aria-expanded={open} aria-label={`Edit ${name}`} onClick={onToggle}>
          {open ? '▾' : '▸'}
        </button>
        <TextField className="layer-name" aria-label="Style name" value={name} maxLength={200} onCommit={(v, g) => editStyle((s) => void (s.name = v), g)} />
        {isDefault && (
          <span className="muted" title="Elements with no style of their own use the first style">
            default
          </span>
        )}
        <span className="muted count" title="Elements using this style">
          {usage}
        </span>
        <button className="icon" aria-label={`Duplicate ${name}`} onClick={() => apply((d) => void duplicateStyle(d, kind, id))}>
          ⧉
        </button>
        {!confirming && fallback !== null && (
          <button className="icon" aria-label={`Delete ${name}`} onClick={() => setConfirming(true)}>
            ×
          </button>
        )}
      </div>
      {confirming && (
        <div className="row confirm">
          <span>
            {usage > 0 ? `${usage} elements use it and will use ${fallback} instead.` : 'Delete this style?'}
            {isDefault && ` ${fallback} becomes the default.`}
          </span>
          <button className="danger" onClick={() => apply((d) => deleteStyle(d, kind, id))}>
            Delete
          </button>
          <button onClick={() => setConfirming(false)}>Keep</button>
        </div>
      )}
      {open && <StyleLookEditor kind={kind} id={id} defaults={doc.defaults} onEdit={editStyle} />}
    </li>
  )
}

function StyleLookEditor({
  kind,
  id,
  defaults,
  onEdit,
}: {
  kind: StyleKind
  id: string
  defaults: { world: WorldLook; link: LinkLook; text: TextLook }
  onEdit: (fn: (style: { look: object }) => void, gesture?: string) => void
}) {
  const doc = useDoc()
  const patch = (p: object, g: string) => onEdit((s) => Object.assign(s.look, p), g)
  switch (kind) {
    case 'world': {
      const look = doc.styles.world.find((s) => s.id === id)?.look
      return look ? <WorldLookEditor look={look} inherited={defaults.world as ResolvedWorldLook} nullable onChange={patch} /> : null
    }
    case 'link': {
      const look = doc.styles.link.find((s) => s.id === id)?.look
      return look ? <LinkLookEditor look={look} inherited={defaults.link as ResolvedLinkLook} nullable onChange={patch} /> : null
    }
    case 'text': {
      const look = doc.styles.text.find((s) => s.id === id)?.look
      return look ? <TextLookEditor look={look} inherited={defaults.text as ResolvedTextLook} nullable onChange={patch} /> : null
    }
  }
}

function DefaultsEditor() {
  const doc = useDoc()
  const apply = useDocument((s) => s.apply)
  const patch = (section: keyof DocDraft['defaults']) => (p: object, g: string) => apply((d) => void Object.assign(d.defaults[section], p), g)
  const [section, setSection] = useState<'world' | 'link' | 'text'>('world')
  return (
    <div>
      <p className="muted hint">What every style builds on: a field a style leaves unset comes from here. No element uses these as they are; one with no style uses the first style.</p>
      <div className="row segmented">
        {(['world', 'link', 'text'] as const).map((s) => (
          <button key={s} className={section === s ? 'active' : ''} onClick={() => setSection(s)}>
            {s}
          </button>
        ))}
      </div>
      {section === 'world' && (
        <WorldLookEditor look={doc.defaults.world} inherited={doc.defaults.world as ResolvedWorldLook} nullable={false} onChange={patch('world')} />
      )}
      {section === 'link' && (
        <LinkLookEditor look={doc.defaults.link} inherited={doc.defaults.link as ResolvedLinkLook} nullable={false} onChange={patch('link')} />
      )}
      {section === 'text' && (
        <TextLookEditor look={doc.defaults.text} inherited={doc.defaults.text as ResolvedTextLook} nullable={false} onChange={patch('text')} />
      )}
    </div>
  )
}
