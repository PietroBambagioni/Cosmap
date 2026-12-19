import { useState } from 'react'
import { addMetric, addRequirement, deleteMetric, deleteRequirement } from '../model/projectCommands'
import { useDoc, useDocument } from '../store/document'
import { NumberField, Section, TextField } from '../ui/fields'

/** Project-wide settings: the metrics links cost and the requirements they may need. */
export function ProjectPanel() {
  const doc = useDoc()
  const apply = useDocument((s) => s.apply)
  const [confirm, setConfirm] = useState<string | null>(null)
  const usesOfRequirement = (id: string) => doc.maps.flatMap((m) => m.elements).filter((e) => e.kind === 'link' && e.requires.includes(id)).length
  const usesOfMetric = (id: string) => doc.maps.flatMap((m) => m.elements).filter((e) => e.kind === 'link' && e.costs[id] !== undefined).length
  const confirmRow = (id: string, uses: number, onDelete: () => void) =>
    confirm === id ? (
      <div className="row confirm">
        <span>{uses > 0 ? `${uses} links use it; they will forget it.` : 'Delete it?'}</span>
        <button className="danger" onClick={onDelete}>
          Delete
        </button>
        <button onClick={() => setConfirm(null)}>Keep</button>
      </div>
    ) : null
  return (
    <div className="inspector">
      <Section title="Travel metrics">
        <p className="muted hint">What a journey along a link costs: time, danger, money… Each link can set its own value; a blank one uses the default.</p>
        {doc.metrics.map((m, i) => (
          <div key={m.id} className="metric" data-testid={`metric-${i}`}>
            <div className="row">
              <label className="field spacer">
                <span>Name</span>
                <TextField aria-label="Metric name" value={m.name} maxLength={200} onCommit={(v, g) => apply((d) => void (d.metrics[i]!.name = v), g)} />
              </label>
              <label className="field">
                <span>Unit</span>
                <TextField aria-label="Metric unit" value={m.unit} maxLength={32} allowBlank onCommit={(v, g) => apply((d) => void (d.metrics[i]!.unit = v), g)} />
              </label>
              <NumberField label="Default" value={m.default} min={0} onCommit={(v, g) => v !== null && apply((d) => void (d.metrics[i]!.default = v), g)} />
              <button className="icon align-end" aria-label={`Delete ${m.name}`} onClick={() => setConfirm(m.id)}>
                ×
              </button>
            </div>
            {confirmRow(m.id, usesOfMetric(m.id), () => apply((d) => deleteMetric(d, m.id)))}
          </div>
        ))}
        <button onClick={() => apply((d) => void addMetric(d))}>Add metric</button>
      </Section>
      <Section title="Requirements">
        <p className="muted hint">Keys, rites, passwords… A link that requires one is closed to travellers who lack it.</p>
        {doc.requirements.map((r, i) => (
          <div key={r.id}>
            <div className="row">
              <TextField
                className="spacer"
                aria-label="Requirement name"
                value={r.name}
                maxLength={200}
                onCommit={(v, g) => apply((d) => void (d.requirements[i]!.name = v), g)}
              />
              <button className="icon" aria-label={`Delete ${r.name}`} onClick={() => setConfirm(r.id)}>
                ×
              </button>
            </div>
            {confirmRow(r.id, usesOfRequirement(r.id), () => apply((d) => deleteRequirement(d, r.id)))}
          </div>
        ))}
        <button onClick={() => apply((d) => void addRequirement(d))}>Add requirement</button>
      </Section>
    </div>
  )
}
