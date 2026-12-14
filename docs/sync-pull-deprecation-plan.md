# Plan: retirar el botón Pull y hacer el sync rápido

## Objetivo

La app ya funciona bien offline. Que se sincronice sola, en segundo plano y
rápido, para que el botón **Pull** deje de hacer falta.

## Estado actual (medido el 2026-12-14 contra producción)

Un sync completo (`syncAll()` en `src/database/sync/syncEngine.ts`) baja todo, cada vez:

| Qué | Filas | JSON | Bajado (gzip) | Tiempo |
|---|---|---|---|---|
| Cards (`learningitems`) | 2.029 | **19,4 MB** | **8,2 MB** | **3,1 s** |
| Attempt logs | 5.958 | 1,1 MB | 365 KB | 1,6 s |
| Progreso | 1.062 | 230 KB | 76 KB | 1,1 s |
| Colecciones | 318 | 84 KB | 32 KB | 0,9 s |
| Excluidos | 367 | 64 KB | 21 KB | 0,9 s |
| Categorías | 11 | 2 KB | 1 KB | 0,9 s |

- **Las cards son el 90% del peso.** De sus 19,4 MB, 10,4 MB son archivos
  incrustados como `data:` URIs en `content`: 8,3 MB de audio MP3 (268) y
  2,1 MB de SVG.
- **Cada request tarda 0,7–0,9 s** aunque devuelva 2 KB.
- **En el teléfono, lo lento es el después:** parsear 19 MB de JSON y reescribir
  todo en IndexedDB congela la página varios segundos.
- **Los borrados se detectan comparando listas completas**
  (`sync/vanished.ts`), por eso hoy no se puede pedir "solo lo nuevo".
- **La subida va fila por fila:** una request por cada cambio pendiente.

Dónde está el botón hoy:
- `CollectionListView.vue`: "Pull" (en el encabezado y en el menú) → `syncAll()`.
- `CollectionItemHeader.vue`: "Pull latest items" en el menú ⋯ → `pullLearningItems` por grupo.
- `StudyProgressView.vue`: botón de sync → `syncAll()`.

## Pasos

Cada paso se despliega por separado, con backup antes.

1. ~~**Medir.**~~ Hecho (tabla de arriba).
2. ~~**Backend: marcar cambios y borrados.**~~ Hecho (migración `SyncChangeTracking`: triggers `sync_touch` y `sync_log_delete`). En cada tabla que se sincroniza, un
   `UpdatedAt` que pone el servidor (no el reloj del dispositivo), con índice, y
   una tabla de borrados (`tipo, id, fecha`). Compatible con la app actual.
3. ~~**Backend: un solo endpoint de cambios.**~~ Hecho (`SyncController`; repite 60 s hacia atrás para no perder escrituras en curso). `GET /api/sync/changes?since=<cursor>`
   devuelve las filas cambiadas de todos los tipos, los ids borrados y el
   cursor nuevo.
4. ~~**Frontend: sync incremental.**~~ Hecho (`sync/pullChanges.ts`, `sync/planChanges.ts`, `local/syncChanges.ts`; cursor en el store `sync_meta`; StudyView y la vista de colección usan `syncAll()`). Guardar el cursor en IndexedDB. La descarga
   completa se hace solo la primera vez en cada dispositivo (o si el cursor es
   inválido); después se aplican solo los cambios, en una transacción.
5. ~~**Subida en lote.**~~ Hecho (`POST /api/sync/push`, `sync/pushChanges.ts`, índice `by_sync_status`). Un solo POST con todos los cambios pendientes.
6. ~~**Sync automático.**~~ Hecho (`startSyncEngine` en App.vue; las pantallas se recargan con `useSyncChanges`). Al abrir la app, al volver a la pestaña o la app, al
   recuperar conexión y después de cada cambio local. Así los cambios hechos por
   el asistente (MCP) llegan solos.
7. ~~**Retirar el botón de a poco.**~~ Hecho (indicador `SyncStatus.vue` con "Sync now" y "Download everything again"; código viejo borrado; `docs/sync-architecture.md` reescrito).
   - Sacar "Pull latest items" del menú de la colección y el botón de StudyProgress.
   - En la lista de colecciones, cambiar "Pull" por un indicador chico
     ("sincronizado hace 2 min") y dejar "Resincronizar todo" en el menú ⋯
     como salida de emergencia.
   - Borrar el código viejo: `pullLearningItems` por colección, `vanished.ts`,
     los pulls completos y la documentación desactualizada
     (`docs/sync-architecture.md`).

## Después: sacar el audio de las cards

Aparte, cuando el sync incremental ya funcione. Los MP3 (8,3 MB) pasan a una
tabla `MediaFiles` en el servidor, identificados por su hash, y se sirven en
`/api/public/media/<hash>`. La card guarda solo esa ruta y la duración. La app
los guarda en la Cache API para poder escucharlos offline. Así la primera
descarga de cada dispositivo baja de ~19 MB a ~11 MB. (Más adelante se puede
hacer lo mismo con los SVG.)

Lo empezado está en el backend como
`git stash` "audio: mp3s out of cards into MediaFiles".
