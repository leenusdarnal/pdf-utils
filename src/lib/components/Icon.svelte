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
    | 'shield';

  export let name: IconName;
  export let className = 'size-5';
</script>

<svg class={className} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
  <use href={`${basePath}/icons.svg#icon-${name}`} />
</svg>
