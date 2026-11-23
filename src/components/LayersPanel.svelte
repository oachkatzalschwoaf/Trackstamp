<script lang="ts">
  import { app, addLayer, addOverlays, applyPreset, notify } from '../lib/state.svelte.ts';
  import { PRESET_IDS, profileSeries, type PresetId } from '../lib/presets.ts';
  import { hasTrack, sportLabel } from '../lib/activity.ts';
  import { layerName, newChartLayer, newRouteLayer, newStatsLayer, newTextLayer, type Layer } from '../lib/model.ts';
  import { defaultFields } from '../lib/stats.ts';
  import { pickFiles } from '../lib/files.ts';
  import { t } from '../lib/i18n.ts';
  import LayerProps from './LayerProps.svelte';
  import Icon, { type IconName } from './Icon.svelte';

  const ICONS: Record<Layer['type'], IconName> = { image: 'image', route: 'route', stats: 'stats', chart: 'chart', text: 'text' };
  const reversed = $derived([...app.doc.layers].reverse());

  async function addImage() {
    const files = await pickFiles('image/*', true);
    if (files.length) await addOverlays(files);
  }
  function preset(id: PresetId) {
    applyPreset(id);
    notify(t.presetApplied);
  }
  function addChart() {
    const c = newChartLayer(profileSeries(app.activity));
    c.y = 0.85;
    addLayer(c);
  }
  function addText() {
    const a = app.activity;
    const tl = newTextLayer(a?.name.trim() || (a ? sportLabel(a.sport) : t.defaultTitle));
    tl.y = 0.15;
    addLayer(tl);
  }
</script>

{#if app.layer}
  <LayerProps />
{/if}

<section>
  <h3>{t.presetsTitle} <small>{t.presetsNote}</small></h3>
  <div class="chips">
    {#each PRESET_IDS as id (id)}
      <button type="button" class="chip" title={t.presets[id][1]} onclick={() => preset(id)}>{t.presets[id][0]}</button>
    {/each}
  </div>
  {#if !app.activity}
    <p class="hint">{t.noActivityHint}</p>
  {/if}
</section>

<section>
  <h3>{t.add}</h3>
  <div class="add-grid">
    <button type="button" onclick={addImage}><Icon name="image" /><span>{t.addImage}</span></button>
    <button type="button" onclick={() => addLayer(newRouteLayer())} disabled={!hasTrack(app.activity)}><Icon name="route" /><span>{t.addRoute}</span></button>
    <button type="button" onclick={() => addLayer(newStatsLayer(defaultFields(app.activity, 3), 1))}><Icon name="stats" /><span>{t.addStats}</span></button>
    <button type="button" onclick={addChart} disabled={!app.activity}><Icon name="chart" /><span>{t.addChart}</span></button>
    <button type="button" onclick={addText}><Icon name="text" /><span>{t.addText}</span></button>
  </div>
</section>

<section>
  <h3>{t.layersTitle} <small>{t.layersNote}</small></h3>
  {#if !reversed.length}
    <p class="hint">{t.noLayers}</p>
  {/if}
  <ul class="layer-list">
    {#each reversed as l (l.id)}
      <li class:sel={l.id === app.selected} class:off={l.hidden}>
        <button type="button" class="layer-name" onclick={() => ((app.selected = app.selected === l.id ? null : l.id), (app.cell = null))}>
          <Icon name={ICONS[l.type]} size={18} />
          <span>{layerName(l)}</span>
        </button>
        <button type="button" class="icon-btn" title={l.hidden ? t.show : t.hide} aria-label={l.hidden ? t.show : t.hide} onclick={() => (l.hidden = !l.hidden)}>
          <Icon name={l.hidden ? 'eyeOff' : 'eye'} size={18} />
        </button>
      </li>
    {/each}
  </ul>
</section>
