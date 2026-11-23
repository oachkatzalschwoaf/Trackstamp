<script lang="ts">
  import { app, duplicateLayer, fitImageLayer, moveLayer, removeLayer } from '../lib/state.svelte.ts';
  import { layerName, DARK, type Align, type StatsLayer } from '../lib/model.ts';
  import { STAT_KEYS, defaultFields, statLabel, statValue, type StatKey } from '../lib/stats.ts';
  import { SERIES_KEYS, hasSeries, seriesLabel, type SeriesKey } from '../lib/activity.ts';
  import { FONTS, FONT_IDS, type FontId } from '../lib/fonts.ts';
  import { SYMBOLS, SYMBOL_IDS, symbolLabel } from '../lib/symbols.ts';
  import { t } from '../lib/i18n.ts';
  import Slider from './Slider.svelte';
  import Seg from './Seg.svelte';
  import ColorField from './ColorField.svelte';
  import Icon from './Icon.svelte';

  const l = $derived(app.layer);
  const a = $derived(app.activity);
  const ALIGN: { value: Align; label: string }[] = [
    { value: 'left', label: t.left },
    { value: 'center', label: t.center },
    { value: 'right', label: t.right },
  ];
  const pct = (v: number) => `${Math.round(v * 100)} %`;

  function setFieldCount(s: StatsLayer, n: number) {
    const keys = defaultFields(a, n);
    s.fields = keys.map((key) => s.fields.find((f) => f.key === key) ?? { key, label: '', value: '' });
    if (n >= 4 && s.columns === 1) s.columns = n === 4 ? 2 : 3;
  }
  function addField(s: StatsLayer) {
    const used = new Set(s.fields.map((f) => f.key));
    const key = STAT_KEYS.find((k) => !used.has(k) && statValue(k, a) !== null) ?? 'custom';
    s.fields.push({ key, label: '', value: '' });
  }
  function moveField(s: StatsLayer, i: number, dir: number) {
    const j = i + dir;
    if (j < 0 || j >= s.fields.length) return;
    const [f] = s.fields.splice(i, 1);
    s.fields.splice(j, 0, f!);
  }
</script>

