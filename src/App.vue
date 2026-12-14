<template>
  <v-app>
    <v-main>
      <v-container fluid class="pa-0">
        <!-- A shared card's page (meta.public) is for visitors: none of the app around it. -->
        <AppBar v-if="!$route.meta.public" />
        <!-- Keyed by collection: going to another collection (Alt+↓, a swipe) gives a
             fresh view, while opening items inside one collection keeps it. -->
        <router-view :key="String($route.params.id ?? $route.name)" />
        <template v-if="!$route.meta.public">
          <ShortcutsHelp />
          <DeleteDialog />
          <SyncStatus />
        </template>
      </v-container>
    </v-main>
  </v-app>
</template>

<script setup lang="ts">
import AppBar from './layout/AppBar.vue';
import ShortcutsHelp from './shared/components/ShortcutsHelp.vue';
import DeleteDialog from './shared/components/DeleteDialog.vue';
import SyncStatus from './shared/components/SyncStatus.vue';
import { useRouter } from 'vue-router';
import { useIdlePresentation } from './shared/composables/useIdlePresentation';
import { onMounted } from 'vue';
import { startSyncEngine } from './database';

// Five minutes untouched: Study opens and presents the cards by itself.
useIdlePresentation(useRouter());

// Sync in the background from the start, on every screen (see startSyncEngine).
onMounted(startSyncEngine);
</script>

<style>
/* Chrome extension popups size to the document. Without explicit
   dimensions the popup collapses to a cramped default. Chrome caps
   popups at 800x600 — pick a comfortable size within that.
   Only in the popup itself (main.ts sets the class): anywhere else —
   a phone, an extension tab — they made the page wider than the screen. */
html,
body,
#app {
  margin: 0;
}

/* Vuetify's reset always shows the page scrollbar; views that scroll inside
   (the study card) then showed two. Only when the page really scrolls. */
html:root {
  overflow-y: auto;
}

/* Quiet scrollbars: a thin rounded thumb on no track, no arrow buttons; it
   firms up under the pointer. The transparent border keeps a wide grab area
   around a slim visible thumb. */
::-webkit-scrollbar {
  width: 12px;
  height: 12px;
}

::-webkit-scrollbar-track,
::-webkit-scrollbar-corner {
  background: transparent;
}

::-webkit-scrollbar-button {
  display: none;
}

::-webkit-scrollbar-thumb {
  border: 4px solid transparent;
  border-radius: 6px;
  background: rgba(var(--v-theme-on-surface), 0.18) padding-box;
}

::-webkit-scrollbar-thumb:hover {
  border-width: 3px;
  background-color: rgba(var(--v-theme-on-surface), 0.34);
}

/* Firefox has no ::-webkit-scrollbar; the standard properties get close. */
@supports not selector(::-webkit-scrollbar) {
  * {
    scrollbar-width: thin;
    scrollbar-color: rgba(var(--v-theme-on-surface), 0.25) transparent;
  }
}

/* Screens sized to the window that scroll inside themselves (Study): the page
   itself never scrolls, so a few pixels over can't add a second scrollbar. */
html:root.no-page-scroll {
  overflow: hidden;
}

html.extension-popup,
html.extension-popup body,
html.extension-popup #app {
  min-width: 420px;
  min-height: 600px;
}

/* When opened as a Chrome extension popup, Chrome sizes the window to
   the body. Force a comfortable popup footprint only in that case by
   detecting the small initial viewport. In a real browser tab the
   viewport is large, so we let the layout fill the available space. */
@media (max-width: 400px) {
  html.extension-popup,
  html.extension-popup body,
  html.extension-popup #app {
    width: 420px;
    overflow-x: hidden;
  }
}

html.extension-popup .v-application,
html.extension-popup .v-application__wrap {
  min-height: 600px;
}
</style>