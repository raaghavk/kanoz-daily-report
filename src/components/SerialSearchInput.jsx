import { Search } from 'lucide-react'

/**
 * Standalone search field for list screens.
 *
 * Keep this as a module-level component — never declare it inside another
 * component. Nested function components remount on every parent render and
 * close the iPhone keyboard (see PlantPlots.jsx history).
 */
export default function SerialSearchInput({
  value,
  onChange,
  placeholder = 'Search by serial no…',
  hint = 'Results ignore the date range while a serial is entered. Clear the box to filter by date again.',
  id = 'serial-search',
}) {
  const showHint = Boolean(String(value || '').trim())

  return (
    <div style={{ padding: '8px 20px 10px', background: '#fefae0', borderBottom: '1px solid #e5ddd0' }}>
      <div style={{ position: 'relative' }}>
        <Search
          size={16}
          style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#8a8d7a', pointerEvents: 'none' }}
        />
        <input
          id={id}
          type="search"
          inputMode="numeric"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-label="Search by serial number"
          placeholder={placeholder}
          value={value}
          onChange={e => onChange(e.target.value)}
          style={{
            width: '100%',
            paddingLeft: 36,
            paddingRight: 12,
            paddingTop: 10,
            paddingBottom: 10,
            borderRadius: 12,
            fontSize: 16,
            outline: 'none',
            background: '#fffdf5',
            border: '1.5px solid #e5ddd0',
            color: '#2c2c2c',
            boxSizing: 'border-box',
          }}
        />
      </div>
      {showHint && (
        <p style={{ fontSize: 11, color: '#8a8d7a', margin: '6px 2px 0', lineHeight: 1.4 }}>
          {hint}
        </p>
      )}
    </div>
  )
}
