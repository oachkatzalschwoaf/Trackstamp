<script lang="ts">
  import { app, notify } from '../lib/state.svelte.ts';
  import { canShareFiles, downloadFile, exportImage, shareFile, usesJpeg, type ExportResult } from '../lib/export.ts';
  import { canvasSize, docAspect } from '../lib/model.ts';
  import { number } from '../lib/format.ts';
  import { t } from '../lib/i18n.ts';
  import Seg from './Seg.svelte';
  import Icon from './Icon.svelte';

  const out = $derived(app.doc.output);
  const dims = $derived.by(() => {
    void app.tick;
    return canvasSize(docAspect(app.doc), out.size);
  });
  const canShare = canShareFiles();
  let busy = $state(false);
  let last = $state<{ url: string; label: string } | null>(null);

  async function run(action: (r: ExportResult) => Promise<void> | void) {
    busy = true;
    try {
      const result = await exportImage(app.doc, app.activity);
      if (last) URL.revokeObjectURL(last.url);
      last = { url: URL.createObjectURL(result.blob), label: t.exported(result.name, `${number(result.blob.size / 1024 / 1024, 1)} MB`) };
      await action(result);
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e), true);
    } finally {
      busy = false;
    }
  }
  const share = () => run(async (r) => void ((await shareFile(r)) || downloadFile(r)));
  const save = () => run(downloadFile);

  $effect(() => () => {
    if (last) URL.revokeObjectURL(last.url);
  });
</script>

<section>
  <h3>{t.content}</h3>
  <Seg
    label={t.content}
    options={[
      { value: true, label: t.withBackground },
      { value: false, label: t.overlayOnly },
    ]}
    value={out.background}
    onchange={(v) => (out.background = v)}
  />
  {#if !out.background}<p class="hint">{t.overlayNote}</p>{/if}

  <h3>{t.resolution}</h3>
  <Seg
    label={t.resolution}
    options={[1080, 1440, 2160].map((v) => ({ value: v, label: `${v}` }))}
    value={out.size}
    onchange={(v) => (out.size = v)}
  />
  <p class="hint">{dims[0]} × {dims[1]} px</p>

  {#if out.background}
    <h3>{t.fileType}</h3>
    <Seg
      label={t.fileType}
      options={[
        { value: false, label: 'PNG' },
        { value: true, label: 'JPEG' },
      ]}
      value={out.jpeg}
      onchange={(v) => (out.jpeg = v)}
    />
    {#if usesJpeg(app.doc)}<p class="hint">{t.jpegNote}</p>{/if}
  {/if}
</section>

<section class="actions">
  {#if canShare}
    <button type="button" class="primary" onclick={share} disabled={busy}><Icon name="share" /> {busy ? t.exporting : t.share}</button>
  {/if}
  <button type="button" class={canShare ? 'secondary' : 'primary'} onclick={save} disabled={busy}><Icon name="download" /> {t.save}</button>
</section>

{#if last}
  <figure class="result">
    <img src={last.url} alt="" />
    <figcaption>{last.label}</figcaption>
  </figure>
{/if}
