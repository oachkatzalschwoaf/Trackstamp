<script lang="ts">
  interface Props {
    label: string;
    value: number;
    min: number;
    max: number;
    step?: number;
    format?: (v: number) => string;
    oninput: (v: number) => void;
  }
  let { label, value, min, max, step = 1, format = (v) => String(Math.round(v)), oninput }: Props = $props();
</script>

<label class="slider">
  <span class="slider-head">{label}<output>{format(value)}</output></span>
  <input type="range" {min} {max} {step} {value} oninput={(e) => oninput(Number(e.currentTarget.value))} />
</label>
