import { reactive } from 'vue'
import type { LearningItem } from '@/database/types'
import { audioSrcOf } from './audioClip'

// The app's one audio player, so two things never talk at once: a card's own
// clip (AudioClipNode) and a collection played in a row (ListenButton) share it,
// and starting one stops the other.

type Queue = { id: string; items: LearningItem[]; title: string; onCurrent?: (item: LearningItem) => void }

const audio = new Audio()

export const player = reactive({
  src: '',
  playing: false,
  current: 0,
  duration: 0,
  /** Set while a collection plays in a row. */
  queue: null as Queue | null,
  index: 0,
})

audio.onplay = () => (player.playing = true)
audio.onpause = () => (player.playing = false)
audio.ontimeupdate = () => (player.current = audio.currentTime)
audio.onloadedmetadata = () => (player.duration = audio.duration)
// Straight on to the next card (each clip ends in a short silence); no timer,
// which a locked phone may hold back. The last card ends the run.
audio.onended = () => {
  const q = player.queue
  if (q && player.index < q.items.length - 1) return playAt(player.index + 1)
  player.current = 0
  player.queue = null
}

const load = (src: string, autoplay = true) => {
  player.src = src
  player.current = 0
  player.duration = 0
  audio.src = src
  if (autoplay) void audio.play()
}

/** One card's clip, on its own (stops a collection playing another card). */
export function playClip(src: string) {
  if (player.src === src) return toggle()
  player.queue = null
  setSession(null)
  load(src)
}

/** A collection's clips in a row, from `start`. With autoplay off it only moves
 *  there (cued) and waits for ▶: choosing a card never starts sound by itself. */
export function playQueue(queue: Queue, start = 0, autoplay = true) {
  player.queue = queue
  playAt(start, autoplay)
}

function playAt(i: number, autoplay = true) {
  const q = player.queue
  const item = q?.items[i]
  if (!q || !item) return
  player.index = i
  load(audioSrcOf(item.content) ?? '', autoplay)
  if (autoplay) q.onCurrent?.(item)
  setSession(item.title, q.title)
}

export function toggle() {
  if (!player.src) return
  if (audio.paused) void audio.play()
  else audio.pause()
}

export function seek(fraction: number) {
  if (audio.duration) audio.currentTime = fraction * audio.duration
}

export function stop() {
  audio.pause()
  player.queue = null
  player.src = ''
  player.current = 0
  setSession(null)
}

/** Lock screen and headphone buttons, while a collection plays. */
function setSession(title: string | null, album = '') {
  if (!('mediaSession' in navigator)) return
  const s = navigator.mediaSession
  s.metadata = title ? new MediaMetadata({ title, album, artist: 'Learning App' }) : null
  s.setActionHandler('play', () => void audio.play())
  s.setActionHandler('pause', () => audio.pause())
  s.setActionHandler('previoustrack', title ? () => playAt(player.index - 1) : null)
  s.setActionHandler('nexttrack', title ? () => playAt(player.index + 1) : null)
}

/** A clip's length from its size alone: the clips are 48 kbit/s CBR mp3. */
export const clipSeconds = (src: string) => ((src.length - src.indexOf(',') - 1) * 3) / 4 / 6000
