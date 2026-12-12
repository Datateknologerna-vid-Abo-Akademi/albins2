import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Bold, CornerDownLeft, Italic, Pilcrow } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, Notice } from './ui'

const tags = ['p', 'br', 'b', 'strong', 'i', 'em']
const extensions = [StarterKit.configure({
  blockquote: false, bulletList: false, code: false, codeBlock: false, dropcursor: false,
  gapcursor: false, heading: false, horizontalRule: false, link: false, listItem: false,
  listKeymap: false, orderedList: false, strike: false, underline: false,
})]
type Clean = (value: string) => string

type EditorProps = {
  id: string
  labelId: string
  hintId: string
  required?: boolean
  disabled: boolean
  value: string
  onChange: (value: string) => void
  onBlur: () => void
}

async function getCleaner(): Promise<Clean> {
  const scratch = document.createElement('div') as HTMLDivElement & { setHTML?: (value: string, options: { sanitizer: { elements: string[]; attributes: string[] } }) => void }
  if (typeof scratch.setHTML === 'function') {
    return (value) => {
      scratch.setHTML?.(value, { sanitizer: { elements: tags, attributes: [] } })
      return scratch.innerHTML
    }
  }
  const { sanitizeVisualFallback } = await import('./admin-lyrics-sanitize')
  return (value) => sanitizeVisualFallback(value, tags)
}

function VisualEditor({ id, labelId, hintId, required, disabled, value, onChange, onBlur, clean }: EditorProps & { clean: Clean }) {
  const [initialContent] = useState(() => clean(value))
  const editor = useEditor({
    immediatelyRender: false,
    extensions,
    content: initialContent,
    editable: !disabled,
    editorProps: {
      attributes: {
        id, role: 'textbox', 'aria-multiline': 'true', 'aria-labelledby': labelId, 'aria-describedby': hintId,
        'aria-required': required ? 'true' : 'false', class: 'albins-admin-rich-content',
      },
      transformPastedHTML: clean,
    },
    onBlur,
    onUpdate: ({ editor }) => onChange(editor.isEmpty ? '' : editor.getHTML()),
  })
  useEffect(() => { editor?.setEditable(!disabled, false) }, [editor, disabled])
  const active = useEditorState({ editor, selector: ({ editor }) => ({ bold: editor?.isActive('bold'), italic: editor?.isActive('italic') }) })

  return (
    <div className="min-w-0 rounded-md border border-[#8494a6] bg-white">
      <div role="group" aria-label="Formatera text" className="flex flex-wrap gap-1 border-b border-[#bdcbd9] bg-[#eef4fa] p-1.5">
        <Button variant="ghost" disabled={!editor || disabled} className="aria-pressed:bg-[#dae7f6]" aria-pressed={active?.bold === true} onClick={() => editor?.chain().focus().toggleBold().run()}><Bold aria-hidden="true" /> Fet</Button>
        <Button variant="ghost" disabled={!editor || disabled} className="aria-pressed:bg-[#dae7f6]" aria-pressed={active?.italic === true} onClick={() => editor?.chain().focus().toggleItalic().run()}><Italic aria-hidden="true" /> Kursiv</Button>
        <Button variant="ghost" disabled={!editor || disabled} onClick={() => editor?.chain().focus().splitBlock().run()}><Pilcrow aria-hidden="true" /> Ny vers</Button>
        <Button variant="ghost" disabled={!editor || disabled} onClick={() => editor?.chain().focus().setHardBreak().run()}><CornerDownLeft aria-hidden="true" /> Ny rad</Button>
      </div>
      <EditorContent editor={editor} />
    </div>
  )
}

export default function RichLyrics(props: EditorProps) {
  const [clean, setClean] = useState<Clean | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    void getCleaner().then((sanitize) => {
      if (active) setClean(() => sanitize)
    }).catch(() => {
      if (active) setFailed(true)
    })
    return () => { active = false }
  }, [])
  if (failed) return <Notice error>Det visuella läget kunde inte öppnas. Växla till HTML för att redigera texten.</Notice>
  if (!clean) return <p role="status" className="text-sm text-[#38516c]">Öppnar textredigeraren…</p>
  return <VisualEditor {...props} clean={clean} />
}
