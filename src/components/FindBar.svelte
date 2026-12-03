<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import Icon from "./Icon.svelte";
  import { Finder } from "../lib/find";
  import { app } from "../lib/store.svelte";
  import { getArticle, view } from "../lib/view.svelte";

  const finder = new Finder(getArticle);
  let query = $state("");
  let count = $state(0);
  let index = $state(-1);
  let input: HTMLInputElement;

  function run() {
    finder.search(query);
    count = finder.count;
    index = finder.index;
  }

  function step(dir: 1 | -1) {
    finder.step(dir);
    index = finder.index;
  }

  function close() {
    finder.clear();
    app.findOpen = false;
  }

  // Re-run after each render so matches follow edits and tab switches.
  $effect(() => {
    void view.renderSeq;
    if (query) run();
  });

  onMount(() => {
    const sel = window.getSelection()?.toString().trim();
    if (sel && sel.length < 100 && !sel.includes("\n")) query = sel;
    input.focus();
    input.select();
    if (query) run();
  });
  onDestroy(() => finder.clear());
</script>

<div class="findbar" role="search">
  <Icon name="search" size={14} />
  <input
    bind:this={input}
    bind:value={query}
    placeholder="Find in document"
    oninput={run}
    onkeydown={(e) => {
      if (e.key === "Enter") step(e.shiftKey ? -1 : 1);
      else if (e.key === "Escape") close();
    }}
  />
  <span class="find-count">{query ? (count ? `${index + 1} of ${count}` : "No matches") : ""}</span>
  <button class="icon-btn small" title="Previous (⇧↩)" disabled={!count} onclick={() => step(-1)}><Icon name="up" size={14} /></button>
  <button class="icon-btn small" title="Next (↩)" disabled={!count} onclick={() => step(1)}><Icon name="down" size={14} /></button>
  <button class="icon-btn small" title="Close (Esc)" onclick={close}><Icon name="x" size={14} /></button>
</div>
