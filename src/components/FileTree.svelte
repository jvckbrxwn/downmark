<script lang="ts">
  import FileTree from "./FileTree.svelte";
  import Icon from "./Icon.svelte";
  import { api, type Entry } from "../lib/api";
  import { activeTab, openPath } from "../lib/store.svelte";

  let { dir, depth = 0, reloadKey = 0 }: { dir: string; depth?: number; reloadKey?: number } = $props();

  let entries: Entry[] = $state([]);
  let error = $state("");
  let open: Record<string, boolean> = $state({});

  $effect(() => {
    void reloadKey;
    api
      .listDir(dir)
      .then((e) => {
        entries = e;
        error = "";
      })
      .catch((e) => (error = String(e)));
  });

  const activePath = $derived(activeTab()?.path ?? "");
</script>

{#if error}
  <div class="tree-note" style:padding-left="{depth * 14 + 26}px">Can’t read folder</div>
{:else if depth > 0 && entries.length === 0}
  <div class="tree-note" style:padding-left="{depth * 14 + 26}px">Empty</div>
{/if}
{#each entries as e (e.path)}
  {#if e.isDir}
    <button
      class="tree-row"
      style:padding-left="{depth * 14 + 6}px"
      onclick={() => (open[e.path] = !open[e.path])}
      title={e.path}
    >
      <span class="chev" class:open={open[e.path]}><Icon name="chevron" size={12} /></span>
      <Icon name="folder" size={14} />
      <span class="name">{e.name}</span>
    </button>
    {#if open[e.path]}
      <FileTree dir={e.path} depth={depth + 1} {reloadKey} />
    {/if}
  {:else}
    <button
      class="tree-row file"
      class:active={e.path === activePath}
      style:padding-left="{depth * 14 + 24}px"
      onclick={() => openPath(e.path)}
      title={e.path}
    >
      <Icon name="file" size={14} />
      <span class="name">{e.name}</span>
    </button>
  {/if}
{/each}
