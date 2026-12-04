<script lang="ts">
  // Settings apply live; the document behind the dialog shows each change.
  import { onMount } from "svelte";
  import Icon from "./Icon.svelte";
  import { app, type Theme } from "../lib/store.svelte";
  import { DEFAULTS, LIMITS, type ReaderFont } from "../lib/settings";
  import { setTheme } from "../lib/theme.svelte";

  const themes: { id: Theme; label: string }[] = [
    { id: "system", label: "System" },
    { id: "light", label: "Light" },
    { id: "dark", label: "Dark" },
  ];
  const fonts: { id: ReaderFont; label: string }[] = [
    { id: "sans", label: "Sans" },
    { id: "serif", label: "Serif" },
    { id: "mono", label: "Mono" },
  ];

  let dialog: HTMLElement;
  onMount(() => dialog.focus());

  const close = () => (app.settingsOpen = false);

  function restoreDefaults() {
    app.settings = { ...DEFAULTS };
    setTheme("system");
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
    }
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="modal-backdrop" onpointerdown={(e) => e.target === e.currentTarget && close()}>
  <div
    class="modal settings"
    role="dialog"
    aria-modal="true"
    aria-labelledby="settings-title"
    tabindex="-1"
    bind:this={dialog}
    onkeydown={onKeydown}
  >
    <header class="modal-head">
      <h2 id="settings-title">Settings</h2>
      <button class="icon-btn small" title="Close" onclick={close}><Icon name="x" size={14} /></button>
    </header>

    <div class="modal-body">
      <section>
        <h3>Appearance</h3>
        <div class="set-row">
          <span class="set-label">Theme</span>
          <div class="seg" role="radiogroup" aria-label="Theme">
            {#each themes as t (t.id)}
              <button class:on={app.theme === t.id} role="radio" aria-checked={app.theme === t.id} onclick={() => setTheme(t.id)}>
                {t.label}
              </button>
            {/each}
          </div>
        </div>
      </section>

      <section>
        <h3>Reader</h3>
        <div class="set-row">
          <span class="set-label">Font</span>
          <div class="seg" role="radiogroup" aria-label="Reader font">
            {#each fonts as f (f.id)}
              <button
                class:on={app.settings.readerFont === f.id}
                class="font-{f.id}"
                role="radio"
                aria-checked={app.settings.readerFont === f.id}
                onclick={() => (app.settings.readerFont = f.id)}
              >
                {f.label}
              </button>
            {/each}
          </div>
        </div>
        <label class="set-row">
          <span class="set-label">Text size</span>
          <input type="range" {...LIMITS.readerSize} bind:value={app.settings.readerSize} />
          <output>{app.settings.readerSize} px</output>
        </label>
        <label class="set-row">
          <span class="set-label">Line spacing</span>
          <input type="range" {...LIMITS.lineHeight} bind:value={app.settings.lineHeight} />
          <output>{app.settings.lineHeight.toFixed(1)}</output>
        </label>
        <div class="set-row">
          <span class="set-label">Width <span class="set-hint">{navigator.userAgent.includes("Mac") ? "⌥⌘W" : "Ctrl+Alt+W"}</span></span>
          <div class="seg" role="radiogroup" aria-label="Reader width">
            <button class:on={!app.settings.fullWidth} role="radio" aria-checked={!app.settings.fullWidth} onclick={() => (app.settings.fullWidth = false)}>
              Column
            </button>
            <button class:on={app.settings.fullWidth} role="radio" aria-checked={app.settings.fullWidth} onclick={() => (app.settings.fullWidth = true)}>
              Full
            </button>
          </div>
        </div>
        <label class="set-row" class:disabled={app.settings.fullWidth}>
          <span class="set-label">Column width</span>
          <input type="range" {...LIMITS.readerWidth} bind:value={app.settings.readerWidth} disabled={app.settings.fullWidth} />
          <output>{app.settings.readerWidth} px</output>
        </label>
        <div class="set-row">
          <span class="set-label">Long code lines</span>
          <div class="seg" role="radiogroup" aria-label="Long code lines">
            <button class:on={!app.settings.wrapCode} role="radio" aria-checked={!app.settings.wrapCode} onclick={() => (app.settings.wrapCode = false)}>
              Scroll
            </button>
            <button class:on={app.settings.wrapCode} role="radio" aria-checked={app.settings.wrapCode} onclick={() => (app.settings.wrapCode = true)}>
              Wrap
            </button>
          </div>
        </div>
      </section>

      <section>
        <h3>Editor</h3>
        <label class="set-row">
          <span class="set-label">Text size</span>
          <input type="range" {...LIMITS.editorSize} bind:value={app.settings.editorSize} />
          <output>{app.settings.editorSize} px</output>
        </label>
        <label class="set-row">
          <span class="set-label">Line numbers</span>
          <input type="checkbox" class="switch" bind:checked={app.settings.lineNumbers} />
        </label>
      </section>

      <section>
        <h3>On launch</h3>
        <label class="set-row">
          <span class="set-label">Reopen last tabs</span>
          <input type="checkbox" class="switch" bind:checked={app.settings.restoreTabs} />
        </label>
        <label class="set-row">
          <span class="set-label">Check for updates daily</span>
          <input type="checkbox" class="switch" bind:checked={app.settings.autoUpdate} />
        </label>
      </section>
    </div>

    <footer class="modal-foot">
      <button class="btn" onclick={restoreDefaults}>Restore Defaults</button>
      <button class="btn primary" onclick={close}>Done</button>
    </footer>
  </div>
</div>
