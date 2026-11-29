import { api } from './api'
import type { ContentWidgetSettings } from '../types'

const ROUTE = 'settings/content_widget'

export async function getContentWidgetSettings(): Promise<ContentWidgetSettings | null> {
  // Never saved yet: the server answers 404, which means "no settings".
  return (await api.get<ContentWidgetSettings>(ROUTE, { allowNotFound: true })) ?? null
}

export async function setContentWidgetSettings(settings: ContentWidgetSettings): Promise<void> {
  await api.put(ROUTE, settings)
}
