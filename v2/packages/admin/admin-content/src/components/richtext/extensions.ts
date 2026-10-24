import { Extension } from '@tiptap/react'
import { Plugin } from '@tiptap/pm/state'
import type { EditorState, Transaction } from '@tiptap/pm/state'
import StarterKit from '@tiptap/starter-kit'
import TextAlign from '@tiptap/extension-text-align'
import Placeholder from '@tiptap/extension-placeholder'
import Image from '@tiptap/extension-image'
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight'
import {
  BackgroundColor,
  Color,
  FontFamily,
  FontSize,
  TextStyle,
} from '@tiptap/extension-text-style'
import { createLowlight } from 'lowlight'
import bash from 'highlight.js/lib/languages/bash'
import css from 'highlight.js/lib/languages/css'
import javascript from 'highlight.js/lib/languages/javascript'
import json from 'highlight.js/lib/languages/json'
import markdown from 'highlight.js/lib/languages/markdown'
import plaintext from 'highlight.js/lib/languages/plaintext'
import sql from 'highlight.js/lib/languages/sql'
import typescript from 'highlight.js/lib/languages/typescript'
import xml from 'highlight.js/lib/languages/xml'
import yaml from 'highlight.js/lib/languages/yaml'
import { HEADING_LEVELS } from './content-styles'

// A curated language set keeps the lazy editor chunk smaller than the full
// common bundle. Unsupported blocks still render as plain text.
const lowlight = createLowlight({
  bash,
  css,
  javascript,
  json,
  markdown,
  plaintext,
  sql,
  typescript,
  xml,
  yaml,
})

function slugifyHeading(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
}

/**
 * Adds a stable `id` to headings so navigation items can link to sections.
 * The id is assigned when a heading first appears and left alone afterwards,
 * so renaming a heading does not silently break existing navigation.
 */
function assignMissingHeadingIds(
  state: EditorState,
  dispatch: (transaction: Transaction) => void,
): void {
  const used = new Set<string>()
  state.doc.descendants((node) => {
    if (node.type.name === 'heading' && typeof node.attrs.id === 'string') {
      used.add(node.attrs.id)
    }
  })

  const tr = state.tr
  state.doc.descendants((node, position) => {
    if (node.type.name !== 'heading') return
    if (typeof node.attrs.id === 'string' && node.attrs.id !== '') return
    const text = node.textContent.trim()
    if (text === '') return
    const base = slugifyHeading(text) || 'section'
    let id = base
    let suffix = 2
    while (used.has(id)) {
      id = `${base}-${suffix}`
      suffix += 1
    }
    used.add(id)
    tr.setNodeMarkup(position, undefined, { ...node.attrs, id })
  })

  if (tr.docChanged) dispatch(tr)
}

/**
 * Adds a stable `id` to headings so navigation can link to sections.
 *
 * Ids are assigned after a short pause in typing and on blur, never on every
 * keystroke: "New section" gets `new-section`, not `n`. An id that already
 * exists is never rewritten, so renaming a heading does not break a nav link.
 */
export const HeadingAnchors = Extension.create({
  name: 'headingAnchors',
  addGlobalAttributes() {
    return [
      {
        types: ['heading'],
        attributes: {
          id: {
            default: null,
            parseHTML: (element) => element.getAttribute('id'),
            renderHTML: (attributes) =>
              typeof attributes.id === 'string' && attributes.id !== ''
                ? { id: attributes.id }
                : {},
          },
        },
      },
    ]
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handleDOMEvents: {
            blur: (view) => {
              assignMissingHeadingIds(view.state, view.dispatch)
              return false
            },
          },
        },
        view: (view) => {
          let timer: ReturnType<typeof setTimeout> | undefined
          const run = () => assignMissingHeadingIds(view.state, view.dispatch)
          const schedule = () => {
            if (timer !== undefined) clearTimeout(timer)
            timer = setTimeout(run, 450)
          }
          schedule()
          return {
            update: (nextView, previousState) => {
              if (!nextView.state.doc.eq(previousState.doc)) schedule()
            },
            destroy: () => {
              if (timer !== undefined) clearTimeout(timer)
            },
          }
        },
      }),
    ]
  },
})

export interface EditorExtensionOptions {
  placeholder?: string
}

/** Extensions shared by the editor and the read-only preview. */
export function createEditorExtensions(options: EditorExtensionOptions = {}) {
  return [
    StarterKit.configure({
      codeBlock: false,
      heading: { levels: [...HEADING_LEVELS] },
      link: {
        openOnClick: false,
        autolink: true,
        defaultProtocol: 'https',
        HTMLAttributes: { rel: 'noopener noreferrer' },
      },
    }),
    TextStyle,
    Color,
    FontFamily,
    FontSize,
    BackgroundColor,
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    Image.configure({ inline: false, allowBase64: false }),
    CodeBlockLowlight.configure({ lowlight }),
    HeadingAnchors,
    Placeholder.configure({
      placeholder: options.placeholder ?? 'Write something worth reading.',
    }),
  ]
}

