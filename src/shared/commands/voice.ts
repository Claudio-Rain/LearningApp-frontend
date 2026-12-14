// Voice adapter: listens through the browser's speech recognition and runs the
// registered command each utterance names. One microphone for the whole app,
// so the state is shared rather than per component.
//
// Chrome and Edge only (Firefox has no SpeechRecognition); Chrome sends the
// audio to Google's servers to turn it into text.
import { ref } from 'vue'
import { runPhrase } from './registry'

interface RecognitionAlternative { transcript: string }
interface RecognitionResult { isFinal: boolean; length: number; [i: number]: RecognitionAlternative }
interface RecognitionEvent { resultIndex: number; results: { length: number; [i: number]: RecognitionResult } }
interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  onresult: ((e: RecognitionEvent) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}
type RecognitionCtor = new () => Recognition

const Ctor: RecognitionCtor | undefined = typeof window === 'undefined'
  ? undefined
  : (window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }).SpeechRecognition
    ?? (window as unknown as { webkitSpeechRecognition?: RecognitionCtor }).webkitSpeechRecognition

export const voiceSupported = !!Ctor
export const listening = ref(false)
/** The last thing heard and what it did, for the on-screen (and screen reader) feedback. */
export const heard = ref<{ text: string; label: string | null; at: number } | null>(null)
export const voiceError = ref<string | null>(null)

let recognition: Recognition | null = null
let restarts = 0
let startedAt = 0
const begin = () => { startedAt = Date.now(); recognition?.start() }

const onResult = (e: RecognitionEvent) => {
  for (let i = e.resultIndex; i < e.results.length; i++) {
    const result = e.results[i]!
    if (!result.isFinal) continue
    // Try every guess the recognizer made, so "next" heard as "neck" by the
    // first guess can still match on the second.
    let text = result[0]?.transcript.trim() ?? ''
    let label: string | null = null
    for (let a = 0; a < result.length; a++) {
      const command = runPhrase(result[a]!.transcript)
      if (command) { text = result[a]!.transcript.trim(); label = command.label; break }
    }
    if (text) heard.value = { text, label, at: Date.now() }
  }
}

export function startListening() {
  if (!Ctor || listening.value) return
  voiceError.value = null
  recognition = new Ctor()
  recognition.lang = navigator.language || 'es-ES'
  recognition.continuous = true
  recognition.interimResults = false
  recognition.maxAlternatives = 3
  recognition.onresult = onResult
  recognition.onerror = e => {
    // Silence and aborts are routine; anything else (no permission, no mic) stops for good.
    if (e.error === 'no-speech' || e.error === 'aborted') return
    voiceError.value = e.error === 'not-allowed' ? 'Microphone permission denied' : `Voice error: ${e.error}`
    stopListening()
  }
  // The browser ends the session after a stretch of silence: carry on, but
  // give up if it keeps ending the moment it starts (it would loop forever).
  recognition.onend = () => {
    if (!listening.value) return
    restarts = Date.now() - startedAt < 1500 ? restarts + 1 : 0
    if (restarts > 3) { voiceError.value = 'Voice stopped'; stopListening(); return }
    begin()
  }
  listening.value = true
  restarts = 0
  begin()
}

export function stopListening() {
  listening.value = false
  const r = recognition
  recognition = null
  r?.stop()
}

export const toggleListening = () => (listening.value ? stopListening() : startListening())
