import { NumberField } from '../ui/fields'

interface Props {
  minZoom: number | null
  maxZoom: number | null
  onChange: (range: { minZoom: number | null; maxZoom: number | null }, gesture: string) => void
}

/** Semantic zoom range; keeps min <= max so the document stays valid. */
export function ZoomRangeFields({ minZoom, maxZoom, onChange }: Props) {
  return (
    <div className="row">
      <NumberField
        label="Min zoom"
        value={minZoom}
        nullable
        min={0}
        exclusiveMin
        max={maxZoom ?? undefined}
        placeholder="any"
        onCommit={(v, g) => onChange({ minZoom: v, maxZoom }, g)}
      />
      <NumberField
        label="Max zoom"
        value={maxZoom}
        nullable
        min={minZoom ?? 0}
        exclusiveMin={minZoom === null}
        placeholder="any"
        onCommit={(v, g) => onChange({ minZoom, maxZoom: v }, g)}
      />
    </div>
  )
}
