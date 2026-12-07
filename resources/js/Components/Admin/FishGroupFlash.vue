<template>
  <div class="mb-4 space-y-2">
    <!-- 提示區要一開始就在畫面上，報讀軟體才會念出之後出現的文字 -->
    <div role="status" data-testid="fish-group-status">
      <p
        v-if="flash.success"
        class="border border-rule-strong border-l-4 border-l-brand bg-paper-raised px-4 py-3 text-elder-body text-elder-text"
      >
        {{ flash.success }}
      </p>
    </div>
    <div role="alert" data-testid="fish-group-alert">
      <p
        v-if="flash.error"
        class="border border-rule-strong border-l-4 border-l-red-700 bg-paper-raised px-4 py-3 text-elder-body text-red-700"
      >
        {{ flash.error }}
      </p>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { usePage } from '@inertiajs/vue3'

// 沿用 HandleInertiaRequests 共享的 flash.success／flash.error
const page = usePage()
const flash = computed(() => page.props.flash ?? {})
</script>
