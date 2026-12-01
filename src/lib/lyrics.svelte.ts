// Lyrics shown behind the main area (Settings → "Lyrics behind the song list").
// Fetched from LRCLIB via the backend (src-tauri/src/lyrics.rs).
import { invoke } from "@tauri-apps/api/core";
import { player } from "./state.svelte";

export type Line = { t: number; text: string }; // t = seconds

const KEY = "lyricsBg";

/** Parse LRC text ("[01:23.45] words") into timed lines. */
function parseLrc(lrc: string): Line[] {
  const out: Line[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const tags = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if (!tags.length) continue;
    const text = raw.replace(/\[[^\]]*\]/g, "").trim();
    for (const m of tags) out.push({ t: +m[1] * 60 + +m[2], text });
  }
  return out.sort((a, b) => a.t - b.t);
}

type Raw = { syncedLyrics?: string | null; plainLyrics?: string | null; instrumental?: boolean } | null;

class LyricsState {
  enabled = $state(read());
  lines = $state<Line[]>([]);
  /** True when lines have timestamps (they follow the song); false for plain lyrics. */
  synced = $state(false);
  status = $state<"off" | "loading" | "none" | "instrumental" | "ok">("off");

  /** Index of the line being sung now (synced lyrics only). */
  index = $derived.by(() => {
    if (!this.synced || !this.lines.length) return -1;
    const now = player.position / 1000 + 0.25; // show a line a moment early
    let i = -1;
    for (let k = 0; k < this.lines.length; k++) {
      if (this.lines[k].t <= now) i = k;
      else break;
    }
    return i;
  });

  #cache = new Map<string, Raw>();
  #started = false;

  setEnabled(v: boolean) {
    this.enabled = v;
    try {
      localStorage.setItem(KEY, v ? "1" : "0");
    } catch {}
  }

  /** Start following the current song (call once). */
  start() {
    if (this.#started) return;
    this.#started = true;
    $effect.root(() => {
      $effect(() => {
        const t = player.current;
        const on = this.enabled;
        if (!on || !t) {
          this.status = "off";
          this.lines = [];
          return;
        }
        this.#load(t.uri, t.name, t.artists.map((a) => a.name).join(", "), t.album.name, t.duration_ms);
      });
    });
  }

  async #load(uri: string, title: string, artist: string, album: string, durationMs: number) {
    let raw = this.#cache.get(uri);
    if (raw === undefined) {
      this.status = "loading";
      this.lines = [];
      try {
        raw = await invoke<Raw>("lyrics_get", {
          title,
          artist,
          album: album === "Local Files" ? "" : album,
          durationS: Math.round(durationMs / 1000),
        });
      } catch {
        raw = null;
      }
      if (this.#cache.size > 40) this.#cache.delete(this.#cache.keys().next().value!);
      this.#cache.set(uri, raw);
    }
    if (player.current?.uri !== uri) return; // song changed while loading
    if (raw?.instrumental) {
      this.status = "instrumental";
      this.lines = [];
    } else if (raw?.syncedLyrics) {
      this.lines = parseLrc(raw.syncedLyrics);
      this.synced = true;
      this.status = "ok";
    } else if (raw?.plainLyrics) {
      this.lines = raw.plainLyrics.split(/\r?\n/).map((text) => ({ t: 0, text: text.trim() }));
      this.synced = false;
      this.status = "ok";
    } else {
      this.status = "none";
      this.lines = [];
    }
  }
}

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export const lyrics = new LyricsState();
