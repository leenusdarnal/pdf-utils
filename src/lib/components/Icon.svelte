<script lang="ts">
  const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');

  type IconName =
    | 'brand-file'
    | 'view'
    | 'organize'
    | 'merge'
    | 'split'
    | 'text'
    | 'upload'
    | 'file-image'
    | 'image-stack'
    | 'image-down'
    | 'extract'
    | 'watermark'
    | 'sun'
    | 'moon'
    | 'shield'
    | 'compress'
    | 'ocr'
    | 'chevron-left'
    | 'chevron-right'
    | 'plus'
    | 'minus'
    | 'x'
    | 'pdf-text'
    | 'compare'
    | 'repair'
    | 'unlock'
    | 'annotate'
    | 'reorder'
    | 'nup'
    | 'text-image';

  export let name: IconName;
  export let className = 'size-5';

  const iconsWithoutScale = new Set<IconName>([
    'text',
    'upload',
    'chevron-left',
    'chevron-right',
    'plus',
    'minus',
    'x'
  ]);
</script>

<svg
  class={className}
  viewBox="0 0 24 24"
  aria-hidden="true"
  focusable="false"
  fill="none"
  stroke="currentColor"
  stroke-width="1.8"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <g transform={iconsWithoutScale.has(name) ? undefined : 'translate(2 2) scale(0.83)'}>
    <use href={`${basePath}/icons.svg?v=2#icon-${name}`} />
  </g>
</svg>
