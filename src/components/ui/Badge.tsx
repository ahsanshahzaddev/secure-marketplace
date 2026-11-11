import type { HTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

export type BadgeVariant = 'neutral' | 'info' | 'success' | 'warning' | 'danger'

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant
}

const variantClasses: Record<BadgeVariant, string> = {
  neutral: 'bg-slate-100 text-slate-800 border-slate-200',
  info: 'bg-sky-50 text-sky-900 border-sky-200',
  success: 'bg-emerald-50 text-emerald-900 border-emerald-200',
  warning: 'bg-amber-50 text-amber-900 border-amber-200',
  danger: 'bg-red-50 text-red-900 border-red-200',
}

export function Badge({ className, variant = 'neutral', ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        variantClasses[variant],
        className,
      )}
      {...props}
    />
  )
}

const STATUS_BADGE_MAP: Record<string, { label: string; variant: BadgeVariant }> = {
  PENDING: { label: 'Pending', variant: 'warning' },
  DRAFT: { label: 'Draft', variant: 'neutral' },
  SUBMITTED: { label: 'Submitted', variant: 'info' },
  UNDER_REVIEW: { label: 'Under Review', variant: 'info' },
  MORE_INFO_REQUIRED: { label: 'More Info Required', variant: 'warning' },
  VERIFIED: { label: 'Verified', variant: 'success' },
  APPROVED: { label: 'Approved', variant: 'success' },
  RESTORED: { label: 'Restored', variant: 'success' },
  ACTIVE: { label: 'Active', variant: 'success' },
  SOLD: { label: 'Sold', variant: 'neutral' },
  REJECTED: { label: 'Rejected', variant: 'danger' },
  SUSPENDED: { label: 'Suspended', variant: 'danger' },
  REMOVED: { label: 'Removed', variant: 'danger' },
  OPEN: { label: 'Open', variant: 'warning' },
  REVIEWING: { label: 'Reviewing', variant: 'info' },
  RESOLVED: { label: 'Resolved', variant: 'success' },
  DISMISSED: { label: 'Dismissed', variant: 'neutral' },
  WITHDRAWN: { label: 'Withdrawn', variant: 'neutral' },
}

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const mapped = STATUS_BADGE_MAP[status] ?? { label: status, variant: 'neutral' as const }
  return (
    <Badge variant={mapped.variant} className={className}>
      {mapped.label}
    </Badge>
  )
}
