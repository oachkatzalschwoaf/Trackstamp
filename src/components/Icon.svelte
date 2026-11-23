<script module lang="ts">
  /** Own line drawings on a 24 × 24 grid. */
  const PATHS = {
    undo: 'M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
    redo: 'M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3',
    plus: 'M12 5v14M5 12h14',
    trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
    eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    eyeOff: 'M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3 3.9M6.6 6.6C3.7 8.4 2 12 2 12s3.5 7 10 7a9.6 9.6 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2',
    up: 'M12 19V5M6 11l6-6 6 6',
    down: 'M12 5v14M6 13l6 6 6-6',
    left: 'M19 12H5M11 6l-6 6 6 6',
    right: 'M5 12h14M13 6l6 6-6 6',
    copy: 'M8 8h12v12H8zM16 8V4H4v12h4',
    share: 'M12 3v12M7 8l5-5 5 5M5 13v7h14v-7',
    download: 'M12 3v12M7 10l5 5 5-5M5 21h14',
    image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15 9.5h1',
    route: 'M5 19c4 0 3-6 7-6s3-7 7-8M5 19h.01M19 5h.01',
    chart: 'M3 20h18M3 16l5-7 4 4 5-8 4 6',
    text: 'M5 7V4h14v3M12 4v16M9 20h6',
    stats: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
    layers: 'M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5',
    frame: 'M4 4h16v16H4zM4 15l4-4 4 4 3-3 5 5',
    pulse: 'M3 12h4l3-8 4 16 3-8h4',
    center: 'M12 3v18M7 8h10v8H7z',
    file: 'M6 3h8l4 4v14H6zM14 3v4h4',
    close: 'M6 6l12 12M18 6L6 18',
    upload: 'M12 15V3M7 8l5-5 5 5M4 15v6h16v-6',
    expand: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
    shrink: 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5',
  } as const;
  export type IconName = keyof typeof PATHS;
</script>

<script lang="ts">
  let { name, size = 22 }: { name: IconName; size?: number } = $props();
</script>

<svg
  viewBox="0 0 24 24"
  width={size}
  height={size}
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  <path d={PATHS[name]} />
</svg>
