// CodeMirror 6, loaded on first use. One EditorView is reused for all tabs;
// each tab keeps its own EditorState (text, selection, undo history).

import type { EditorState } from "@codemirror/state";
import type { EditorView, ViewUpdate } from "@codemirror/view";

async function load() {
  const [state, viewMod, commands, language, md, data, search, hl] = await Promise.all([
    import("@codemirror/state"),
    import("@codemirror/view"),
    import("@codemirror/commands"),
    import("@codemirror/language"),
    import("@codemirror/lang-markdown"),
    import("@codemirror/language-data"),
    import("@codemirror/search"),
    import("@lezer/highlight"),
  ]);
  const t = hl.tags;
  const style = language.HighlightStyle.define([
    { tag: t.heading1, class: "cm-h1" },
    { tag: t.heading2, class: "cm-h2" },
    { tag: [t.heading3, t.heading4, t.heading5, t.heading6], class: "cm-h3" },
    { tag: t.strong, fontWeight: "700" },
    { tag: t.emphasis, fontStyle: "italic" },
    { tag: t.strikethrough, textDecoration: "line-through" },
    { tag: [t.link, t.url], class: "cm-link" },
    { tag: [t.monospace], class: "cm-mono" },
    { tag: [t.quote], class: "cm-quote" },
    { tag: [t.processingInstruction, t.contentSeparator, t.meta], class: "cm-meta" },
    { tag: [t.keyword, t.operatorKeyword, t.controlKeyword], class: "cm-kw" },
    { tag: [t.string, t.special(t.string)], class: "cm-str" },
    { tag: [t.comment, t.lineComment, t.blockComment], class: "cm-comment" },
    { tag: [t.number, t.bool, t.null, t.atom], class: "cm-num" },
    { tag: [t.function(t.variableName), t.function(t.propertyName)], class: "cm-fn" },
    { tag: [t.typeName, t.className, t.tagName], class: "cm-type" },
    { tag: [t.propertyName, t.attributeName], class: "cm-prop" },
  ]);
  return { state, view: viewMod, commands, language, md, data, search, style };
}

type CM = Awaited<ReturnType<typeof load>>;
let cmPromise: Promise<CM> | null = null;
export const loadCodeMirror = () => (cmPromise ??= load());

export interface EditorCallbacks {
  onChange(tabId: number, text: string): void;
  onScroll(line: number): void;
  onUserInput(): void;
}

export class EditorHost {
  private states = new Map<number, EditorState>();
  private currentTab = 0;
  view: EditorView;

  private constructor(
    private cm: CM,
    parent: HTMLElement,
    private cb: EditorCallbacks,
  ) {
    this.view = new cm.view.EditorView({ parent });
    this.view.scrollDOM.addEventListener("scroll", () => this.cb.onScroll(this.topLine()), {
      passive: true,
    });
  }

  static async create(parent: HTMLElement, cb: EditorCallbacks): Promise<EditorHost> {
    return new EditorHost(await loadCodeMirror(), parent, cb);
  }

  private extensions(tabId: number) {
    const { view: v, commands: c, language: l, md, data, search, style } = this.cm;
    return [
      v.lineNumbers(),
      v.highlightActiveLine(),
      v.highlightActiveLineGutter(),
      v.drawSelection(),
      v.dropCursor(),
      v.rectangularSelection(),
      v.EditorView.lineWrapping,
      c.history(),
      l.indentOnInput(),
      l.bracketMatching(),
      l.syntaxHighlighting(style),
      search.search({ top: true }),
      search.highlightSelectionMatches(),
      md.markdown({ base: md.markdownLanguage, codeLanguages: data.languages }),
      v.keymap.of([
        ...md.markdownKeymap,
        ...c.defaultKeymap,
        ...c.historyKeymap,
        ...search.searchKeymap,
        c.indentWithTab,
      ]),
      v.EditorView.updateListener.of((u: ViewUpdate) => {
        if (u.docChanged) this.cb.onChange(tabId, u.state.doc.toString());
        if (u.docChanged || u.selectionSet) this.cb.onUserInput();
      }),
      v.EditorView.contentAttributes.of({ spellcheck: "true", autocorrect: "off", autocapitalize: "off" }),
    ];
  }

  /** Show a tab; its state (and undo history) is created on first show. */
  show(tabId: number, text: string) {
    if (this.currentTab && this.currentTab !== tabId) {
      this.states.set(this.currentTab, this.view.state);
    }
    let st = this.states.get(tabId);
    if (!st || st.doc.toString() !== text) {
      st = this.cm.state.EditorState.create({ doc: text, extensions: this.extensions(tabId) });
    }
    this.currentTab = tabId;
    this.view.setState(st);
  }

  /** Text replaced from outside (reload from disk): keep cursor if possible. */
  replace(tabId: number, text: string) {
    if (tabId !== this.currentTab) {
      this.states.delete(tabId);
      return;
    }
    const cur = this.view.state.doc.toString();
    if (cur === text) return;
    const head = Math.min(this.view.state.selection.main.head, text.length);
    this.view.dispatch({
      changes: { from: 0, to: cur.length, insert: text },
      selection: { anchor: head },
    });
  }

  setCallbacks(cb: EditorCallbacks) {
    this.cb = cb;
  }

  forget(tabId: number) {
    this.states.delete(tabId);
  }

  /** Keep only states of tabs that still exist. */
  prune(liveIds: Set<number>) {
    for (const id of this.states.keys()) if (!liveIds.has(id)) this.states.delete(id);
  }

  /** Fractional source line at the top of the editor viewport. */
  topLine(): number {
    const v = this.view;
    const top = v.scrollDOM.scrollTop;
    const block = v.lineBlockAtHeight(top);
    const line = v.state.doc.lineAt(block.from).number;
    const frac = block.height > 0 ? (top - block.top) / block.height : 0;
    return line + Math.max(0, Math.min(0.999, frac));
  }

  scrollToLine(line: number) {
    const v = this.view;
    const n = Math.max(1, Math.min(v.state.doc.lines, Math.floor(line)));
    const pos = v.state.doc.line(n).from;
    v.dispatch({ effects: this.cm.view.EditorView.scrollIntoView(pos, { y: "start", yMargin: 8 }) });
  }

  moveCursorToLine(line: number) {
    const n = Math.max(1, Math.min(this.view.state.doc.lines, Math.floor(line)));
    this.view.dispatch({ selection: { anchor: this.view.state.doc.line(n).from } });
  }

  undo() {
    this.cm.commands.undo(this.view);
  }
  redo() {
    this.cm.commands.redo(this.view);
  }
  openSearch() {
    this.cm.search.openSearchPanel(this.view);
  }
  focus() {
    this.view.focus();
  }
  hasFocus() {
    return this.view.hasFocus;
  }
  destroy() {
    if (this.currentTab) this.states.set(this.currentTab, this.view.state);
    this.view.destroy();
  }
}

// Survives EditorPane remounts (mode switches) so undo history is kept.
let host: EditorHost | null = null;
let hostParent: HTMLElement | null = null;

export async function mountEditor(parent: HTMLElement, cb: EditorCallbacks): Promise<EditorHost> {
  if (host && hostParent) {
    parent.appendChild(host.view.dom);
    hostParent = parent;
    host.setCallbacks(cb);
    return host;
  }
  host = await EditorHost.create(parent, cb);
  hostParent = parent;
  return host;
}

export const getHost = () => host;
