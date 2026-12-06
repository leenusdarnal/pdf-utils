<script lang="ts">
  export let label: string;
  export let value = 0;
  export let ariaLabel = 'PDF operation progress';
  export let onCancel: (() => void) | null = null;
</script>

<div class="flex items-center gap-3" aria-label={ariaLabel}>
  <div class="min-w-0 flex-1">
    <div class="mb-1 flex items-center justify-between text-[10px] text-muted">
      <span class="truncate">{label}</span>
      <span>{Math.max(0, Math.min(100, value))}%</span>
    </div>
    <div
      class="h-2 overflow-hidden rounded-full bg-line"
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuemin="0"
      aria-valuemax="100"
      aria-valuenow={Math.max(0, Math.min(100, value))}
    >
      <div
        class="h-full bg-brand-600 transition-[width]"
        style={'width:' + Math.max(0, Math.min(100, value)) + '%'}
      ></div>
    </div>
  </div>
  {#if onCancel}
    <button
      type="button"
      class="shrink-0 rounded-lg border border-line bg-surface px-3 py-2 text-[10px] font-semibold text-muted hover:border-danger-300 hover:text-danger-700"
      onclick={onCancel}
    >
      Cancel
    </button>
  {/if}
</div>
