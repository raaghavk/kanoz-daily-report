import { useState, useCallback, useEffect, useRef, createContext, useContext } from 'react'
import { CheckCircle, AlertCircle, Info } from 'lucide-react'

const ToastContext = createContext()

// Mutable reference for backward compatibility with `import { showToast }`
const toastRef = { current: () => {} }

// eslint-disable-next-line react-refresh/only-export-components
export function showToast(message, type = 'success', options) {
  toastRef.current(message, type, options)
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast() {
  return useContext(ToastContext)
}

export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null)
  const timeoutRef = useRef(null)

  const show = useCallback((message, type = 'success', options = {}) => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
    setToast({
      message,
      type,
      onClick: typeof options.onClick === 'function' ? options.onClick : undefined,
    })
    const duration = options.duration ?? (options.onClick ? 8000 : 2500)
    timeoutRef.current = setTimeout(() => setToast(null), duration)
  }, [])

  // Keep mutable ref in sync with provider (via useEffect, not during render)
  useEffect(() => {
    toastRef.current = show
  }, [show])

  useEffect(() => () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
  }, [])

  const icons = {
    success: <CheckCircle size={18} />,
    error: <AlertCircle size={18} />,
    info: <Info size={18} />,
  }

  const bgColors = {
    success: '#2d6a4f',
    error: '#d32f2f',
    info: '#2563EB',
  }

  function dismissAndRun(action) {
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
    setToast(null)
    action?.()
  }

  return (
    <ToastContext.Provider value={{ showToast: show }}>
      {children}
      {toast && (
        <div role="alert" aria-live="polite" style={{ position: 'fixed', top: 16, left: '50%', transform: 'translateX(-50%)', zIndex: 999, width: 'calc(100% - 32px)', maxWidth: 420 }}>
          <div
            role={toast.onClick ? 'button' : undefined}
            tabIndex={toast.onClick ? 0 : undefined}
            onClick={toast.onClick ? () => dismissAndRun(toast.onClick) : undefined}
            onKeyDown={toast.onClick ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                dismissAndRun(toast.onClick)
              }
            } : undefined}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 16px',
              borderRadius: 14,
              boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
              background: bgColors[toast.type],
              color: 'white',
              cursor: toast.onClick ? 'pointer' : 'default',
            }}
          >
            {icons[toast.type]}
            <span style={{ fontSize: 14, fontWeight: 500 }}>{toast.message}</span>
          </div>
        </div>
      )}
    </ToastContext.Provider>
  )
}

// Default export kept for backward compatibility but no longer needed
export default function Toast() {
  return null
}
