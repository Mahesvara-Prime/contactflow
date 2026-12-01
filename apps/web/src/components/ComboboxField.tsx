import {
  type KeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'

type ComboboxFieldProps = {
  label: string
  value: string
  onChange: (value: string) => void
  options: string[]
  placeholder?: string
  required?: boolean
  hint?: string
}

const MAX_VISIBLE = 60

export function ComboboxField({
  label,
  value,
  onChange,
  options,
  placeholder,
  required,
  hint,
}: ComboboxFieldProps) {
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState(0)
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const filtered = useMemo(() => {
    const q = value.trim().toLowerCase()
    const list = !q
      ? options
      : options.filter((o) => o.toLowerCase().includes(q))
    return list.slice(0, MAX_VISIBLE)
  }, [value, options])

  useEffect(() => {
    setHighlight((h) =>
      filtered.length ? Math.min(h, filtered.length - 1) : 0,
    )
  }, [filtered.length])

  const close = useCallback(() => {
    setOpen(false)
    setHighlight(0)
  }, [])

  const pick = useCallback(
    (v: string) => {
      onChange(v)
      close()
    },
    [onChange, close],
  )

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setOpen(true)
      return
    }
    if (!open || filtered.length === 0) return

    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlight((i) => Math.min(i + 1, filtered.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlight((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter' && filtered[highlight]) {
      e.preventDefault()
      pick(filtered[highlight])
    } else if (e.key === 'Escape') {
      close()
    }
  }

  return (
    <div className="relative block">
      <span className="text-sm font-medium text-slate-700">{label}</span>
      <input
        required={required}
        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none ring-blue-500/20 placeholder:text-slate-400 focus:border-blue-500 focus:ring-4"
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          onChange(e.target.value)
          setOpen(true)
          setHighlight(0)
        }}
        onFocus={() => {
          if (blurTimer.current) clearTimeout(blurTimer.current)
          setOpen(true)
        }}
        onBlur={() => {
          blurTimer.current = setTimeout(close, 180)
        }}
        onKeyDown={onKeyDown}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
      />
      {hint ? (
        <p className="mt-1 text-xs text-slate-500">{hint}</p>
      ) : null}
      {open && filtered.length > 0 ? (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-20 mt-1 max-h-48 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
        >
          {filtered.map((opt, i) => (
            <li key={opt} role="option" aria-selected={i === highlight}>
              <button
                type="button"
                className={`flex w-full px-3 py-2 text-left text-sm hover:bg-slate-50 ${
                  i === highlight ? 'bg-blue-50 text-blue-900' : 'text-slate-800'
                }`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(opt)}
                onMouseEnter={() => setHighlight(i)}
              >
                {opt}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
