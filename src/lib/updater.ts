// Update check against GitHub Releases' latest.json. Automatic checks run at
// most once a day and stay silent on errors; the menu item reports results.

import { ask, message } from "@tauri-apps/plugin-dialog";
import { relaunch } from "@tauri-apps/plugin-process";
import { check } from "@tauri-apps/plugin-updater";
import { app, confirmQuit, persistSoon } from "./store.svelte";

const DAY = 24 * 60 * 60 * 1000;

export async function checkForUpdates(manual: boolean) {
  if (!manual && Date.now() - app.lastUpdateCheck < DAY) return;
  app.lastUpdateCheck = Date.now();
  persistSoon();
  try {
    const update = await check();
    if (!update) {
      if (manual) await message("You’re running the latest version of Downmark.", { title: "No updates" });
      return;
    }
    const yes = await ask(
      `Downmark ${update.version} is available (you have ${update.currentVersion}).\n\nInstall it and restart now?`,
      { title: "Update available", okLabel: "Install & Restart", cancelLabel: "Later" },
    );
    if (!yes) return;
    if (!(await confirmQuit())) return;
    await update.downloadAndInstall();
    await relaunch();
  } catch (e) {
    if (manual) {
      await message(`Could not check for updates.\n\n${e instanceof Error ? e.message : String(e)}`, {
        title: "Update check failed",
        kind: "error",
      });
    }
  }
}
