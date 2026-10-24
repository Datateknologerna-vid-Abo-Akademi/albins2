import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import type { Editor } from '@tiptap/react'
import {
  Bold,
  Check,
  ChevronDown,
  Code,
  CodeXml,
  Eye,
  Highlighter,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Palette,
  Quote,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignJustify,
  TextAlignStart,
  Underline,
  Undo2,
} from 'lucide-react'
import {
  Button,
  Checkbox,
  cn,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  FormField,
  Input,
  Skeleton,
} from '@albins/admin-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  CONTENT_ALIGNMENTS,
  CONTENT_COLORS,
  CONTENT_FONTS,
  CONTENT_HIGHLIGHTS,
  CONTENT_SIZES,
  HEADING_LEVELS,
  labelForCssValue,
} from './content-styles'
import './editor.css'
import { createEditorExtensions } from './extensions'

export interface RichTextEditorProps {
  id: string
  value: string
  onChange: (html: string) => void
  disabled?: boolean
  invalid?: boolean
  describedBy?: string
  placeholder?: string
  testId?: string
}

interface ToolbarSnapshot {
  bold: boolean
  italic: boolean
  underline: boolean
  strike: boolean
  code: boolean
  block:
    | 'paragraph'
    | 'h1'
    | 'h2'
    | 'h3'
    | 'h4'
    | 'codeBlock'
  alignment: 'left' | 'center' | 'right' | 'justify'
  color: string | null
  background: string | null
  font: string | null
  size: string | null
  link: boolean
  canUndo: boolean
  canRedo: boolean
  words: number
  characters: number
}

function blockLabel(block: ToolbarSnapshot['block']): string {
  if (block === 'paragraph') return 'Paragraph'
  if (block === 'codeBlock') return 'Code block'
  return `Heading ${block.slice(1)}`
}

function wordsIn(text: string): number {
  const trimmed = text.trim()
  return trimmed === '' ? 0 : trimmed.split(/\s+/).length
}

function normalizeLink(input: string): string | null {
  const value = input.trim()
  if (value === '') return null
  if (/^(https?:|mailto:|tel:)/i.test(value)) return value
  if (value.startsWith('/') || value.startsWith('#')) return value
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(value)) return `https://${value}`
  return null
}

