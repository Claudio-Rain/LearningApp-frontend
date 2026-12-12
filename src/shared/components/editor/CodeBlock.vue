<template>
  <node-view-wrapper class="code-block">
    <!-- Just code. The language (still a picker) and a copy button fade in at
         the top right only while the block is pointed at or being edited. -->
    <div class="code-block-tools" contenteditable="false">
      <select v-model="selectedLanguage" class="code-block-lang" title="Language">
        <option :value="null">auto</option>
        <option disabled>—</option>
        <option v-for="(language, index) in languages" :key="index" :value="language">
          {{ language }}
        </option>
      </select>
      <button type="button" class="code-block-copy" :title="copied ? 'Copied' : 'Copy code'" @mousedown.prevent @click="copy">
        <v-icon size="14">{{ copied ? 'mdi-check' : 'mdi-content-copy' }}</v-icon>
      </button>
    </div>
    <pre class="code-block-pre"><code><node-view-content /></code></pre>
  </node-view-wrapper>
</template>

<script>
import { NodeViewContent, nodeViewProps, NodeViewWrapper } from '@tiptap/vue-3'

export default {
  components: {
    NodeViewWrapper,
    NodeViewContent,
  },

  props: nodeViewProps,

  data() {
    return {
      languages: this.extension.options.lowlight.listLanguages(),
      copied: false,
    }
  },

  computed: {
    selectedLanguage: {
      get() {
        return this.node.attrs.language
      },
      set(language) {
        this.updateAttributes({ language })
      },
    },
  },

  methods: {
    async copy() {
      await navigator.clipboard.writeText(this.node.textContent)
      this.copied = true
      setTimeout(() => { this.copied = false }, 1500)
    },
  },
}
</script>

<style lang="scss">
.tiptap .code-block {
  position: relative;
  margin: 1.5rem 0;
  border-radius: 0.5rem;
  background: rgb(var(--v-theme-darkColor));

  .code-block-tools {
    position: absolute;
    top: 0.35rem;
    right: 0.35rem;
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 2px;
    border-radius: 0.4rem;
    // Same color as the block, so it melts in instead of looking like a tab.
    background: rgb(var(--v-theme-darkColor));
    box-shadow: -12px 0 12px 2px rgb(var(--v-theme-darkColor));
    color: rgba(var(--v-theme-lightColor), 0.6);
    opacity: 0;
    transition: opacity 0.15s ease;
    user-select: none;
  }

  &:hover .code-block-tools,
  &:focus-within .code-block-tools {
    opacity: 1;
  }

  // On touch screens there's no hover: keep them faintly visible.
  @media (hover: none) {
    .code-block-tools {
      opacity: 0.7;
    }
  }

  // Looks like a label; highlighted only when pointed at.
  .code-block-lang {
    appearance: none;
    -webkit-appearance: none;
    background: transparent;
    border: none;
    outline: none;
    color: inherit;
    font-family: 'JetBrainsMono', monospace;
    font-size: 0.7rem;
    letter-spacing: 0.02em;
    padding: 0.1rem 0.4rem;
    border-radius: 0.3rem;
    cursor: pointer;
    transition: background-color 0.15s ease, color 0.15s ease;

    &:hover,
    &:focus-visible {
      background: rgba(255, 255, 255, 0.07);
      color: rgb(var(--v-theme-lightColor));
    }

    option {
      color: rgb(var(--v-theme-darkColor));
      background: rgb(var(--v-theme-lightColor));
    }
  }

  .code-block-copy {
    display: grid;
    place-items: center;
    width: 1.4rem;
    height: 1.4rem;
    border-radius: 0.3rem;
    color: inherit;
    opacity: 0.8;
    transition: background-color 0.15s ease, opacity 0.15s ease;

    &:hover {
      opacity: 1;
      background: rgba(255, 255, 255, 0.07);
    }
  }

  // The block owns the frame; the <pre> is just the code area.
  pre.code-block-pre {
    margin: 0;
    border-radius: 0;
    background: transparent;
    padding: 0.75rem 1rem;
    overflow-x: auto;
  }
}
</style>
