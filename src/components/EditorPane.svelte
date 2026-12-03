<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { mountEditor, type EditorHost } from "../lib/editor";
  import { app, type Tab } from "../lib/store.svelte";
  import { previewScrollToLine, setEditor, updateActiveHeading, view } from "../lib/view.svelte";

  let { tab, split }: { tab: Tab; split: boolean } = $props();

  let el: HTMLElement;
  let host: EditorHost | null = $state(null);
  let shownTab = 0;
  let loading = $state(true);

  onMount(async () => {
    const h = await mountEditor(el, {
      onChange(tabId, text) {
        const t = app.tabs.find((x) => x.id === tabId);
        if (t) t.text = text;
      },
      onScroll(line) {
        if (!split || view.driver === "editor") {
          tab.line = line;
          updateActiveHeading(line);
          if (split) previewScrollToLine(line);
        }
      },
      onUserInput() {
        view.driver = "editor";
      },
    });
    host = h;
    loading = false;
    h.prune(new Set(app.tabs.map((t) => t.id)));
    setEditor({
      scrollToLine: (l) => h.scrollToLine(l),
      topLine: () => h.topLine(),
      focus: () => h.focus(),
      undo: () => h.undo(),
      redo: () => h.redo(),
      openSearch: () => h.openSearch(),
      hasFocus: () => h.hasFocus(),
    });
  });

  // Tab switch → swap state; external text change (reload) → replace.
  $effect(() => {
    const h = host;
    const id = tab.id;
    const text = tab.text;
    if (!h) return;
    if (id !== shownTab) {
      h.show(id, text);
      shownTab = id;
      const line = tab.line;
      requestAnimationFrame(() => h.scrollToLine(line));
      if (!split) h.focus();
    } else if (h.view.state.doc.length !== text.length || h.view.state.doc.toString() !== text) {
      h.replace(id, text);
    }
  });

  onDestroy(() => {
    setEditor(null);
    // The host survives (undo history); detach its DOM from this pane.
    host?.view.dom.remove();
  });
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="editor"
  bind:this={el}
  onpointerenter={() => (view.driver = "editor")}
  style:--doc-zoom={app.zoom}
>
  {#if loading}<div class="editor-loading">Loading editor…</div>{/if}
</div>
