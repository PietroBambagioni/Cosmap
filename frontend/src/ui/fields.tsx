import { useId, useRef, useState, type InputHTMLAttributes, type ReactNode, type Ref } from 'react'
import { newId } from '../model/ids'

/** Edits made during one focus of a field share a gesture id, so they undo as one step. */
function useFocusGesture() {
  const gesture = useRef(newId('edit'))
  return { gesture, renew: () => (gesture.current = newId('edit')) }
}

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  value: string
  /** Called on every keystroke with a non-blank value (any value if `allowBlank`). */
  onCommit: (value: string, gesture: string) => void
  allowBlank?: boolean
  ref?: Ref<HTMLInputElement>
}

/** A text input bound to the document that tolerates being blank while typing. */
export function TextField({ value, onCommit, allowBlank = false, onFocus, onBlur, ...rest }: TextFieldProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const { gesture, renew } = useFocusGesture()
  return (
    <input
      {...rest}
      value={draft ?? value}
      onFocus={(e) => {
        renew()
        onFocus?.(e)
      }}
      onChange={(e) => {
        setDraft(e.target.value)
        if (allowBlank || e.target.value.trim()) onCommit(e.target.value, gesture.current)
      }}
      onBlur={(e) => {
        setDraft(null)
        onBlur?.(e)
      }}
    />
  )
}

interface NumberFieldProps {
  label: string
  value: number | null
  onCommit: (value: number | null, gesture: string) => void
  min?: number
  max?: number
  /** True if `min` itself is not allowed (e.g. a radius must be > 0). */
  exclusiveMin?: boolean
  step?: number
  /** Empty input commits null. */
  nullable?: boolean
  placeholder?: string
}

export function NumberField({ label, value, onCommit, min, max, exclusiveMin, step, nullable, placeholder }: NumberFieldProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const { gesture, renew } = useFocusGesture()
  const id = useId()
  const valid = (n: number) =>
    Number.isFinite(n) &&
    (min === undefined || (exclusiveMin ? n > min : n >= min)) &&
    (max === undefined || n <= max)
  const shown = draft ?? (value === null ? '' : String(Math.round(value * 1000) / 1000))
  return (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      <input
        id={id}
        type="number"
        step={step ?? 'any'}
        value={shown}
        placeholder={placeholder}
        aria-invalid={draft !== null && !(draft === '' ? nullable : valid(Number(draft)))}
        onFocus={renew}
        onChange={(e) => {
          const text = e.target.value
          setDraft(text)
          if (text === '' && nullable) onCommit(null, gesture.current)
          else if (text !== '' && valid(Number(text))) onCommit(Number(text), gesture.current)
        }}
        onBlur={() => setDraft(null)}
      />
    </label>
  )
}

interface TextAreaProps {
  label: string
  value: string
  onCommit: (value: string, gesture: string) => void
  rows?: number
  maxLength?: number
}

export function TextArea({ label, value, onCommit, rows = 6, maxLength }: TextAreaProps) {
  const { gesture, renew } = useFocusGesture()
  const id = useId()
  return (
    <label className="field field-block" htmlFor={id}>
      <span>{label}</span>
      <textarea
        id={id}
        rows={rows}
        value={value}
        maxLength={maxLength}
        onFocus={renew}
        onChange={(e) => onCommit(e.target.value, gesture.current)}
      />
    </label>
  )
}

/** `mixed` shows neither checked nor unchecked: for several elements that differ. */
export function Checkbox({ label, checked, mixed = false, onChange }: { label: string; checked: boolean; mixed?: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="field field-check">
      <input
        type="checkbox"
        checked={checked && !mixed}
        ref={(input) => {
          if (input) input.indeterminate = mixed
        }}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{label}</span>
    </label>
  )
}

interface SelectProps<T extends string> {
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
}

export function Select<T extends string>({ label, value, options, onChange }: SelectProps<T>) {
  const id = useId()
  return (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="panel-section">
      <h3>{title}</h3>
      {children}
    </section>
  )
}
