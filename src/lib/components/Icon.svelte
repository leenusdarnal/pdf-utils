<script lang="ts">
  import { resolve } from '$app/paths';

  type IconName =
    | 'brand-file'
    | 'view'
    | 'organize'
    | 'merge'
    | 'split'
    | 'text'
    | 'images'
    | 'extract'
    | 'watermark'
    | 'sun'
    | 'moon'
    | 'shield';

  export let name: IconName;
  export let className = 'size-5';
</script>

<svg class={className} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
  <use href={`${resolve('/icons.svg')}#icon-${name}`} />
</svg>
