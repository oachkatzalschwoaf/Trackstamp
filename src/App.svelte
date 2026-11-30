<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import Stage from './components/Stage.svelte';
  import BackgroundPanel from './components/BackgroundPanel.svelte';
  import LayersPanel from './components/LayersPanel.svelte';
  import DataPanel from './components/DataPanel.svelte';
  import ExportPanel from './components/ExportPanel.svelte';
  import Icon, { type IconName } from './components/Icon.svelte';
  import {
    app,
    addPhotos,
    finishStravaLogin,
    importFiles,
    newProject,
    persistDoc,
    recordHistory,
    redo,
    relayoutIfUntouched,
    removeLayer,
    restoreSession,
    undo,
    type Tab,
  } from './lib/state.svelte.ts';
  import { docAspect } from './lib/model.ts';
  import { pickFiles } from './lib/files.ts';
  import { takeSharedFiles } from './lib/share.ts';
  import { LANGUAGE_NAMES, setLanguage, STRINGS, t, type Lang } from './lib/i18n.ts';
  import { clamp } from './lib/util.ts';

  const APP_NAME = import.meta.env.VITE_APP_NAME || 'Trackstamp';
  const TABS: { id: Tab; icon: IconName }[] = [
    { id: 'bg', icon: 'frame' },
    { id: 'layers', icon: 'layers' },
    { id: 'data', icon: 'pulse' },
    { id: 'export', icon: 'share' },
  ];

  onMount(() => {
    // files shared to the app come after the saved work, as if they had been dropped on it
    void restoreSession()
      .then(finishStravaLogin)
      .then(takeSharedFiles)
      .then((files) => (files.length ? importFiles(files) : undefined));
  });

  // Saves the document and records an undo step once changes pause.
  $effect(() => {
    if (!app.ready) return;
    const json = JSON.stringify(app.doc);
    const timer = setTimeout(() => {
      recordHistory(json);
      persistDoc(json);
    }, 400);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    document.documentElement.lang = app.lang;
  });

  // A preset nobody has touched yet follows a change of the image format.
  $effect(() => {
    void app.tick;
    docAspect(app.doc);
    untrack(relayoutIfUntouched);
  });

  function switchLanguage(l: Lang) {
    setLanguage(l);
    app.lang = l;
  }

  async function startOver() {
    if (confirm(t.newConfirm)) await newProject();
  }

  function keydown(e: KeyboardEvent) {
    if ((e.target as HTMLElement | null)?.closest('input, textarea, select')) return;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (mod && key === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    } else if (mod && key === 'y') {
      e.preventDefault();
      redo();
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && app.selected) {
      e.preventDefault();
      removeLayer(app.selected);
    } else if (e.key === 'Escape') {
      app.selected = null;
      app.cell = null;
    } else if (app.layer && e.key.startsWith('Arrow')) {
      e.preventDefault();
      const step = e.shiftKey ? 0.02 : 0.004;
      const l = app.layer;
      if (e.key === 'ArrowLeft') l.x = clamp(l.x - step, -0.2, 1.2);
      if (e.key === 'ArrowRight') l.x = clamp(l.x + step, -0.2, 1.2);
      if (e.key === 'ArrowUp') l.y = clamp(l.y - step, -0.2, 1.2);
      if (e.key === 'ArrowDown') l.y = clamp(l.y + step, -0.2, 1.2);
    }
  }

  let dragging = $state(false);
  function dragover(e: DragEvent) {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    dragging = true;
  }
  function drop(e: DragEvent) {
    e.preventDefault();
    dragging = false;
    const files = [...(e.dataTransfer?.files ?? [])];
    if (files.length) void importFiles(files);
  }

  async function pickCell(i: number) {
    const files = await pickFiles('image/*');
    if (files.length) await addPhotos(files, i);
  }
</script>

<svelte:window onkeydown={keydown} ondragover={dragover} ondragleave={(e) => e.relatedTarget === null && (dragging = false)} ondrop={drop} />

{#key app.lang}
  <div class="app" class:full-view={app.fullView}>
    <header class="bar">
      <img class="logo" src="./icon.svg" alt="" width="28" height="28" />
      <strong class="brand">{APP_NAME}</strong>
      <span class="spacer"></span>
      <div class="lang" role="group" aria-label={t.language}>
        {#each Object.keys(STRINGS) as Lang[] as l (l)}
          <button type="button" class:on={app.lang === l} title={LANGUAGE_NAMES[l]} aria-pressed={app.lang === l} onclick={() => switchLanguage(l)}>{l.toUpperCase()}</button>
        {/each}
      </div>
      <button type="button" class="icon-btn" onclick={startOver} title={t.newProject} aria-label={t.newProject}><Icon name="file" /></button>
      <button type="button" class="icon-btn" onclick={undo} disabled={!app.undoCount} title="{t.undo} (Ctrl+Z)" aria-label={t.undo}><Icon name="undo" /></button>
      <button type="button" class="icon-btn" onclick={redo} disabled={!app.redoCount} title="{t.redo} (Ctrl+Y)" aria-label={t.redo}><Icon name="redo" /></button>
    </header>

    <main class="stage-area">
      <Stage onEmptyCell={pickCell} />
      {#if app.busy}<div class="busy" role="status">{t.busy}</div>{/if}
      <button
        type="button"
        class="full-view-btn"
        title={app.fullView ? t.exitFullView : t.fullView}
        aria-label={app.fullView ? t.exitFullView : t.fullView}
        aria-pressed={app.fullView}
        onclick={() => (app.fullView = !app.fullView)}
      >
        <Icon name={app.fullView ? 'shrink' : 'expand'} />
      </button>
    </main>

    <nav class="tabbar" aria-label="Menu">
      {#each TABS as tab (tab.id)}
        <button type="button" class:active={app.tab === tab.id} aria-current={app.tab === tab.id ? 'page' : undefined} onclick={() => (app.tab = tab.id)}>
          <Icon name={tab.icon} />
          <span>{t.tabs[tab.id]}</span>
        </button>
      {/each}
    </nav>

    <section class="panel">
      {#if app.tab === 'bg'}
        <BackgroundPanel />
      {:else if app.tab === 'layers'}
        <LayersPanel />
      {:else if app.tab === 'data'}
        <DataPanel />
      {:else}
        <ExportPanel />
      {/if}
    </section>

    {#if app.toast}
      <div class="toast" class:error={app.toast.error} role="status">{app.toast.text}</div>
    {/if}
    {#if dragging}
      <div class="dropzone">{t.dropHere}</div>
    {/if}
  </div>
{/key}
