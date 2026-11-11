import type { HTMLAttributes, LabelHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

export interface LabelProps extends LabelHTMLAttributes<HTMLLabelElement> {
  required?: boolean
}

export function Label({ className, required, children, ...props }: LabelProps) {
  return (
    <label
      className={cn('block text-sm font-medium text-slate-800', className)}
      {...props}
    >
      {children}
      {required ? (
        <span className="ml-1 text-red-700" aria-hidden="true">
          *
        </span>
      ) : null}
    </label>
  )
}

export interface FieldErrorProps extends HTMLAttributes<HTMLParagraphElement> {
  message?: string | null
}

export function FieldError({ message, className, ...props }: FieldErrorProps) {
  if (!message) return null
  return (
    <p
      role="alert"
      className={cn('mt-1.5 text-xs font-medium text-red-700', className)}
      {...props}
    >
      {message}
    </p>
  )
}
