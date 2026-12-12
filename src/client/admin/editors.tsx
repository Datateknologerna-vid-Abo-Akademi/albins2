import { useForm } from '@tanstack/react-form'
import { ArrowLeft } from 'lucide-react'
import { lazy, Suspense, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { categoryInputSchema, songInputSchema, type CategoryInput, type SongInput } from '@/shared/schemas'
import { Button, Input, Modal, Notice, Select, Textarea } from './ui'

export type Song = SongInput & { id: number }
export type Category = CategoryInput & { id: number }

const RichLyrics = lazy(() => import('./admin-lyrics-editor'))
const lyricsHelp = <>Använd <code>&lt;p&gt;</code> för varje vers och <code>&lt;br&gt;</code> för radbrytningar inom versen. Exempel: <code>&lt;p&gt;Första raden&lt;br&gt;Andra raden&lt;/p&gt;</code>.</>
const isBasicHtml = (value: string) => !value.replace(/<\/?(?:p|br|b|strong|i|em)\s*\/?>/gi, '').includes('<')

function LyricsField({ name, label, required, value, disabled, onChange, onBlur }: {
  name: string
  label: string
  required?: boolean
  value: string
  disabled: boolean
  onChange: (value: string) => void
  onBlur: () => void
}) {
  const id = useId()
  const [mode, setMode] = useState<'visual' | 'source'>(() => isBasicHtml(value) ? 'visual' : 'source')
  const supportsVisual = isBasicHtml(value)
  const source = mode === 'source' || !supportsVisual
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label id={`${id}-label`} htmlFor={source ? id : undefined} className="admin-label">{label}{required && <span aria-hidden="true"> *</span>}</label>
        <div role="group" aria-label={`${label}: redigeringsläge`} className="flex gap-1">
          <Button variant={source ? 'ghost' : 'outline'} size="sm" aria-pressed={!source} disabled={disabled || !supportsVisual} onClick={() => setMode('visual')}>Visuellt</Button>
          <Button variant={source ? 'outline' : 'ghost'} size="sm" aria-pressed={source} disabled={disabled} onClick={() => setMode('source')}>HTML</Button>
        </div>
      </div>
      <p id={`${id}-hint`} className="admin-hint wrap-anywhere">
        {source ? lyricsHelp : 'Tryck på Enter för en ny vers och Skift + Enter för en ny rad inom versen.'}
        {!supportsVisual && ' Texten har formatering som bara kan redigeras i HTML-läget.'}
      </p>
      {source ? (
        <Textarea id={id} name={name} required={required} aria-describedby={`${id}-hint`} rows={7} maxLength={80_000} value={value} onBlur={onBlur} onChange={(event) => onChange(event.target.value)} />
      ) : <Suspense fallback={<p role="status" className="admin-hint">Öppnar textredigeraren…</p>}>
        <RichLyrics id={id} labelId={`${id}-label`} hintId={`${id}-hint`} required={required} disabled={disabled} value={value} onBlur={onBlur} onChange={onChange} />
      </Suspense>}
    </div>
  )
}
const fieldLabels = {
  title: 'Titel', categoryId: 'Kategori', author: 'Författare', melody: 'Melodi', content: 'Sångtext',
  pageNumber: 'Sidnummer', negativePageNumber: 'Sidnummer från andra hållet', order: 'Sorteringsnummer', name: 'Namn',
} as const
const optionalText = (value: string) => value.trim() ? value : null
const optionalNumber = (value: string) => value.trim() ? Number(value) : null

type Issue = { path: readonly PropertyKey[]; code: string; maximum?: unknown }

function validationMessages(issues: readonly Issue[]) {
  return [...new Set(issues.map(({ path, code, maximum }) => {
    const [key] = path
    if (key === 'categoryId') return 'Välj en kategori.'
    const label = typeof key === 'string' && key in fieldLabels ? fieldLabels[key as keyof typeof fieldLabels] : 'Värdet'
    if (key === 'order' || key === 'pageNumber' || key === 'negativePageNumber') return `${label}: ange ett heltal eller lämna fältet tomt.`
    if (code === 'too_big') return `${label} får ha högst ${maximum} tecken.`
    if (code === 'too_small') return `Ange ${label.toLocaleLowerCase('sv')}.`
    return `Kontrollera fältet ${label.toLocaleLowerCase('sv')}.`
  }))]
}

