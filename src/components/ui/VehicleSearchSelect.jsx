import { useEffect, useMemo, useRef, useState } from 'react'

/**
 * Searchable single-select combobox styled to match the public-site form
 * inputs (border-neutral-200, red focus ring). Selecting a value is only
 * possible by picking one of `options` — free text typed by the user is
 * used purely to filter, never committed as the value.
 */
export default function VehicleSearchSelect({
  label,
  value,
  onChange,
  options,
  placeholder,
  disabledPlaceholder,
  disabled = false,
  loading = false,
  error,
}) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [focused, setFocused] = useState(0)
  const containerRef = useRef(null)
  const inputRef = useRef(null)
  const listRef = useRef(null)

  const filtered = useMemo(() => {
    if (!query) return options
    const q = query.toLowerCase()
    return options.filter((o) => o.label.toLowerCase().includes(q))
  }, [options, query])

  const selected = options.find((o) => o.value === value)

  useEffect(() => { setFocused(0) }, [query, open])
  useEffect(() => { if (!open) setQuery('') }, [open])

  useEffect(() => {
    const handler = (e) => {
      if (!containerRef.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  useEffect(() => {
    if (!open || !listRef.current) return
    const items = listRef.current.querySelectorAll('[data-item]')
    items[focused]?.scrollIntoView({ block: 'nearest' })
  }, [focused, open])

  const select = (optValue) => {
    onChange(optValue)
    setOpen(false)
  }

  const handleKeyDown = (e) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        setOpen(true)
      }
      return
    }
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        setFocused((i) => Math.min(i + 1, filtered.length - 1))
        break
      case 'ArrowUp':
        e.preventDefault()
        setFocused((i) => Math.max(i - 1, 0))
        break
      case 'Enter':
        e.preventDefault()
        if (filtered[focused]) select(filtered[focused].value)
        break
      case 'Escape':
        setOpen(false)
        inputRef.current?.blur()
        break
    }
  }

  const isDisabled = disabled || loading

  return (
    <div ref={containerRef} className="relative">
      {label && (
        <label className="block font-body text-[10px] uppercase tracking-widest text-neutral-400 mb-1.5">
          {label}
        </label>
      )}
      <div
        className={[
          'flex items-center gap-2 w-full bg-white border transition-colors duration-200',
          open ? 'border-b-red/60' : 'border-neutral-200',
          error ? '!border-b-red/60' : '',
          isDisabled ? 'opacity-50 cursor-not-allowed bg-neutral-50' : 'cursor-text',
        ].join(' ')}
        onClick={() => { if (!isDisabled) { setOpen(true); inputRef.current?.focus() } }}
      >
        <input
          ref={inputRef}
          value={open ? query : (selected?.label ?? '')}
          onChange={(e) => { setQuery(e.target.value); setOpen(true) }}
          onFocus={() => { if (!isDisabled) setOpen(true) }}
          onBlur={() => setOpen(false)}
          onKeyDown={handleKeyDown}
          placeholder={isDisabled && disabled ? disabledPlaceholder : (placeholder ?? 'Seleccionar...')}
          readOnly={isDisabled}
          disabled={isDisabled}
          className="flex-1 min-w-0 bg-transparent text-neutral-900 font-body text-sm px-3 py-2.5 outline-none placeholder:text-neutral-300 cursor-text disabled:cursor-not-allowed"
        />
        {loading ? (
          <svg className="w-3.5 h-3.5 mr-3 flex-shrink-0 animate-spin text-neutral-300" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v3a5 5 0 00-5 5H4z" />
          </svg>
        ) : (
          <svg
            className={`w-3.5 h-3.5 mr-3 flex-shrink-0 text-neutral-300 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
            fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        )}
      </div>

      {error && (
        <p className="font-body text-[10px] text-b-red mt-1">{error}</p>
      )}

      <div
        className="absolute z-50 top-full mt-1 w-full bg-white border border-neutral-200 overflow-hidden"
        style={{
          boxShadow: '0 8px 24px rgba(0,0,0,0.08)',
          transition: 'opacity 0.13s ease, transform 0.13s ease',
          opacity: open ? 1 : 0,
          transform: open ? 'translateY(0)' : 'translateY(-4px)',
          pointerEvents: open ? 'auto' : 'none',
        }}
      >
        <div ref={listRef} className="max-h-52 overflow-auto py-1">
          {filtered.length === 0 ? (
            <p className="px-3 py-2.5 font-body text-xs text-neutral-300">
              {query ? `Sin resultados para "${query}"` : 'Sin opciones'}
            </p>
          ) : (
            filtered.map((opt, idx) => (
              <button
                key={opt.value}
                data-item=""
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setFocused(idx)}
                onClick={() => select(opt.value)}
                className={[
                  'w-full text-left px-3 py-2 font-body text-sm transition-colors duration-100',
                  idx === focused ? 'bg-neutral-50' : 'bg-white',
                  opt.value === value ? 'font-semibold text-neutral-900' : 'text-neutral-600',
                ].join(' ')}
              >
                {opt.label}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
