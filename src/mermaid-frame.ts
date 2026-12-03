// Runs in a hidden, short-lived webview window ("mermaid"). It has its own
// WebContent process, so destroying the window returns Mermaid's memory
// (d3, dagre, parser, JIT code) to the OS instead of keeping it for the
// lifetime of the reader.
import { emitTo, listen } from "@tauri-apps/api/event";
import mermaid from "mermaid";

interface Request {
  id: number;
  code: string;
  theme: "default" | "dark";
}

let theme = "";
let n = 0;
let queue: Promise<void> = Promise.resolve();

async function render(req: Request) {
  if (req.theme !== theme) {
    mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: req.theme, fontFamily: "inherit" });
    theme = req.theme;
  }
  const domId = `m${++n}`;
  try {
    const { svg } = await mermaid.render(domId, req.code);
    await emitTo("main", "mermaid-result", { id: req.id, svg });
  } catch (err) {
    document.getElementById(`d${domId}`)?.remove();
    await emitTo("main", "mermaid-result", {
      id: req.id,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

await listen<Request>("mermaid-render", (e) => {
  queue = queue.then(() => render(e.payload));
});
await emitTo("main", "mermaid-ready", null);