function Field({ name, label, required, hint, children }: {
  name: string
  label: string
  required?: boolean
  hint?: ReactNode
  children: (props: { id: string; name: string; required?: boolean; 'aria-describedby'?: string }) => ReactNode
}) {
  const id = useId()
  return (
    <div className="admin-field">
      <label htmlFor={id} className="admin-label">{label}{required && <span aria-hidden="true"> *</span>}</label>
      {hint && <div id={`${id}-hint`} className="admin-hint wrap-anywhere">{hint}</div>}
      {children({ id, name, required, 'aria-describedby': hint ? `${id}-hint` : undefined })}
    </div>
  )
}

function EditorLayout({ title, busy, dirty, errors, onCancel, onSubmit, children, submitLabel }: {
  title: string
  busy: boolean
  dirty: boolean
  errors: string[]
  onCancel: () => void
  onSubmit: () => void
  children: ReactNode
  submitLabel: string
}) {
  const [discard, setDiscard] = useState(false)
  const titleId = useId()
  const errorRegion = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (errors.length > 0) errorRegion.current?.focus()
  }, [errors])
  const requestCancel = () => dirty ? setDiscard(true) : onCancel()

  return (
    <section className="max-w-3xl">
      <Button variant="ghost" size="sm" className="admin-back" onClick={requestCancel} disabled={busy}>
        <ArrowLeft aria-hidden="true" /> Tillbaka till listan
      </Button>
      <div className="admin-pagehead">
        <div>
          <h1 id={titleId} tabIndex={-1} className="admin-title wrap-anywhere">{title}</h1>
          <p className="admin-subtitle">Fält med * är obligatoriska.</p>
        </div>
      </div>
      <form aria-labelledby={titleId} method="post" className="admin-form" onSubmit={(event) => {
        event.preventDefault()
        if (!busy) onSubmit()
      }}>
        <div ref={errorRegion} tabIndex={-1} className="empty:hidden">
          {errors.length > 0 && <Notice error>
            {errors.length === 1 ? errors[0] : <ul className="list-disc ps-4">{errors.map((error) => <li key={error}>{error}</li>)}</ul>}
          </Notice>}
        </div>
        <fieldset disabled={busy} aria-labelledby={titleId} className="grid min-w-0 gap-4">{children}</fieldset>
        <div className="admin-form-actions">
          <Button variant="outline" disabled={busy} onClick={requestCancel}>Avbryt</Button>
          <Button type="submit" disabled={busy} aria-busy={busy || undefined}>{busy ? 'Sparar…' : submitLabel}</Button>
        </div>
      </form>
      {discard && <Modal title="Kasta ändringarna?" onClose={() => setDiscard(false)}
        actions={<>
          <Button autoFocus variant="outline" onClick={() => setDiscard(false)}>Fortsätt redigera</Button>
          <Button variant="danger" onClick={onCancel}>Kasta ändringarna</Button>
        </>}>
        <p>Ändringarna som du inte har sparat går förlorade.</p>
      </Modal>}
    </section>
  )
}

function useEditorErrors() {
  const [errors, setErrors] = useState<string[]>([])
  return { errors, showErrors: setErrors, clearErrors: () => setErrors([]) }
}

function songDraft(song: Song | null, categoryId: number | null) {
  return {
    title: song?.title ?? '',
    categoryId: String(song?.categoryId ?? categoryId ?? ''),
    author: song?.author ?? '',
    melody: song?.melody ?? '',
    content: song?.content ?? '',
    pageNumber: String(song?.pageNumber ?? ''),
    negativePageNumber: String(song?.negativePageNumber ?? ''),
    order: String(song?.order ?? ''),
  }
}

