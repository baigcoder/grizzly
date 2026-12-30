declare global {
  interface Window {
    /** public/recover.js: fetches the page and its files afresh and reloads. Resolves false if that did not help. */
    grizzlyRecover?: (url?: string) => Promise<boolean>;
    /** The app has started: from here on it decides itself when a missing file is worth a reload. */
    grizzlyStarted?: boolean;
  }
}

/**
 * A part of the site did not load (a new version is going live). Reloads the page if that can help, in which case this
 * never returns; returns if it cannot, so the caller can fall back.
 */
export async function recoverFrom(error: unknown): Promise<void> {
  const url = /https?:\/\/\S+?\.js/.exec(error instanceof Error ? error.message : '')?.[0];
  await window.grizzlyRecover?.(url);
}
