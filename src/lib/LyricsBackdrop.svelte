<script lang="ts">
  // Large, faded lyrics behind the main area. The current line is highlighted and kept
  // centered; plain (untimed) lyrics drift slowly instead.
  import { lyrics } from "./lyrics.svelte";
  import { player } from "./state.svelte";

  let box: HTMLDivElement | undefined = $state();
  let list: HTMLDivElement | undefined = $state();
  let offset = $state(0);

  // Keep the current line in the middle of the area.
  $effect(() => {
    const i = lyrics.index;
    if (!box || !list) return;
    if (lyrics.synced) {
      const el = list.children[Math.max(0, i)] as HTMLElement | undefined;
      offset = el ? box.clientHeight / 2 - (el.offsetTop + el.offsetHeight / 2) : 0;
    }
  });

  // Plain lyrics: scroll slowly through the song.
  $effect(() => {
    if (lyrics.synced || !box || !list || !player.current?.duration_ms) return;
    const progress = Math.min(1, player.position / player.current.duration_ms);
    offset = box.clientHeight / 3 - progress * Math.max(0, list.scrollHeight - box.clientHeight / 2);
  });
</script>

{#if lyrics.status === "ok" && lyrics.lines.length}
  <div class="backdrop" bind:this={box} aria-hidden="true">
    <div class="lines" bind:this={list} style="transform: translateY({offset}px)">
      {#each lyrics.lines as l, i}
        <p class:now={lyrics.synced && i === lyrics.index} class:past={lyrics.synced && i < lyrics.index}>{l.text || "♪"}</p>
      {/each}
    </div>
  </div>
{/if}

<style>
  .backdrop {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
    z-index: 0;
    /* fade out toward the top and bottom edges */
    mask-image: linear-gradient(transparent, #000 18%, #000 82%, transparent);
  }
  .lines {
    padding: 0 48px;
    transition: transform 0.6s cubic-bezier(0.2, 0.7, 0.2, 1);
    will-change: transform;
  }
  p {
    margin: 0;
    padding: 6px 0;
    font-size: clamp(28px, 4vw, 52px);
    font-weight: 800;
    line-height: 1.15;
    color: var(--text);
    opacity: 0.07;
    transition: opacity 0.4s, color 0.4s;
  }
  p.past { opacity: 0.05; }
  p.now { color: var(--accent); opacity: 0.22; }
</style>
