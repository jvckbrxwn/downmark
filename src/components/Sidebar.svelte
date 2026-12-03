<script lang="ts">
  import FileTree from "./FileTree.svelte";
  import Icon from "./Icon.svelte";
  import { basename, dirname } from "../lib/paths";
  import {
    activeTab,
    app,
    folderOf,
    openFolderDialog,
    openPath,
    persistSoon,
    unpinFolder,
    type SidebarTab,
  } from "../lib/store.svelte";
  import { jumpToHeading, view } from "../lib/view.svelte";

  let reloadKey = $state(0);

  const tabs: { id: SidebarTab; label: string }[] = [
    { id: "outline", label: "Outline" },
    { id: "files", label: "Files" },
    { id: "recent", label: "Recent" },
  ];

  const minLevel = $derived(view.toc.reduce((m, h) => Math.min(m, h.level), 6));

  // The active document's folder is shown when no pinned folder contains it.
  const roots = $derived.by(() => {
    const cur = folderOf(activeTab());
    const inPinned = cur && app.pinned.some((p) => cur === p || cur.startsWith(p + "/") || cur.startsWith(p + "\\"));
    return [...app.pinned.map((p) => ({ path: p, pinned: true })), ...(cur && !inPinned ? [{ path: cur, pinned: false }] : [])];
  });

  function select(id: SidebarTab) {
    app.sidebarTab = id;
    persistSoon();
  }

  function startResize(e: PointerEvent) {
    const startX = e.clientX;
    const startW = app.sidebarWidth;
    const move = (ev: PointerEvent) => {
      app.sidebarWidth = Math.max(180, Math.min(520, startW + ev.clientX - startX));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      persistSoon();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }
</script>

<aside class="sidebar" style:width="{app.sidebarWidth}px">
  <div class="seg" role="tablist">
    {#each tabs as t (t.id)}
      <button role="tab" class:on={app.sidebarTab === t.id} aria-selected={app.sidebarTab === t.id} onclick={() => select(t.id)}>
        {t.label}
      </button>
    {/each}
  </div>

  <div class="side-body">
    {#if app.sidebarTab === "outline"}
      {#if view.toc.length === 0}
        <p class="side-empty">{activeTab() ? "No headings in this document." : "Open a document to see its outline."}</p>
      {:else}
        <nav class="outline">
          {#each view.toc as h, i (i)}
            <button
              class="outline-item"
              class:active={view.activeHeading === h.id}
              style:padding-left="{(h.level - minLevel) * 12 + 10}px"
              onclick={() => jumpToHeading(h)}
              title={h.text}
            >
              {h.text}
            </button>
          {/each}
        </nav>
      {/if}
    {:else if app.sidebarTab === "files"}
      {#each roots as r (r.path)}
        <div class="root-head" title={r.path}>
          <Icon name="folder" size={14} />
          <span class="name">{basename(r.path)}</span>
          <button class="icon-btn small" title="Refresh" onclick={() => reloadKey++}><Icon name="refresh" size={13} /></button>
          {#if r.pinned}
            <button class="icon-btn small" title="Remove folder" onclick={() => unpinFolder(r.path)}><Icon name="x" size={13} /></button>
          {/if}
        </div>
        <FileTree dir={r.path} {reloadKey} />
      {/each}
      <button class="side-action" onclick={openFolderDialog}><Icon name="plus" size={14} /> Open Folder…</button>
    {:else}
      {#if app.recent.length === 0}
        <p class="side-empty">No recent files.</p>
      {:else}
        {#each app.recent as p (p)}
          <button class="recent-item" onclick={() => openPath(p)} title={p}>
            <span class="name">{basename(p)}</span>
            <span class="dir"><bdi>{dirname(p)}</bdi></span>
          </button>
        {/each}
        <button class="side-action" onclick={() => { app.recent = []; persistSoon(); }}>Clear Recent</button>
      {/if}
    {/if}
  </div>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="resizer" onpointerdown={startResize}></div>
</aside>
