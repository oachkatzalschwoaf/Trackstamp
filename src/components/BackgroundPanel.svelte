<script lang="ts">
  import { app, addPhotos, setCell } from '../lib/state.svelte.ts';
  import { FORMATS, docAspect, type Cell } from '../lib/model.ts';
  import { MOSAICS, MOSAIC_IDS, mosaicCount, type MosaicId } from '../lib/mosaic.ts';
  import { getImage, imageUrl } from '../lib/images.ts';
  import { pickFiles } from '../lib/files.ts';
  import { t } from '../lib/i18n.ts';
  import Slider from './Slider.svelte';
  import Seg from './Seg.svelte';
  import ColorField from './ColorField.svelte';
  import Icon from './Icon.svelte';

  const doc = $derived(app.doc);
  const bg = $derived(app.doc.background);
  const count = $derived(mosaicCount(bg.mosaic));
  const across = $derived.by(() => {
    void app.tick;
    return docAspect(app.doc) > 1;
  });
  const slots = $derived.by(() => {
    void app.tick;
    return Array.from({ length: count }, (_, i) => {
      const cell = bg.cells[i];
      const photo = cell?.photo && getImage(cell.photo) ? cell.photo : null;
      return { i, cell, url: photo ? imageUrl(photo) : null };
    });
  });
  const pct = (v: number) => `${Math.round(v * 100)} %`;
  const empty: Cell = { photo: null, zoom: 1, px: 0, py: 0 };

  async function choose(i?: number) {
    const files = await pickFiles('image/*', i === undefined);
    if (files.length) await addPhotos(files, i);
  }
  function swap(i: number, j: number) {
    const cells = bg.cells;
    while (cells.length <= Math.max(i, j)) cells.push({ ...empty });
    const a = { ...cells[i]! };
    cells[i] = { ...cells[j]! };
    cells[j] = a;
  }
  function setMosaic(id: MosaicId) {
    bg.mosaic = id;
    if (app.cell !== null && app.cell >= mosaicCount(id)) app.cell = null;
  }
</script>

<section>
  <h3>{t.format}</h3>
  <div class="chips">
    {#each FORMATS as f (f.id)}
      <button type="button" class="chip" class:on={doc.format === f.id} onclick={() => (doc.format = f.id)}>
        {f.id === 'original' ? t.formatOriginal : doc.landscape ? f.across : f.upright}
        {#if f.hint}<small>{t.formatHints[f.hint]}</small>{/if}
      </button>
    {/each}
  </div>
  {#if doc.format !== 'original' && doc.format !== '1:1'}
    <Seg
      label={t.orientation}
      options={[
        { value: false, label: t.portrait },
        { value: true, label: t.landscape },
      ]}
      value={doc.landscape}
      onchange={(v) => (doc.landscape = v)}
    />
  {/if}
</section>

<section>
  <h3>{t.photos}</h3>
  <button type="button" class="primary wide" onclick={() => choose()}><Icon name="image" /> {t.choosePhotos}</button>
  <div class="mosaics" role="group" aria-label={t.layout}>
    {#each MOSAIC_IDS as id (id)}
      <button type="button" class="mosaic" class:on={bg.mosaic === id} title={t.mosaics[id]} aria-label={t.mosaics[id]} onclick={() => setMosaic(id)}>
        <svg viewBox={across ? '0 0 40 28' : '0 0 28 40'} aria-hidden="true">
          {#each MOSAICS[id].cells(0.5) as [x, y, w, h], k (k)}
            <rect x={x * (across ? 40 : 28) + 1} y={y * (across ? 28 : 40) + 1} width={w * (across ? 40 : 28) - 2} height={h * (across ? 28 : 40) - 2} rx="1.5" />
          {/each}
        </svg>
      </button>
    {/each}
  </div>
  {#if MOSAICS[bg.mosaic].split}
    <Slider label={t.split} min={0.2} max={0.8} step={0.01} value={bg.split} format={pct} oninput={(v) => (bg.split = v)} />
  {/if}
  {#if count > 1}
    <Slider label={t.gap} min={0} max={40} value={bg.gap} oninput={(v) => (bg.gap = v)} />
  {/if}

  <ul class="cells">
    {#each slots as s (s.i)}
      <li class:sel={app.cell === s.i}>
        <button type="button" class="thumb" onclick={() => (s.url ? (app.cell = s.i) : choose(s.i))} aria-label={t.photoN(s.i + 1)}>
          {#if s.url}<img src={s.url} alt="" />{:else}<Icon name="plus" />{/if}
        </button>
        <div class="cell-body">
          <div class="cell-actions">
            <strong>{t.photoN(s.i + 1)}</strong>
            <button type="button" class="icon-btn" title={t.choosePhoto} aria-label={t.choosePhoto} onclick={() => choose(s.i)}><Icon name="upload" size={18} /></button>
            {#if count > 1}
              <button type="button" class="icon-btn" title={t.swapPrev} aria-label={t.swapPrev} disabled={s.i === 0} onclick={() => swap(s.i, s.i - 1)}><Icon name="up" size={18} /></button>
              <button type="button" class="icon-btn" title={t.swapNext} aria-label={t.swapNext} disabled={s.i === count - 1} onclick={() => swap(s.i, s.i + 1)}><Icon name="down" size={18} /></button>
            {/if}
            {#if s.url}
              <button type="button" class="icon-btn" title={t.remove} aria-label={t.remove} onclick={() => setCell(s.i, null)}><Icon name="trash" size={18} /></button>
            {/if}
          </div>
          {#if s.url}
            <Slider label={t.zoom} min={1} max={4} step={0.01} value={(s.cell ?? empty).zoom} format={(v) => `${v.toFixed(2)}×`} oninput={(v) => s.cell && (s.cell.zoom = v)} />
          {/if}
        </div>
      </li>
    {/each}
  </ul>
  <p class="hint">{t.panHint}</p>
  <Slider label={t.dim} min={0} max={0.7} step={0.05} value={bg.dim} format={pct} oninput={(v) => (bg.dim = v)} />
</section>

<section>
  <h3>{t.background}</h3>
  <Seg
    label={t.background}
    options={[
      { value: true, label: t.transparent },
      { value: false, label: t.color },
    ]}
    value={bg.transparent}
    onchange={(v) => (bg.transparent = v)}
  />
  {#if !bg.transparent}
    <ColorField label={t.bgColor} value={bg.color} onchange={(v) => (bg.color = v ?? '#000000')} />
  {/if}
</section>
