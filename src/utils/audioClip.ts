import type { JSONContent } from '@tiptap/vue-3'

/** The card's spoken version (an `audioClip` node's mp3 data URI), if it has one. */
export function audioSrcOf(content: JSONContent | null | undefined): string | null {
  for (const block of content?.content ?? []) {
    if (block.type === 'audioClip' && block.attrs?.src) return block.attrs.src as string
  }
  return null
}

const bytesOf = (dataUri: string) => {
  const bin = atob(dataUri.slice(dataUri.indexOf(',') + 1))
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes
}

// The clips are bare MPEG frames of one format (no ID3 tag), so one file is just
// the clips back to back, with a second and a half of silent frames between them.
const SILENT_FRAME = (() => {
  const f = new Uint8Array(144)
  f.set([0xff, 0xf3, 0x64, 0xc4])
  return f
})()
const GAP = Array.from({ length: Math.round(1.5 / 0.024) }, () => SILENT_FRAME)

/** Every clip in one mp3, ready to download. */
export function joinClips(srcs: string[]): Blob {
  const parts: Uint8Array[] = []
  srcs.forEach((src, i) => {
    if (i) parts.push(...GAP)
    parts.push(bytesOf(src))
  })
  return new Blob(parts as BlobPart[], { type: 'audio/mpeg' })
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
