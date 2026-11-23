<script lang="ts">
  import { t } from '../lib/i18n.ts';

  interface Props {
    label: string;
    value: string | null;
    onchange: (v: string | null) => void;
    /** offer "none" (transparent / off) */
    none?: string;
  }
  let { label, value, onchange, none }: Props = $props();
  const SWATCHES = ['#ffffff', '#000000', '#fc4c02', '#ffd166', '#06d6a0', '#3aa7ff', '#ef476f', '#1b2a3a'];
</script>

<div class="color-field">
  <span class="field-label">{label}</span>
  <div class="swatches">
    {#if none}
      <button type="button" class="swatch none" class:on={value === null} title={none} aria-label={none} onclick={() => onchange(null)}></button>
    {/if}
    {#each SWATCHES as c (c)}
      <button
        type="button"
        class="swatch"
        class:on={value?.toLowerCase() === c}
        style:background={c}
        title={c}
        aria-label={c}
        onclick={() => onchange(c)}
      ></button>
    {/each}
    <input type="color" value={value ?? '#ffffff'} aria-label={t.ownColor(label)} oninput={(e) => onchange(e.currentTarget.value)} />
  </div>
</div>
