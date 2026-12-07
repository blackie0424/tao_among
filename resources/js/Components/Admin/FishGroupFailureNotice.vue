<template>
  <div class="text-elder-aux text-red-700">
    <p>{{ message }}</p>
    <button
      type="button"
      data-testid="failure-recheck"
      class="mt-1 min-h-touch-secondary rounded-lg border border-red-700 px-3 text-elder-aux text-red-700"
      @click="$emit('recheck')"
    >
      {{ recheckLabel }}
    </button>
  </div>
</template>

<script setup>
defineProps({
  message: { type: String, required: true },
  recheckLabel: { type: String, default: '重新確認' },
})
defineEmits(['recheck'])
</script>