export function SongEditor({ song, categoryId, categories, onSave, onCancel }: {
  song: Song | null
  categoryId: number | null
  categories: Category[]
  onSave: (value: SongInput) => Promise<void>
  onCancel: () => void
}) {
  const { errors, showErrors, clearErrors } = useEditorErrors()
  const form = useForm({
    defaultValues: songDraft(song, categoryId),
    onSubmit: async ({ value }) => {
      const parsed = songInputSchema.safeParse({
        title: value.title,
        categoryId: Number(value.categoryId),
        author: optionalText(value.author),
        melody: optionalText(value.melody),
        content: optionalText(value.content),
        pageNumber: optionalNumber(value.pageNumber),
        negativePageNumber: optionalNumber(value.negativePageNumber),
        order: optionalNumber(value.order),
      })
      if (!parsed.success) return showErrors(validationMessages(parsed.error.issues))
      clearErrors()
      try {
        await onSave(parsed.data)
      } catch (error) {
        showErrors([error instanceof Error ? error.message : 'Sången kunde inte sparas. Försök igen.'])
      }
    },
  })

  function textField(name: 'title' | 'author' | 'melody' | 'pageNumber' | 'negativePageNumber' | 'order', number = false, hint?: string) {
    return <form.Field name={name}>{(field) => (
      <Field name={name} label={fieldLabels[name]} required={name === 'title'} hint={hint}>
        {(props) => <Input {...props} type={number ? 'number' : 'text'} step={number ? '1' : undefined} autoFocus={name === 'title'} maxLength={number ? undefined : 300} value={field.state.value} onBlur={field.handleBlur} onChange={(event) => field.handleChange(event.target.value)} />}
      </Field>
    )}</form.Field>
  }

  return (
    <form.Subscribe selector={(state) => [state.isSubmitting, !state.isDefaultValue] as const}>
      {([busy, dirty]) => <EditorLayout title={song ? `Redigera ${song.title}` : 'Ny sång'} busy={busy} dirty={dirty} errors={errors} onCancel={onCancel} onSubmit={() => void form.handleSubmit()} submitLabel={song ? 'Spara ändringar' : 'Skapa sång'}>
        <section className="admin-card">
          <h3 className="admin-card-title">Sång</h3>
          <div className="grid gap-4 sm:grid-cols-2">
          {textField('title')}
          <form.Field name="categoryId">{(field) => <Field name="categoryId" label={fieldLabels.categoryId} required>
            {(props) => <Select {...props} value={field.state.value} onBlur={field.handleBlur} onChange={(event) => field.handleChange(event.target.value)}>
              <option value="" disabled>Välj kategori</option>
              {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </Select>}
          </Field>}</form.Field>
          {textField('author')}
          {textField('melody')}
          </div>
          <div className="mt-4">
            <form.Field name="content">{(field) => <LyricsField name={field.name} label={fieldLabels.content} disabled={busy} value={field.state.value} onBlur={field.handleBlur} onChange={field.handleChange} />}</form.Field>
          </div>
        </section>
        <section className="admin-card">
          <h3 className="admin-card-title">Placering i sångboken</h3>
          <div className="grid gap-4 sm:grid-cols-3">
            {textField('pageNumber', true)}
            {textField('negativePageNumber', true)}
            {textField('order', true, 'Lägre nummer visas först.')}
          </div>
        </section>
      </EditorLayout>}
    </form.Subscribe>
  )
}

export function CategoryEditor({ category, songCount, onSave, onCancel }: {
  category: Category | null
  songCount: number
  onSave: (value: CategoryInput) => Promise<void>
  onCancel: () => void
}) {
  const { errors, showErrors, clearErrors } = useEditorErrors()
  const form = useForm({
    defaultValues: { name: category?.name ?? '', order: String(category?.order ?? '') },
    onSubmit: async ({ value }) => {
      const parsed = categoryInputSchema.safeParse({ name: value.name, order: optionalNumber(value.order) })
      if (!parsed.success) return showErrors(validationMessages(parsed.error.issues))
      clearErrors()
      try {
        await onSave(parsed.data)
      } catch (error) {
        showErrors([error instanceof Error ? error.message : 'Kategorin kunde inte sparas. Försök igen.'])
      }
    },
  })

  return (
    <form.Subscribe selector={(state) => [state.isSubmitting, !state.isDefaultValue] as const}>
      {([busy, dirty]) => <EditorLayout title={category ? `Redigera ${category.name}` : 'Ny kategori'} busy={busy} dirty={dirty} errors={errors} onCancel={onCancel} onSubmit={() => void form.handleSubmit()} submitLabel={category ? 'Spara ändringar' : 'Skapa kategori'}>
        <section className="admin-card">
          <h3 className="admin-card-title">Kategori</h3>
          <div className="grid gap-4">
            {songCount > 0 && <p className="admin-hint">{songCount} {songCount === 1 ? 'sång använder' : 'sånger använder'} den här kategorin.</p>}
            <form.Field name="name">{(field) => <Field name="name" label={fieldLabels.name} required>
              {(props) => <Input {...props} autoFocus maxLength={200} value={field.state.value} onBlur={field.handleBlur} onChange={(event) => field.handleChange(event.target.value)} />}
            </Field>}</form.Field>
            <form.Field name="order">{(field) => <Field name="order" label={fieldLabels.order} hint="Lägre nummer visas först. Lämna tomt om kategorin inte har en bestämd placering.">
              {(props) => <Input {...props} type="number" step="1" value={field.state.value} onBlur={field.handleBlur} onChange={(event) => field.handleChange(event.target.value)} />}
            </Field>}</form.Field>
          </div>
        </section>
      </EditorLayout>}
    </form.Subscribe>
  )
}
