<script lang="ts">
  import PdfPreviewControl from '#lib/components/PdfPreviewControl.svelte';

  export let blob: Blob;
  export let fileName: string;

  $: file = blob && fileName ? new File([blob], fileName, { type: 'application/pdf' }) : null;
</script>

{#if file}
  <PdfPreviewControl {file} />
{/if}
