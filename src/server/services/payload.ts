/**
 * Seals the songbook payload so the bytes on the wire are not readable JSON.
 *
 * The key is derived from the download secret and the revision, and is handed
 * to the client in the gated summary response. That means any client that
 * passes the Turnstile check can open the book, which is the intended level of
 * friction: a scraper must solve the challenge, ask for the key, and implement
 * AES-GCM plus gzip instead of just parsing JSON.
 */
import { toBase64Url } from '../../shared/base64'

const encoder = new TextEncoder()

async function deriveKey(secret: string, version: string) {
  const base = await crypto.subtle.importKey('raw', encoder.encode(secret), 'HKDF', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: encoder.encode('albins-songbook'), info: encoder.encode(version) },
    base,
    256,
  )
  const raw = new Uint8Array(bits)
  return { raw, key: await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']) }
}

async function gzip(bytes: Uint8Array): Promise<ArrayBuffer> {
  const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  const stream = new Blob([copy]).stream().pipeThrough(new CompressionStream('gzip'))
  return new Response(stream).arrayBuffer()
}

export async function deriveSongbookKey(secret: string, version: string) {
  const { raw, key } = await deriveKey(secret, version)
  const digest = await crypto.subtle.digest('SHA-256', raw)
  return { key: toBase64Url(raw), id: toBase64Url(new Uint8Array(digest).slice(0, 6)), cryptoKey: key }
}

export async function sealSongbook(secret: string, version: string, value: unknown) {
  const { raw, key } = await deriveKey(secret, version)
  const compressed = await gzip(encoder.encode(JSON.stringify(value)))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, compressed)
  const sealed = new Uint8Array(12 + cipher.byteLength)
  sealed.set(iv, 0)
  sealed.set(new Uint8Array(cipher), 12)
  const digest = await crypto.subtle.digest('SHA-256', raw)
  return { sealed, key: toBase64Url(raw), id: toBase64Url(new Uint8Array(digest).slice(0, 6)) }
}
