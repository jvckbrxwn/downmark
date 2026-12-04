<script lang="ts">
  import Icon from "./Icon.svelte";
  import {
    activeTab,
    app,
    closeTab,
    isDirty,
    moveTab,
    newUntitled,
    persistSoon,
    setMode,
    tabTitle,
    type Mode,
  } from "../lib/store.svelte";
  import { look, toggleTheme } from "../lib/theme.svelte";

  const isMac = navigator.userAgent.includes("Mac");
  const modes: { id: Mode; icon: string; label: string }[] = [
    { id: "view", icon: "reader", label: "Reader" },
    { id: "split", icon: "split", label: "Split" },
    { id: "edit", icon: "edit", label: "Editor" },
  ];

  let dragId = 0;
  const current = $derived(activeTab());

  function toggleSidebar() {
    app.sidebarOpen = !app.sidebarOpen;
    persistSoon();
  }
</script>

<header class="topbar" class:mac={isMac} data-tauri-drag-region>
  <button class="icon-btn" class:on={app.sidebarOpen} title="Toggle sidebar (⌘\)" onclick={toggleSidebar}>
    <Icon name="sidebar" />
  </button>

  <div class="tabs" role="tablist" data-tauri-drag-region>
    {#each app.tabs as t (t.id)}
      <div
        class="tab"
        class:active={t.id === app.activeId}
        role="tab"
        tabindex="0"
        aria-selected={t.id === app.activeId}
        draggable="true"
        title={t.path ?? "Untitled"}
        onclick={() => (app.activeId = t.id)}
        onkeydown={(e) => e.key === "Enter" && (app.activeId = t.id)}
        onauxclick={(e) => e.button === 1 && closeTab(t.id)}
        ondragstart={() => (dragId = t.id)}
        ondragover={(e) => e.preventDefault()}
        ondrop={(e) => {
          e.preventDefault();
          if (dragId) moveTab(dragId, t.id);
          dragId = 0;
        }}
      >
        <span class="tab-title">{tabTitle(t)}</span>
        {#if t.diskConflict}<span class="tab-flag" title="Changed on disk">↻</span>{/if}
        <button
          class="tab-close"
          class:dirty={isDirty(t)}
          title="Close tab"
          onclick={(e) => {
            e.stopPropagation();
            closeTab(t.id);
          }}
        >
          <span class="dot"></span>
          <Icon name="x" size={12} />
        </button>
      </div>
    {/each}
    <button class="icon-btn new-tab" title="New (⌘N)" onclick={newUntitled}><Icon name="plus" size={15} /></button>
  </div>

  {#if current}
    <div class="modes" role="radiogroup" aria-label="View mode">
      {#each modes as m (m.id)}
        <button
          class:on={current.mode === m.id}
          role="radio"
          aria-checked={current.mode === m.id}
          title={m.label}
          onclick={() => setMode(m.id)}
        >
          <Icon name={m.icon} size={15} />
        </button>
      {/each}
    </div>
  {/if}

  {#if current}
    <button
      class="icon-btn"
      class:on={app.settings.fullWidth}
      title={`Full width (${isMac ? "⌥⌘W" : "Ctrl+Alt+W"})`}
      aria-pressed={app.settings.fullWidth}
      onclick={() => (app.settings.fullWidth = !app.settings.fullWidth)}
    >
      <Icon name="width" />
    </button>
  {/if}
  <button class="icon-btn" title="Toggle light / dark" onclick={toggleTheme}>
    <Icon name={look.dark ? "sun" : "moon"} />
  </button>
  <button class="icon-btn" title={`Settings (${isMac ? "⌘," : "Ctrl+,"})`} onclick={() => (app.settingsOpen = true)}>
    <Icon name="sliders" />
  </button>
</header>
