<script lang="ts">
  import Icon from "./Icon.svelte";
  import { basename, dirname } from "../lib/paths";
  import { app, newUntitled, openFileDialog, openFolderDialog, openPath } from "../lib/store.svelte";

  const mod = navigator.userAgent.includes("Mac") ? "⌘" : "Ctrl+";
</script>

<div class="empty">
  <div class="empty-inner">
    <div class="brand">
      <svg viewBox="0 0 64 64" width="56" height="56" aria-hidden="true">
        <rect x="4" y="4" width="56" height="56" rx="14" fill="var(--accent)" />
        <path d="M16 44V20l9 11 9-11v24" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M44 22v20m-7-7 7 7 7-7" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <h1>Downmark</h1>
    </div>
    <div class="empty-actions">
      <button class="primary" onclick={openFileDialog}><Icon name="file" /> Open File… <kbd>{mod}O</kbd></button>
      <button onclick={openFolderDialog}><Icon name="folder" /> Open Folder… <kbd>{mod}⇧O</kbd></button>
      <button onclick={newUntitled}><Icon name="edit" /> New Document <kbd>{mod}N</kbd></button>
    </div>
    {#if app.recent.length}
      <h2>Recent</h2>
      <div class="empty-recent">
        {#each app.recent.slice(0, 8) as p (p)}
          <button onclick={() => openPath(p)} title={p}>
            <span class="name">{basename(p)}</span>
            <span class="dir"><bdi>{dirname(p)}</bdi></span>
          </button>
        {/each}
      </div>
    {/if}
    <p class="hint">Drop Markdown files or folders anywhere in this window.</p>
  </div>
</div>
