declare module '*.vue' {
  import { DefineComponent } from 'vue'
  const component: DefineComponent<{}, {}, any>
  export default component
}

/** When this build was made (ISO), set in vite.config.ts. */
declare const __BUILD_TIME__: string
