import { forwardRef, type InputHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label?: string
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(
  ({ className, label, id, ...props }, ref) => {
    return (
      <label
        htmlFor={id}
        className="inline-flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer select-none"
      >
        <input
          ref={ref}
          id={id}
          type="checkbox"
          className={cn(
            'h-4 w-4 rounded border-slate-300 text-[#0f4c81] accent-[#0f4c81] focus:ring-0 disabled:cursor-not-allowed disabled:opacity-50',
            className,
          )}
          {...props}
        />
        {label ? <span>{label}</span> : null}
      </label>
    )
  },
)
Checkbox.displayName = 'Checkbox'
