import { ref } from 'vue'

export interface DeleteRequest {
  /** What is being deleted, e.g. `"Azure AI-200"`. */
  name: string
  /** What goes with it, one line each (e.g. "86 learning items"). */
  details?: string[]
  /** A line shown above "This can't be undone", e.g. what is kept. */
  note?: string
  /**
   * Does the deletion; a thrown error keeps the dialog open with the message.
   * Calling `progress(done, total)` turns the bar from "working" into a count.
   */
  run: (progress: (done: number, total: number) => void) => Promise<unknown>
}

// One dialog for the whole app (DeleteDialog.vue in App.vue): any view asks
// through confirmDelete() and gets back whether the deletion happened.
const request = ref<DeleteRequest | null>(null)
const busy = ref(false)
const error = ref<string | null>(null)
const toast = ref<string | null>(null)
/** Null while the server works (no count yet); then items cleared on this device. */
const progress = ref<{ done: number; total: number } | null>(null)
let settle: ((deleted: boolean) => void) | null = null

function close(deleted: boolean) {
  request.value = null
  error.value = null
  settle?.(deleted)
  settle = null
}

export function useDeleteDialog() {
  const confirmDelete = (req: DeleteRequest) => {
    if (settle) close(false)
    request.value = req
    return new Promise<boolean>(resolve => { settle = resolve })
  }

  const confirm = async () => {
    const req = request.value
    if (!req || busy.value) return
    if (!navigator.onLine) {
      error.value = "You're offline. Connect and try again; nothing was deleted."
      return
    }
    busy.value = true
    error.value = null
    progress.value = null
    try {
      await req.run((done, total) => { progress.value = { done, total } })
      toast.value = `Deleted ${req.name}`
      close(true)
    } catch (err) {
      console.error('Delete failed:', err)
      error.value = "Couldn't delete it. Nothing was removed; try again."
    } finally {
      busy.value = false
    }
  }

  const cancel = () => { if (!busy.value) close(false) }

  return { request, busy, error, toast, progress, confirmDelete, confirm, cancel }
}
