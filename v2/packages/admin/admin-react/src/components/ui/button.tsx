import { forwardRef } from 'react'
import type { ButtonHTMLAttributes } from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '../../lib/cn'

const buttonVariants = cva(
  'inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-md border text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        primary: 'border-transparent bg-primary text-on-primary hover:bg-primary-hover',
        secondary: 'border-line bg-surface-2 text-ink hover:border-line-strong',
        outline: 'border-line bg-transparent text-ink hover:bg-surface-2',
        ghost: 'border-transparent bg-transparent text-ink hover:bg-surface-2',
        destructive: 'border-transparent bg-danger-solid text-on-danger hover:bg-danger-hover',
        link: 'h-auto border-transparent bg-transparent p-0 text-accent underline-offset-4 hover:underline',
      },
      size: {
        sm: 'h-7 px-2.5 text-[12px]',
        md: 'h-8 px-3',
        lg: 'h-9 px-4 text-sm',
        icon: 'h-8 w-8 px-0',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  },
)

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  /** Render the child element instead of a button, keeping the styles. */
  asChild?: boolean
  /** Show a spinner and block input while an action is in flight. */
  loading?: boolean
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant, size, asChild = false, loading = false, disabled, children, type, ...props },
  ref,
) {
  const Comp = asChild ? Slot : 'button'
  const isDisabled = disabled === true || loading
  return (
    <Comp
      ref={ref}
      type={asChild ? undefined : (type ?? 'button')}
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={asChild ? undefined : isDisabled}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? (
        <>
          <span className="cj-spinner" aria-hidden="true" />
          <span className="sr-only">Working</span>
        </>
      ) : null}
      {children}
    </Comp>
  )
})

export { buttonVariants }
