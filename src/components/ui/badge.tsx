import * as React from 'react'
import { cn } from '@/lib/utils'

type Tone = 'default' | 'success' | 'warning' | 'destructive' | 'info' | 'muted'

const toneMap: Record<Tone, string> = {
  default: 'bg-primary/10 text-primary ring-1 ring-inset ring-primary/20',
  success: 'bg-success/15 text-success ring-1 ring-inset ring-success/20',
  warning: 'bg-warning/15 text-warning ring-1 ring-inset ring-warning/20',
  destructive: 'bg-destructive/15 text-destructive ring-1 ring-inset ring-destructive/20',
  info: 'bg-info/15 text-info ring-1 ring-inset ring-info/20',
  muted: 'bg-muted text-muted-foreground ring-1 ring-inset ring-border',
}

export function Badge({
  className,
  tone = 'default',
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider',
        toneMap[tone],
        className,
      )}
      {...props}
    />
  )
}
