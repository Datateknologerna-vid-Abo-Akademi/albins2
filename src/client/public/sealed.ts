import { fromBase64Url } from '../../shared/base64'

/** Opens the sealed songbook payload: AES-GCM over gzip-compressed JSON. */
export async function openSongbook(key: string, bytes: ArrayBuffer): Promise<unknown> {
  const data = new Uint8Array(bytes)
  const cryptoKey = await crypto.subtle.importKey('raw', fromBase64Url(key), 'AES-GCM', false, ['decrypt'])
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, 12) }, cryptoKey, data.slice(12))
  const stream = new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'))
  return JSON.parse(await new Response(stream).text())
}
