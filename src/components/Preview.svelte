<script lang="ts">
  import { openPath as osOpen, openUrl } from "@tauri-apps/plugin-opener";
  import { onDestroy, onMount } from "svelte";
  import { api } from "../lib/api";
  import { classifyLink } from "../lib/paths";
  import { enhance, handleCopyClick, prepare } from "../lib/preview";
  import { app, openPath, showError, type Tab } from "../lib/store.svelte";
  import { look } from "../lib/theme.svelte";
  import {
    getArticle,
    getEditor,
    previewScrollToLine,
    previewTopLine,
    refreshBlocks,
    setPreview,
    updateActiveHeading,
    view,
  } from "../lib/view.svelte";

  let { tab, split }: { tab: Tab; split: boolean } = $props();

  let container: HTMLElement;
  let article: HTMLElement;
  let renderedTab = 0;
  let renderedDark: boolean | null = null;
  let seq = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastRendered = "";

  function scrollToId(id: string, smooth: boolean): boolean {
    const el = getArticle()?.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
    if (!el) return false;
    const top = el.getBoundingClientRect().top - container.getBoundingClientRect().top;
    container.scrollTo({ top: container.scrollTop + top - 12, behavior: smooth ? "smooth" : "instant" });
    return true;
  }

  // A link asked for a heading in this document.
  $effect(() => {
    const anchor = tab.anchor;
    void view.renderSeq;
    if (anchor && renderedTab === tab.id && scrollToId(anchor, false)) tab.anchor = null;
  });

  async function renderNow(id: number, text: string, path: string | null, dark: boolean) {
    const mine = ++seq;
    let r;
    try {
      r = await api.render(text);
    } catch (e) {
      showError(e);
      return;
    }
    const frag = await prepare(r.html, path);
    if (mine !== seq || !article) return;
    const switched = renderedTab !== id;
    const scrollTop = container.scrollTop;
    article.replaceChildren(frag);
    renderedTab = id;
    renderedDark = dark;
    lastRendered = text;
    view.toc = r.toc;
    refreshBlocks();
    if (switched && !tab.anchor) {
      // New tab in this pane: go to its remembered position.
      requestAnimationFrame(() => {
        previewScrollToLine(tab.line);
        updateActiveHeading(tab.line);
      });
    } else if (!switched) {
      container.scrollTop = scrollTop;
    }
    view.renderSeq++;
    if (r.hasMath || r.hasMermaid) {
      await enhance(article, r, dark);
      if (mine === seq) {
        refreshBlocks();
        view.renderSeq++;
      }
    }
  }

  $effect(() => {
    const id = tab.id;
    const text = tab.text;
    const path = tab.path;
    const dark = look.dark;
    if (id === renderedTab && text === lastRendered && dark === renderedDark) return;
    clearTimeout(timer);
    const immediate = id !== renderedTab || dark !== renderedDark;
    timer = setTimeout(() => renderNow(id, text, path, dark), immediate ? 0 : 120);
  });

  function onScroll() {
    const line = previewTopLine();
    updateActiveHeading(line);
    if (!split) {
      tab.line = line;
    } else if (view.driver === "preview") {
      tab.line = line;
      getEditor()?.scrollToLine(line);
    }
  }

  async function onClick(e: MouseEvent) {
    if (handleCopyClick(e)) return;
    const a = (e.target as HTMLElement).closest("a");
    if (!a) return;
    const href = a.getAttribute("href");
    if (!href) return;
    e.preventDefault();
    const target = classifyLink(href, tab.path);
    if (!target) return;
    try {
      if (target.kind === "anchor") {
        scrollToId(target.id, true);
      } else if (target.kind === "external") {
        await openUrl(target.url);
      } else if (target.kind === "doc") {
        await openPath(target.path, { anchor: target.id });
      } else {
        await osOpen(target.path);
      }
    } catch (err) {
      showError(err);
    }
  }

  onMount(() => setPreview(container));
  onDestroy(() => {
    clearTimeout(timer);
    seq++;
    setPreview(null);
  });
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div
  class="preview"
  bind:this={container}
  onscroll={onScroll}
  onclick={onClick}
  onpointerenter={() => (view.driver = "preview")}
  onwheel={() => (view.driver = "preview")}
  style:--doc-zoom={app.zoom}
>
  <article class="markdown-body" bind:this={article}></article>
</div>
