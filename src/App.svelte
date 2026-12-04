<script lang="ts">
  import { getCurrentWebview } from "@tauri-apps/api/webview";
  import { getCurrentWindow } from "@tauri-apps/api/window";
  import { openUrl, revealItemInDir } from "@tauri-apps/plugin-opener";
  import { onMount, tick } from "svelte";
  import EditorPane from "./components/EditorPane.svelte";
  import Empty from "./components/Empty.svelte";
  import FindBar from "./components/FindBar.svelte";
  import Preview from "./components/Preview.svelte";
  import SettingsDialog from "./components/SettingsDialog.svelte";
  import Sidebar from "./components/Sidebar.svelte";
  import TopBar from "./components/TopBar.svelte";
  import { api, on } from "./lib/api";
  import { getHost } from "./lib/editor";
  import { isTextFile } from "./lib/paths";
  import {
    activateIndex,
    activateOffset,
    activeTab,
    app,
    closeTab,
    confirmQuit,
    cycleMode,
    isDirty,
    loadPersisted,
    newUntitled,
    onDiskChange,
    openFileDialog,
    openFolderDialog,
    openPath,
    openPaths,
    persistSoon,
    pinFolder,
    reloadTab,
    saveTab,
    setMode,
    snapshot,
    tabTitle,
  } from "./lib/store.svelte";
  import { applySettings } from "./lib/settings";
  import { applyTheme, toggleTheme } from "./lib/theme.svelte";
  import { checkForUpdates } from "./lib/updater";
  import { getEditor, view } from "./lib/view.svelte";

  const REPO = "https://github.com/jvckbrxwn/downmark";
  const tab = $derived(activeTab());
  let dropping = $state(false);

  // ---------- startup ----------
  onMount(() => {
    const unlisten: Promise<() => void>[] = [];
    (async () => {
      const saved = await loadPersisted();
      applyTheme();
      for (const t of app.settings.restoreTabs ? (saved.tabs ?? []) : []) {
        await openPath(t.path, { activate: false, mode: t.mode, line: t.line });
      }
      const restored = app.tabs[saved.active ?? 0] ?? app.tabs[0];
      if (restored) app.activeId = restored.id;
      await openPaths(await api.takeOpenedFiles());
      app.loaded = true;
      if (app.settings.autoUpdate) setTimeout(() => checkForUpdates(false), 4000);
    })();

    unlisten.push(on.menu(onMenu));
    unlisten.push(on.openFiles((paths) => openPaths(paths)));
    unlisten.push(
      on.fileChanged(async (path) => {
        const replaced = await onDiskChange(path);
        const host = getHost();
        for (const id of replaced) {
          const t = app.tabs.find((x) => x.id === id);
          if (t && host) host.replace(id, t.text);
        }
      }),
    );
    unlisten.push(
      on.closeRequested(async () => {
        if (await confirmQuit()) await api.quit();
      }),
    );
    unlisten.push(
      getCurrentWebview().onDragDropEvent(async (e) => {
        const p = e.payload;
        if (p.type === "enter" || p.type === "over") dropping = true;
        else if (p.type === "leave") dropping = false;
        else if (p.type === "drop") {
          dropping = false;
          for (const path of p.paths) {
            if (isTextFile(path)) await openPath(path);
            else if (await api.listDir(path).then(() => true, () => false)) pinFolder(path);
          }
        }
      }),
    );
    return () => unlisten.forEach((u) => u.then((f) => f()));
  });

  // ---------- persistence & window title ----------
  $effect(() => applySettings(app.settings));

  $effect(() => {
    JSON.stringify(snapshot());
    if (app.loaded) persistSoon();
  });

  $effect(() => {
    const t = tab;
    const title = t ? `${tabTitle(t)}${isDirty(t) ? " — Edited" : ""}` : "Downmark";
    getCurrentWindow().setTitle(title).catch(() => {});
  });

  // Outline in editor-only mode (no preview is mounted to produce it).
  let tocTimer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    const t = tab;
    if (!t) {
      view.toc = [];
      return;
    }
    if (t.mode !== "edit") return;
    const text = t.text;
    clearTimeout(tocTimer);
    tocTimer = setTimeout(async () => {
      const r = await api.render(text).catch(() => null);
      if (r && activeTab()?.id === t.id) view.toc = r.toc;
    }, 250);
  });

  // Find bar belongs to Reader mode; close it when leaving.
  $effect(() => {
    if (tab?.mode !== "view") app.findOpen = false;
  });

  // ---------- commands ----------
  async function print() {
    const t = activeTab();
    if (!t) return;
    const prev = t.mode;
    if (prev === "edit") {
      setMode("view");
      await tick();
      await new Promise((r) => setTimeout(r, 300));
    }
    await api.print().catch(() => window.print());
    if (prev === "edit") setMode(prev);
  }

  function find() {
    const t = activeTab();
    if (!t) return;
    const ed = getEditor();
    if (t.mode === "edit" || (t.mode === "split" && ed?.hasFocus())) ed?.openSearch();
    else if (t.mode === "split") ed?.openSearch();
    else app.findOpen = true;
  }

  function editCommand(kind: "undo" | "redo") {
    const ed = getEditor();
    if (ed?.hasFocus()) {
      if (kind === "undo") ed.undo();
      else ed.redo();
    } else {
      document.execCommand(kind);
    }
  }

  function zoom(delta: number | null) {
    app.zoom = delta === null ? 1 : Math.max(0.6, Math.min(2.4, Math.round((app.zoom + delta) * 10) / 10));
  }

  async function onMenu(id: string) {
    const t = activeTab();
    switch (id) {
      case "new": return newUntitled();
      case "open": return openFileDialog();
      case "open_folder": return openFolderDialog();
      case "save": if (t) await saveTab(t); return;
      case "save_as": if (t) await saveTab(t, true); return;
      case "reveal": if (t?.path) await revealItemInDir(t.path); return;
      case "print": return print();
      case "close_tab": if (t) await closeTab(t.id); return;
      case "quit": if (await confirmQuit()) await api.quit(); return;
      case "undo": return editCommand("undo");
      case "redo": return editCommand("redo");
      case "find": return find();
      case "mode_view": return setMode("view");
      case "mode_split": return setMode("split");
      case "mode_edit": return setMode("edit");
      case "mode_cycle": return cycleMode();
      case "sidebar": app.sidebarOpen = !app.sidebarOpen; return;
      case "full_width": app.settings.fullWidth = !app.settings.fullWidth; return;
      case "theme": return toggleTheme();
      case "zoom_in": return zoom(0.1);
      case "zoom_out": return zoom(-0.1);
      case "zoom_reset": return zoom(null);
      case "next_tab": return activateOffset(1);
      case "prev_tab": return activateOffset(-1);
      case "check_updates": return checkForUpdates(true);
      case "settings": app.settingsOpen = true; return;
      case "website": return openUrl(REPO);
    }
  }

  function onKeydown(e: KeyboardEvent) {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && !e.shiftKey && !e.altKey && /^[1-9]$/.test(e.key)) {
      e.preventDefault();
      activateIndex(Number(e.key) - 1);
    } else if (mod && e.key.toLowerCase() === "t" && !e.shiftKey) {
      e.preventDefault();
      newUntitled();
    } else if (mod && e.shiftKey && (e.key === "]" || e.key === "}")) {
      e.preventDefault();
      activateOffset(1);
    } else if (mod && e.shiftKey && (e.key === "[" || e.key === "{")) {
      e.preventDefault();
      activateOffset(-1);
    } else if (e.key === "Escape" && app.findOpen) {
      app.findOpen = false;
    }
  }

  function startSplitResize(e: PointerEvent) {
    const panes = (e.currentTarget as HTMLElement).parentElement!;
    const rect = panes.getBoundingClientRect();
    const move = (ev: PointerEvent) => {
      app.splitRatio = Math.max(0.2, Math.min(0.8, (ev.clientX - rect.left) / rect.width));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }
</script>

<svelte:window onkeydown={onKeydown} />

<div class="app">
  <TopBar />
  <div class="body">
    {#if app.sidebarOpen}<Sidebar />{/if}
    <main>
      {#if app.error}
        <div class="banner error" role="alert">
          <span>{app.error}</span>
          <button onclick={() => (app.error = null)}>Dismiss</button>
        </div>
      {/if}
      {#if tab?.diskConflict === "changed"}
        <div class="banner warn">
          <span>This file changed on disk, and you have unsaved edits.</span>
          <button onclick={() => tab && reloadTab(tab).then((txt) => txt !== null && getHost()?.replace(tab.id, txt))}>Reload from Disk</button>
          <button onclick={() => tab && (tab.diskConflict = null)}>Keep My Version</button>
        </div>
      {:else if tab?.diskConflict === "missing"}
        <div class="banner warn">
          <span>This file was moved or deleted. Save to write it again.</span>
          <button onclick={() => tab && (tab.diskConflict = null)}>Dismiss</button>
        </div>
      {/if}

      {#if !tab}
        {#if app.loaded}<Empty />{/if}
      {:else}
        <div class="panes mode-{tab.mode}" style:--split="{app.splitRatio * 100}%">
          {#if tab.mode !== "view"}
            <EditorPane {tab} split={tab.mode === "split"} />
          {/if}
          {#if tab.mode === "split"}
            <!-- svelte-ignore a11y_no_static_element_interactions -->
            <div class="split-handle" onpointerdown={startSplitResize}></div>
          {/if}
          {#if tab.mode !== "edit"}
            <Preview {tab} split={tab.mode === "split"} />
          {/if}
        </div>
        {#if app.findOpen && tab.mode === "view"}<FindBar />{/if}
      {/if}
    </main>
  </div>
  {#if dropping}<div class="drop-overlay">Drop to open</div>{/if}
  {#if app.settingsOpen}<SettingsDialog />{/if}
</div>