{#if l}
  <section class="props">
    <div class="props-head">
      <h3>{layerName(l)}</h3>
      <button type="button" class="icon-btn" title={t.deselect} aria-label={t.deselect} onclick={() => (app.selected = null)}><Icon name="close" /></button>
    </div>
    <div class="toolbar">
      <button type="button" class="icon-btn" title={t.toFront} aria-label={t.toFront} onclick={() => moveLayer(l.id, 1)}><Icon name="up" /></button>
      <button type="button" class="icon-btn" title={t.toBack} aria-label={t.toBack} onclick={() => moveLayer(l.id, -1)}><Icon name="down" /></button>
      <button type="button" class="icon-btn" title={t.centerH} aria-label={t.centerH} onclick={() => (l.x = 0.5)}><Icon name="center" /></button>
      <button type="button" class="icon-btn" title={t.duplicate} aria-label={t.duplicate} onclick={() => duplicateLayer(l.id)}><Icon name="copy" /></button>
      <button type="button" class="icon-btn danger" title={t.delete} aria-label={t.delete} onclick={() => removeLayer(l.id)}><Icon name="trash" /></button>
    </div>

    {#if l.type === 'text'}
      <label class="field">{t.text} <textarea rows="2" bind:value={l.text}></textarea></label>
      <div class="row">
        <label class="field">{t.font}
          <select value={l.font} onchange={(e) => (l.font = e.currentTarget.value as FontId)}>
            {#each FONT_IDS as f (f)}<option value={f}>{FONTS[f].label}</option>{/each}
          </select>
        </label>
        <label class="check"><input type="checkbox" bind:checked={l.upper} /> {t.upper}</label>
      </div>
      <div class="field-count" role="group" aria-label={t.symbol}>
        <span class="field-label">{t.symbol}</span>
        <button type="button" class="chip symbol" class:on={!l.symbol} title={t.noSymbol} aria-label={t.noSymbol} aria-pressed={!l.symbol} onclick={() => (l.symbol = null)}>
          <Icon name="close" size={18} />
        </button>
        {#each SYMBOL_IDS as id (id)}
          {@const g = SYMBOLS[id]}
          <button type="button" class="chip symbol" class:on={l.symbol === id} title={symbolLabel(id)} aria-label={symbolLabel(id)} aria-pressed={l.symbol === id} onclick={() => (l.symbol = id)}>
            <svg viewBox="{g.box[0]} {g.box[1]} {g.box[2] - g.box[0]} {g.box[3] - g.box[1]}" height="20" aria-hidden="true">
              {#if g.fill}<path d={g.fill} fill="currentColor" fill-rule="evenodd" />{/if}
              {#if g.stroke}<path d={g.stroke} fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />{/if}
            </svg>
          </button>
        {/each}
      </div>
      <Slider label={t.fontSize} min={24} max={220} value={l.size} oninput={(v) => (l.size = v)} />
      <Seg label={t.align} options={ALIGN} value={l.align} onchange={(v) => (l.align = v)} />
      <ColorField label={t.textColor} value={l.color} onchange={(v) => (l.color = v ?? '#ffffff')} />
      <ColorField label={t.box} none={t.noBox} value={l.box} onchange={(v) => (l.box = v)} />
      {#if l.box}
        <Slider label={t.boxOpacity} min={0.1} max={1} step={0.05} value={l.boxOpacity} format={pct} oninput={(v) => (l.boxOpacity = v)} />
      {:else}
        <button type="button" class="link" onclick={() => (l.box = DARK)}>{t.stravaBox}</button>
      {/if}
    {:else if l.type === 'stats'}
      <div class="field-count">
        <span class="field-label">{t.fields}</span>
        {#each [1, 2, 3, 4, 6] as n (n)}
          <button type="button" class="chip" class:on={l.fields.length === n} onclick={() => setFieldCount(l, n)}>{n}</button>
        {/each}
      </div>
      <ul class="fields">
        {#each l.fields as f, i (i)}
          <li>
            <div class="field-row">
              <select value={f.key} aria-label={t.valueN(i + 1)} onchange={(e) => ((f.key = e.currentTarget.value as StatKey), (f.value = ''))}>
                {#each STAT_KEYS as k (k)}
                  <option value={k}>{statLabel(k)}{statValue(k, a) ? ` – ${statValue(k, a)}` : ''}</option>
                {/each}
                <option value="custom">{t.customValue}</option>
              </select>
              <button type="button" class="icon-btn" aria-label={t.moveUp} disabled={i === 0} onclick={() => moveField(l, i, -1)}><Icon name="up" size={18} /></button>
              <button type="button" class="icon-btn" aria-label={t.moveDown} disabled={i === l.fields.length - 1} onclick={() => moveField(l, i, 1)}><Icon name="down" size={18} /></button>
              <button type="button" class="icon-btn" aria-label={t.removeField} onclick={() => l.fields.splice(i, 1)}><Icon name="trash" size={18} /></button>
            </div>
            <div class="field-row">
              <input aria-label={t.labelN(i + 1)} placeholder={f.key === 'custom' ? t.labelPlaceholder : statLabel(f.key)} bind:value={f.label} />
              <input aria-label={t.valueN(i + 1)} placeholder={statValue(f.key, a) ?? t.valuePlaceholder} bind:value={f.value} />
            </div>
          </li>
        {/each}
      </ul>
      <button type="button" class="secondary" onclick={() => addField(l)}><Icon name="plus" size={18} /> {t.addField}</button>
      <Seg label={t.columns} options={[1, 2, 3, 4].map((n) => ({ value: n, label: `${n}` }))} value={l.columns} onchange={(v) => (l.columns = v)} />
      <Seg label={t.align} options={ALIGN} value={l.align} onchange={(v) => (l.align = v)} />
      <div class="row">
        <label class="field">{t.font}
          <select value={l.font} onchange={(e) => (l.font = e.currentTarget.value as FontId)}>
            {#each FONT_IDS as f (f)}<option value={f}>{FONTS[f].label}</option>{/each}
          </select>
        </label>
        <label class="check"><input type="checkbox" bind:checked={l.labels} /> {t.labels}</label>
      </div>
      <Slider label={t.numberSize} min={24} max={160} value={l.size} oninput={(v) => (l.size = v)} />
      <Slider label={t.lineSpacing} min={0} max={2.5} step={0.05} value={l.spacing} format={(v) => v.toFixed(2)} oninput={(v) => (l.spacing = v)} />
      <ColorField label={t.color} value={l.color} onchange={(v) => (l.color = v ?? '#ffffff')} />
    {:else if l.type === 'route'}
      <ColorField label={t.lineColor} value={l.color} onchange={(v) => (l.color = v ?? '#fc4c02')} />
      <Slider label={t.lineWidth} min={1} max={40} step={0.5} value={l.width} format={(v) => v.toFixed(1)} oninput={(v) => (l.width = v)} />
      <ColorField label={t.outline} none={t.none} value={l.outline} onchange={(v) => (l.outline = v)} />
      <label class="check"><input type="checkbox" bind:checked={l.markers} /> {t.markers}</label>
    {:else if l.type === 'chart'}
      <label class="field">{t.data}
        <select value={l.series} onchange={(e) => (l.series = e.currentTarget.value as SeriesKey)}>
          {#each SERIES_KEYS as k (k)}
            <option value={k} disabled={!hasSeries(a, k)}>{seriesLabel(k)}{hasSeries(a, k) ? '' : ` ${t.noData}`}</option>
          {/each}
        </select>
      </label>
      <Seg
        label={t.xAxis}
        options={[
          { value: 'dist', label: t.distance },
          { value: 'time', label: t.time },
        ]}
        value={l.axis}
        onchange={(v) => (l.axis = v)}
      />
      <ColorField label={t.lineColor} value={l.color} onchange={(v) => (l.color = v ?? '#fc4c02')} />
      <div class="row">
        <label class="check"><input type="checkbox" bind:checked={l.fill} /> {t.fill}</label>
        <label class="check"><input type="checkbox" bind:checked={l.marker} /> {t.peak}</label>
      </div>
      {#if l.marker}
        <ColorField label={t.markerColor} value={l.text} onchange={(v) => (l.text = v ?? '#ffffff')} />
      {/if}
      <Slider label={t.width} min={200} max={2000} step={10} value={l.w} oninput={(v) => (l.w = v)} />
      <Slider label={t.height} min={60} max={900} step={10} value={l.h} oninput={(v) => (l.h = v)} />
      <Slider label={t.lineStrength} min={1} max={20} step={0.5} value={l.line} format={(v) => v.toFixed(1)} oninput={(v) => (l.line = v)} />
    {:else if l.type === 'image'}
      <label class="check"><input type="checkbox" bind:checked={l.trim} /> {t.trim}</label>
      <label class="check"><input type="checkbox" bind:checked={l.knockout} /> {t.knockout}</label>
      {#if l.knockout}
        <Slider label={t.tolerance} min={0} max={160} value={l.tolerance} oninput={(v) => (l.tolerance = v)} />
      {/if}
      <ColorField label={t.tint} none={t.originalColors} value={l.tint} onchange={(v) => (l.tint = v)} />
      <button type="button" class="secondary" onclick={() => (fitImageLayer(l, 1), (l.x = 0.5), (l.y = 0.5), (l.rot = 0))}>{t.fitImage}</button>
    {/if}

    <h4>{t.position}</h4>
    <Slider label={t.size} min={-3.5} max={3} step={0.01} value={Math.log2(Math.max(l.scale, 0.03))} format={() => `${Math.round(l.scale * 100)} %`} oninput={(v) => (l.scale = 2 ** v)} />
    <Slider label={t.rotation} min={-180} max={180} value={l.rot} format={(v) => `${Math.round(v)}°`} oninput={(v) => (l.rot = v)} />
    <Slider label={t.opacity} min={0.05} max={1} step={0.05} value={l.opacity} format={pct} oninput={(v) => (l.opacity = v)} />
    <label class="check"><input type="checkbox" bind:checked={l.shadow} /> {t.shadow}</label>
  </section>
{/if}