function normalizeImage(input: string): string | null {
  const value = input.trim()
  if (value === '') return null
  if (/^https?:\/\//i.test(value)) return value
  if (value.startsWith('/')) return value
  return null
}

function ToolbarButton({
  label,
  active = false,
  disabled = false,
  onClick,
  children,
}: {
  label: string
  active?: boolean
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-label={label}
      title={label}
      aria-pressed={active || undefined}
      disabled={disabled}
      onMouseDown={(event) => {
        // Keep the editor selection when a toolbar button is pressed.
        event.preventDefault()
      }}
      onClick={onClick}
      className={cn(
        'h-7 w-7 px-0 text-muted',
        active && 'bg-primary-soft text-accent hover:bg-primary-soft',
      )}
    >
      {children}
    </Button>
  )
}

function MenuTrigger({ label, children }: { label: string; children: ReactNode }) {
  return (
    <DropdownMenuTrigger asChild>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-7 gap-1 px-2 text-[12px] text-ink"
        aria-label={label}
        title={label}
      >
        {children}
        <ChevronDown aria-hidden="true" className="size-3 text-muted" />
      </Button>
    </DropdownMenuTrigger>
  )
}

function Separator() {
  return <span aria-hidden="true" className="mx-0.5 h-4 w-px shrink-0 bg-line" />
}

function RichTextToolbar({
  editor,
  snapshot,
  disabled,
  onOpenLink,
  onOpenImage,
  onOpenPreview,
}: {
  editor: Editor
  snapshot: ToolbarSnapshot
  disabled: boolean
  onOpenLink: () => void
  onOpenImage: () => void
  onOpenPreview: () => void
}) {
  const chain = () => editor.chain().focus()
  const colorLabel = labelForCssValue(CONTENT_COLORS, snapshot.color)
  const highlightLabel = labelForCssValue(CONTENT_HIGHLIGHTS, snapshot.background)
  const fontLabel = labelForCssValue(CONTENT_FONTS, snapshot.font) ?? 'Font'
  const sizeLabel = labelForCssValue(CONTENT_SIZES, snapshot.size) ?? 'Size'
  const iconClass = 'size-3.5'

  const setBlock = (block: ToolbarSnapshot['block']) => {
    if (block === 'paragraph') {
      chain().setParagraph().run()
    } else if (block === 'codeBlock') {
      chain().toggleCodeBlock().run()
    } else {
      chain().setHeading({ level: Number(block.slice(1)) as 1 | 2 | 3 | 4 }).run()
    }
  }

  const restoreEditorFocus = (event: Event) => {
    event.preventDefault()
    editor.commands.focus()
  }

  const alignButtons = [
    { id: 'left', label: 'Align left', icon: TextAlignStart },
    { id: 'center', label: 'Align center', icon: TextAlignCenter },
    { id: 'right', label: 'Align right', icon: TextAlignEnd },
    { id: 'justify', label: 'Justify', icon: TextAlignJustify },
  ] as const

  return (
    <div
      role="toolbar"
      aria-label="Rich text formatting"
      aria-disabled={disabled || undefined}
      className="cj-editor-toolbar"
    >
      <ToolbarButton label="Undo" disabled={disabled || !snapshot.canUndo} onClick={() => chain().undo().run()}>
        <Undo2 aria-hidden="true" className={iconClass} />
      </ToolbarButton>
      <ToolbarButton label="Redo" disabled={disabled || !snapshot.canRedo} onClick={() => chain().redo().run()}>
        <Redo2 aria-hidden="true" className={iconClass} />
      </ToolbarButton>

      <Separator />

      <DropdownMenu>
        <MenuTrigger label="Text style">{blockLabel(snapshot.block)}</MenuTrigger>
        <DropdownMenuContent align="start" className="w-44" onCloseAutoFocus={restoreEditorFocus}>
          <DropdownMenuItem onSelect={() => setBlock('paragraph')}>
            <span className="flex-1">Paragraph</span>
            {snapshot.block === 'paragraph' ? <Check className={cn(iconClass, 'text-accent')} /> : null}
          </DropdownMenuItem>
          {HEADING_LEVELS.map((level) => {
            const key = `h${level}` as ToolbarSnapshot['block']
            return (
              <DropdownMenuItem key={level} onSelect={() => setBlock(key)}>
                <span className={cn('flex-1', level === 1 && 'font-semibold')}>
                  Heading {level}
                </span>
                {snapshot.block === key ? <Check className={cn(iconClass, 'text-accent')} /> : null}
              </DropdownMenuItem>
            )
          })}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setBlock('codeBlock')}>
            <span className="flex-1">Code block</span>
            {snapshot.block === 'codeBlock' ? <Check className={cn(iconClass, 'text-accent')} /> : null}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ToolbarButton label="Bold (Ctrl+B)" active={snapshot.bold} disabled={disabled} onClick={() => chain().toggleBold().run()}>
        <Bold aria-hidden="true" className={iconClass} />
      </ToolbarButton>
      <ToolbarButton label="Italic (Ctrl+I)" active={snapshot.italic} disabled={disabled} onClick={() => chain().toggleItalic().run()}>
        <Italic aria-hidden="true" className={iconClass} />
      </ToolbarButton>
      <ToolbarButton label="Underline (Ctrl+U)" active={snapshot.underline} disabled={disabled} onClick={() => chain().toggleUnderline().run()}>
        <Underline aria-hidden="true" className={iconClass} />
      </ToolbarButton>
      <ToolbarButton label="Strikethrough" active={snapshot.strike} disabled={disabled} onClick={() => chain().toggleStrike().run()}>
        <Strikethrough aria-hidden="true" className={iconClass} />
      </ToolbarButton>
      <ToolbarButton label="Inline code" active={snapshot.code} disabled={disabled} onClick={() => chain().toggleCode().run()}>
        <Code aria-hidden="true" className={iconClass} />
      </ToolbarButton>
      <ToolbarButton
        label="Clear formatting"
        disabled={disabled}
        onClick={() => chain().unsetAllMarks().clearNodes().run()}
      >
        <RemoveFormatting aria-hidden="true" className={iconClass} />
      </ToolbarButton>

      <Separator />

      <DropdownMenu>
        <MenuTrigger label="Font family">{fontLabel}</MenuTrigger>
        <DropdownMenuContent align="start" className="w-44" onCloseAutoFocus={restoreEditorFocus}>
          <DropdownMenuItem onSelect={() => chain().unsetFontFamily().run()}>
            <span className="flex-1">Default</span>
            {snapshot.font === null ? <Check className={cn(iconClass, 'text-accent')} /> : null}
          </DropdownMenuItem>
          {CONTENT_FONTS.map((font) => (
            <DropdownMenuItem key={font.id} onSelect={() => chain().setFontFamily(font.cssValue).run()}>
              <span className="flex-1" style={{ fontFamily: font.cssValue }}>
                {font.label}
              </span>
              {snapshot.font === font.cssValue ? <Check className={cn(iconClass, 'text-accent')} /> : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <MenuTrigger label="Font size">{sizeLabel}</MenuTrigger>
        <DropdownMenuContent align="start" className="w-40" onCloseAutoFocus={restoreEditorFocus}>
          <DropdownMenuItem onSelect={() => chain().unsetFontSize().run()}>
            <span className="flex-1">Default</span>
            {snapshot.size === null ? <Check className={cn(iconClass, 'text-accent')} /> : null}
          </DropdownMenuItem>
          {CONTENT_SIZES.map((size) => (
            <DropdownMenuItem key={size.id} onSelect={() => chain().setFontSize(size.cssValue).run()}>
              <span className="flex-1" style={{ fontSize: size.cssValue }}>
                {size.label}
              </span>
              {snapshot.size === size.cssValue ? <Check className={cn(iconClass, 'text-accent')} /> : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <MenuTrigger label="Text color">
          <Palette aria-hidden="true" className={cn(iconClass, 'text-muted')} />
          <span className="hidden xl:inline">{colorLabel ?? 'Color'}</span>
        </MenuTrigger>
        <DropdownMenuContent align="start" className="w-44" onCloseAutoFocus={restoreEditorFocus}>
          <DropdownMenuItem onSelect={() => chain().unsetColor().run()}>
            <span className="cj-editor-swatch bg-transparent" aria-hidden="true" />
            <span className="flex-1">Default</span>
            {snapshot.color === null ? <Check className={cn(iconClass, 'text-accent')} /> : null}
          </DropdownMenuItem>
          {CONTENT_COLORS.map((color) => (
            <DropdownMenuItem key={color.id} onSelect={() => chain().setColor(color.cssValue).run()}>
              <span className="cj-editor-swatch" style={{ background: color.cssValue }} aria-hidden="true" />
              <span className="flex-1">{color.label}</span>
              {snapshot.color === color.cssValue ? <Check className={cn(iconClass, 'text-accent')} /> : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <MenuTrigger label="Highlight color">
          <Highlighter aria-hidden="true" className={cn(iconClass, 'text-muted')} />
          <span className="hidden xl:inline">{highlightLabel ?? 'Highlight'}</span>
        </MenuTrigger>
        <DropdownMenuContent align="start" className="w-44" onCloseAutoFocus={restoreEditorFocus}>
          <DropdownMenuItem onSelect={() => chain().unsetBackgroundColor().run()}>
            <span className="cj-editor-swatch bg-transparent" aria-hidden="true" />
            <span className="flex-1">No highlight</span>
            {snapshot.background === null ? <Check className={cn(iconClass, 'text-accent')} /> : null}
          </DropdownMenuItem>
          {CONTENT_HIGHLIGHTS.map((color) => (
            <DropdownMenuItem key={color.id} onSelect={() => chain().setBackgroundColor(color.cssValue).run()}>
              <span className="cj-editor-swatch" style={{ background: color.cssValue }} aria-hidden="true" />
              <span className="flex-1">{color.label}</span>
              {snapshot.background === color.cssValue ? <Check className={cn(iconClass, 'text-accent')} /> : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <Separator />

      {alignButtons.map((alignment) => {
        const Icon = alignment.icon
        return (
          <ToolbarButton
            key={alignment.id}
            label={alignment.label}
            active={snapshot.alignment === alignment.id}
            disabled={disabled}
            onClick={() => chain().setTextAlign(alignment.id).run()}
          >
            <Icon aria-hidden="true" className={iconClass} />
          </ToolbarButton>
        )
      })}

      <Separator />

      <ToolbarButton label="Bullet list" disabled={disabled} onClick={() => chain().toggleBulletList().run()}>
        <List aria-hidden="true" className={iconClass} />
      </ToolbarButton>
      <ToolbarButton label="Numbered list" disabled={disabled} onClick={() => chain().toggleOrderedList().run()}>
        <ListOrdered aria-hidden="true" className={iconClass} />
      </ToolbarButton>
      <ToolbarButton label="Quote" disabled={disabled} onClick={() => chain().toggleBlockquote().run()}>
        <Quote aria-hidden="true" className={iconClass} />
      </ToolbarButton>
      <ToolbarButton label="Code block" disabled={disabled} onClick={() => chain().toggleCodeBlock().run()}>
        <CodeXml aria-hidden="true" className={iconClass} />
      </ToolbarButton>
      <ToolbarButton label="Horizontal rule" disabled={disabled} onClick={() => chain().setHorizontalRule().run()}>
        <Minus aria-hidden="true" className={iconClass} />
      </ToolbarButton>

      <Separator />

      <ToolbarButton label={snapshot.link ? 'Edit link' : 'Insert link'} active={snapshot.link} disabled={disabled} onClick={onOpenLink}>
        <Link2 aria-hidden="true" className={iconClass} />
      </ToolbarButton>
      <ToolbarButton label="Insert image from URL" disabled={disabled} onClick={onOpenImage}>
        <ImageIcon aria-hidden="true" className={iconClass} />
      </ToolbarButton>
      <ToolbarButton label="Preview content" disabled={disabled} onClick={onOpenPreview}>
        <Eye aria-hidden="true" className={iconClass} />
      </ToolbarButton>
    </div>
  )
}

function LinkDialog({ editor, open, onOpenChange }: { editor: Editor; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [href, setHref] = useState('')
  const [newTab, setNewTab] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const editing = editor.isActive('link')

  useEffect(() => {
    if (!open) return
    const attrs = editor.getAttributes('link')
    setHref(typeof attrs.href === 'string' ? attrs.href : '')
    setNewTab(attrs.target === '_blank')
    setError(null)
  }, [open, editor])

  const apply = () => {
    const normalized = normalizeLink(href)
    if (normalized === null) {
      setError('Enter an http(s), mailto, tel or site-relative URL.')
      return
    }
    const attributes = {
      href: normalized,
      target: newTab ? '_blank' : null,
      rel: newTab ? 'noopener noreferrer' : null,
    }
    if (editor.state.selection.empty && !editing) {
      editor
        .chain()
        .focus()
        .insertContent({ type: 'text', text: normalized, marks: [{ type: 'link', attrs: attributes }] })
        .run()
    } else {
      editor.chain().focus().extendMarkRange('link').setLink(attributes).run()
    }
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-sm"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          editor.commands.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit link' : 'Insert link'}</DialogTitle>
          <DialogDescription>
            Links use the page URL you enter. Select text first to turn it into a link.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-3">
          <FormField id="rte-link-url" label="URL" error={error ?? undefined}>
            <Input
              id="rte-link-url"
              autoFocus
              value={href}
              placeholder="https://example.com or /about"
              onChange={(event) => {
                setHref(event.target.value)
                setError(null)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  apply()
                }
              }}
            />
          </FormField>
          <label className="flex items-center gap-2 text-[13px] text-ink">
            <Checkbox checked={newTab} onChange={(event) => setNewTab(event.target.checked)} />
            Open in a new tab
          </label>
        </DialogBody>
        <DialogFooter>
          {editing ? (
            <Button
              type="button"
              variant="ghost"
              className="mr-auto text-danger"
              onClick={() => {
                editor.chain().focus().extendMarkRange('link').unsetLink().run()
                onOpenChange(false)
              }}
            >
              Remove link
            </Button>
          ) : null}
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={apply}>
            Apply
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ImageDialog({ editor, open, onOpenChange }: { editor: Editor; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [src, setSrc] = useState('')
  const [alt, setAlt] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setSrc('')
    setAlt('')
    setError(null)
  }, [open])

  const apply = () => {
    const normalized = normalizeImage(src)
    if (normalized === null) {
      setError('Enter an http(s) image URL or a site-relative path.')
      return
    }
    editor.chain().focus().setImage({ src: normalized, alt: alt.trim() }).run()
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-sm"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          editor.commands.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle>Insert image</DialogTitle>
          <DialogDescription>Images are referenced by URL. Uploads are not part of this slice.</DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-3">
          <FormField id="rte-image-src" label="Image URL" error={error ?? undefined}>
            <Input
              id="rte-image-src"
              autoFocus
              value={src}
              placeholder="https://example.com/photo.jpg"
              onChange={(event) => {
                setSrc(event.target.value)
                setError(null)
              }}
            />
          </FormField>
          <FormField id="rte-image-alt" label="Alt text" help="Describe the image for screen readers.">
            <Input id="rte-image-alt" value={alt} onChange={(event) => setAlt(event.target.value)} />
          </FormField>
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={apply}>
            Insert image
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ReadOnlyContent({ html }: { html: string }) {
  const extensions = useMemo(() => createEditorExtensions(), [])
  const editor = useEditor(
    {
      extensions,
      content: html,
      editable: false,
      editorProps: { attributes: { class: 'cj-prose' } },
    },
    [html, extensions],
  )
  if (!editor || editor.isDestroyed) return <Skeleton className="h-32 w-full" />
  return <EditorContent editor={editor} />
}

function PreviewDialog({ open, onOpenChange, html }: { open: boolean; onOpenChange: (open: boolean) => void; html: string }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Content preview</DialogTitle>
          <DialogDescription>
            Admin preview. The public site renders this content separately with its own layout.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="cj-editor-preview">
          {open ? <ReadOnlyContent html={html} /> : null}
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Rich text editor, loaded as a lazy chunk from the field renderer.
 *
 * Saved content contains only semantic `var(--cj-content-...)` style values and
 * plain structural HTML; the backend sanitizer allowlist is documented in
 * content-styles.ts.
 */
export default function RichTextEditor({
  id,
  value,
  onChange,
  disabled = false,
  invalid = false,
  describedBy,
  placeholder,
  testId,
}: RichTextEditorProps) {
  const extensions = useMemo(() => createEditorExtensions({ placeholder }), [placeholder])
  // setContent with emitUpdate false still reaches Tiptap's React onUpdate in
  // v3, so suppress the one update produced while syncing an external value.
  const suppressUpdateRef = useRef(false)
  const editor = useEditor(
    {
      extensions,
      content: value,
      editable: !disabled,
      editorProps: {
        attributes: {
          id,
          class: 'cj-prose cj-editor-surface',
          role: 'textbox',
          'aria-multiline': 'true',
          'aria-labelledby': `${id}-label`,
          'aria-invalid': invalid ? 'true' : 'false',
        },
      },
      onUpdate: ({ editor: current }) => {
        if (suppressUpdateRef.current) return
        onChange(current.isEmpty ? '' : current.getHTML())
      },
    },
    [],
  )

  const [linkOpen, setLinkOpen] = useState(false)
  const [imageOpen, setImageOpen] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)

  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    const current = editor.isEmpty ? '' : editor.getHTML()
    if ((value ?? '') !== current) {
      suppressUpdateRef.current = true
      editor.commands.setContent(value ?? '', { emitUpdate: false })
      queueMicrotask(() => {
        suppressUpdateRef.current = false
      })
    }
  }, [editor, value])

  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    editor.setEditable(!disabled)
  }, [editor, disabled])

  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    const dom = editor.view.dom
    dom.setAttribute('aria-invalid', invalid ? 'true' : 'false')
    if (describedBy === undefined || describedBy === '') dom.removeAttribute('aria-describedby')
    else dom.setAttribute('aria-describedby', describedBy)
  }, [editor, invalid, describedBy])

  const snapshot = useEditorState({
    editor: editor ?? null,
    selector: () => {
      if (!editor || editor.isDestroyed) {
        return {
          bold: false,
          italic: false,
          underline: false,
          strike: false,
          code: false,
          block: 'paragraph' as const,
          alignment: 'left' as const,
          color: null,
          background: null,
          font: null,
          size: null,
          link: false,
          canUndo: false,
          canRedo: false,
          words: 0,
          characters: 0,
        }
      }
      const text = editor.getText()
      const alignment =
        CONTENT_ALIGNMENTS.find((entry) => editor.isActive({ textAlign: entry.id }))?.id ?? 'left'
      const block =
        editor.isActive('codeBlock') === true
          ? 'codeBlock'
          : HEADING_LEVELS.map((level) => `h${level}` as const).find((key) =>
                editor.isActive('heading', { level: Number(key.slice(1)) }),
              ) ?? 'paragraph'
      const attributes = editor.getAttributes('textStyle')
      return {
        bold: editor.isActive('bold'),
        italic: editor.isActive('italic'),
        underline: editor.isActive('underline'),
        strike: editor.isActive('strike'),
        code: editor.isActive('code'),
        block: block as ToolbarSnapshot['block'],
        alignment,
        color: typeof attributes.color === 'string' ? attributes.color : null,
        background: typeof attributes.backgroundColor === 'string' ? attributes.backgroundColor : null,
        font: typeof attributes.fontFamily === 'string' ? attributes.fontFamily : null,
        size: typeof attributes.fontSize === 'string' ? attributes.fontSize : null,
        link: editor.isActive('link'),
        canUndo: editor.can().undo(),
        canRedo: editor.can().redo(),
        words: wordsIn(text),
        characters: text.length,
      }
    },
  })

  if (!editor || editor.isDestroyed) {
    return (
      <div className="cj-editor" data-testid={testId}>
        <div className="cj-editor-surface">
          <Skeleton className="h-52 w-full" />
        </div>
      </div>
    )
  }

  return (
    <div className="cj-editor" data-testid={testId} data-invalid={invalid ? 'true' : 'false'}>
      <RichTextToolbar
        editor={editor}
        snapshot={snapshot}
        disabled={disabled}
        onOpenLink={() => setLinkOpen(true)}
        onOpenImage={() => setImageOpen(true)}
        onOpenPreview={() => setPreviewOpen(true)}
      />
      <EditorContent editor={editor} className="min-w-0" />
      <div className="cj-editor-footer">
        <span>
          {snapshot.words} {snapshot.words === 1 ? 'word' : 'words'} · {snapshot.characters}{' '}
          {snapshot.characters === 1 ? 'character' : 'characters'}
        </span>
        <span>HTML is sanitized by the server</span>
      </div>

      <LinkDialog editor={editor} open={linkOpen} onOpenChange={setLinkOpen} />
      <ImageDialog editor={editor} open={imageOpen} onOpenChange={setImageOpen} />
      <PreviewDialog
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        html={editor.isDestroyed ? '' : editor.getHTML()}
      />
    </div>
  )
}
