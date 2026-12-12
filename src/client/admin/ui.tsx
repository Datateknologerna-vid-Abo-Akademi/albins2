import { cva, type VariantProps } from 'class-variance-authority'
import { clsx, type ClassValue } from 'clsx'
import { AlertCircle, Check } from 'lucide-react'
import { Slot, Tabs } from 'radix-ui'
import { useId, useLayoutEffect, useRef, type ComponentProps, type ReactNode } from 'react'
import { twMerge } from 'tailwind-merge'

export function cn(...values: ClassValue[]) {
  return twMerge(clsx(values))
}

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 rounded-md border text-sm font-semibold whitespace-nowrap [overflow-wrap:anywhere] transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 [&>svg]:size-4 [&>svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'border-transparent bg-accent text-white hover:bg-accent-strong',
        outline: 'border-line-strong bg-surface text-body hover:bg-[#f1f5f9] hover:text-ink',
        ghost: 'border-transparent bg-transparent text-accent-strong hover:bg-accent-soft hover:text-ink',
        danger: 'border-transparent bg-danger text-white hover:bg-danger-strong',
      },
      size: {
        sm: 'min-h-8 px-2.5 text-[0.8125rem] pointer-coarse:min-h-10',
        md: 'min-h-9 px-3 pointer-coarse:min-h-11',
        lg: 'min-h-10 px-3.5 pointer-coarse:min-h-12',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
)

export function Button({ asChild, variant, size, className, type = 'button', ...props }: ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'button'
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size }), className)} type={asChild ? undefined : type} {...props} />
}

const controlClass = 'admin-control'

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input data-slot="input" className={cn(controlClass, className)} {...props} />
}

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select data-slot="select" className={cn(controlClass, 'pe-8', className)} {...props} />
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea data-slot="textarea" className={cn(controlClass, 'block', className)} {...props} />
}

export function TabsList({ className, ...props }: ComponentProps<typeof Tabs.List>) {
  return <Tabs.List data-slot="tabs-list" className={cn('admin-nav', className)} {...props} />
}

export function TabsTrigger({ className, ...props }: ComponentProps<typeof Tabs.Trigger>) {
  return <Tabs.Trigger data-slot="tabs-trigger" className={cn('admin-nav-item', className)} {...props} />
}

export function Table({ className, ...props }: ComponentProps<'table'>) {
  return <table data-slot="table" className={cn('admin-table', className)} {...props} />
}

export function Notice({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return (
    <div role={error ? 'alert' : 'status'} className="admin-notice" data-tone={error ? 'error' : 'info'}>
      {error ? <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" /> : <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0" />}
      <div className="min-w-0 wrap-anywhere">{children}</div>
    </div>
  )
}

export function Modal({ title, children, actions, busy, onClose }: { title: string; children: ReactNode; actions?: ReactNode; busy?: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useLayoutEffect(() => {
    const node = dialog.current
    const invoker = document.activeElement instanceof HTMLElement ? document.activeElement : null
    node?.showModal()
    return () => {
      node?.close()
      // Chromium moves focus to the body when a modal <dialog> leaves the document,
      // so restore the invoker once removal has finished instead of on the next frame.
      window.setTimeout(() => {
        if (!invoker?.isConnected) return
        const active = document.activeElement
        const free = !active || active === document.body || !document.contains(active)
        if (free) invoker.focus()
      }, 0)
    }
  }, [])

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      className="albins-admin-modal admin-dialog"
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onClose()
      }}
    >
      <div className="admin-dialog-head">
        <h1 id={titleId} className="admin-dialog-title">{title}</h1>
      </div>
      <div className="admin-dialog-body">{children}</div>
      {actions && <div className="admin-dialog-actions">{actions}</div>}
    </dialog>
  )
}

export { Tabs }
