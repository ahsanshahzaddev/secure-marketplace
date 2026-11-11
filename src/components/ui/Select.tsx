import { forwardRef, type SelectHTMLAttributes } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/cn'

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  hasError?: boolean
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, hasError, children, ...props }, ref) => {
    return (
      <div className="relative">
        <select
          ref={ref}
          aria-invalid={hasError || undefined}
          className={cn(
            'block w-full appearance-none rounded-lg border bg-white py-2 pr-9 pl-3 text-sm text-slate-900 transition-colors disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed',
            hasError
              ? 'border-red-600 focus:border-red-700'
              : 'border-slate-300 focus:border-[#0f4c81]',
            className,
          )}
          {...props}
        >
          {children}
        </select>
        <ChevronDown
          className="pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-slate-500"
          aria-hidden="true"
        />
      </div>
    )
  },
)
Select.displayName = 'Select'
