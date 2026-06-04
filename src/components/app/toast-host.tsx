import { create } from 'zustand'
import { useEffect, useState } from 'react'
import { CheckCircle2, AlertCircle, Info, XCircle, X } from 'lucide-react'
import { cn } from '@/lib/utils'

export type ToastTone = 'success' | 'info' | 'warning' | 'destructive'

export interface Toast {
  id: string
  tone: ToastTone
  message: string
  detail?: string
  createdAt: number
  ttl?: number
}

interface ToastBus {
  toasts: Toast[]
  push: (t: Omit<Toast, 'id' | 'createdAt'>) => void
  dismiss: (id: string) => void
}

export const useToastBus = create<ToastBus>((set) => ({
  toasts: [],
  push: (t) => {
    const id = Math.random().toString(36).slice(2)
    set((s) => ({ toasts: [...s.toasts, { ...t, id, createdAt: Date.now() }] }))
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
}))

export const toastBus = {
  push: (t: Omit<Toast, 'id' | 'createdAt'>) => useToastBus.getState().push(t),
}

const ICONS: Record<ToastTone, React.ReactNode> = {
  success: <CheckCircle2 className="h-4 w-4 text-success" />,
  info: <Info className="h-4 w-4 text-info" />,
  warning: <AlertCircle className="h-4 w-4 text-warning" />,
  destructive: <XCircle className="h-4 w-4 text-destructive" />,
}

export function ToastHost({ bus }: { bus: typeof toastBus }) {
  const { toasts, dismiss } = useToastBus()
  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm pb-safe pr-safe">
      {toasts.map((t) => (
        <ToastView key={t.id} toast={t} onDismiss={() => dismiss(t.id)} />
      ))}
    </div>
  )
}

function ToastView({ toast, onDismiss }: { toast: Toast; onDismiss: () => void }) {
  const [open, setOpen] = useState(true)
  useEffect(() => {
    const ms = toast.ttl ?? 4000
    const t = setTimeout(() => setOpen(false), ms)
    const t2 = setTimeout(onDismiss, ms + 300)
    return () => {
      clearTimeout(t)
      clearTimeout(t2)
    }
  }, [toast.ttl, onDismiss])
  return (
    <div
      className={cn(
        'rounded-md border border-border bg-card shadow-elegant p-3 flex items-start gap-2 text-sm',
        'transition-all',
        open ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2',
      )}
      role="status"
    >
      <div className="mt-0.5">{ICONS[toast.tone]}</div>
      <div className="flex-1 min-w-0">
        <div className="font-medium leading-tight">{toast.message}</div>
        {toast.detail && <div className="text-xs text-muted-foreground mt-1">{toast.detail}</div>}
      </div>
      <button
        onClick={onDismiss}
        aria-label="dismiss"
        className="text-muted-foreground hover:text-foreground"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}
