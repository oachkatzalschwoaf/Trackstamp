<script lang="ts" generics="T extends string | number | boolean">
  interface Props {
    options: { value: T; label: string }[];
    value: T;
    onchange: (v: T) => void;
    disabled?: boolean;
    label?: string;
  }
  let { options, value, onchange, disabled = false, label }: Props = $props();
</script>

<div class="seg" role="group" aria-label={label}>
  {#each options as o (String(o.value))}
    <button type="button" class:on={o.value === value} aria-pressed={o.value === value} {disabled} onclick={() => onchange(o.value)}>
      {o.label}
    </button>
  {/each}
</div>
