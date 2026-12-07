<template>
  <div class="fixed inset-0 z-50 flex items-start justify-center bg-elder-text/50 px-4 pt-24">
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="delete-group-title"
      aria-describedby="delete-group-desc"
      class="w-full max-w-md rounded-xl border border-rule-strong bg-paper-raised p-4"
      @keydown.esc="$emit('cancel')"
      @keydown="trapTab"
    >
      <h2 id="delete-group-title" class="font-serif text-elder-name font-bold text-elder-text">
        刪除總稱「{{ groupName }}」？
      </h2>
      <p id="delete-group-desc" class="my-2 text-elder-body text-elder-text">
        底下 {{ fishCount }} 條魚會變成未分組。魚本身、照片和紀錄都不會動。
      </p>
      <div role="alert" data-testid="delete-failure">
        <FishGroupFailureNotice
          v-if="failure"
          :message="failure"
          recheck-label="回到列表確認"
          @recheck="$emit('recheck')"
        />
      </div>
      <div class="mt-3 flex gap-3">
        <button
          ref="cancelButton"
          type="button"
          data-testid="delete-cancel"
          class="min-h-touch-primary flex-1 rounded-lg border-2 border-brand px-4 text-elder-body font-bold text-brand"
          @click="$emit('cancel')"
        >
          取消
        </button>
        <button
          type="button"
          data-testid="delete-confirm"
          :disabled="processing"
          class="min-h-touch-primary flex-1 rounded-lg border-2 border-red-700 bg-red-700 px-4 text-elder-body font-bold text-white disabled:opacity-60"
          @click="$emit('confirm')"
        >
          確認刪除
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import FishGroupFailureNotice from '@/Components/Admin/FishGroupFailureNotice.vue'
import { useDialogFocus } from '@/composables/useDialogFocus'

defineProps({
  groupName: { type: String, required: true },
  fishCount: { type: Number, required: true },
  failure: { type: String, default: '' },
  processing: { type: Boolean, default: false },
})
defineEmits(['cancel', 'confirm', 'recheck'])

// 開啟（setup）時記下焦點、關掉（卸載）後還給「刪除這個總稱」；Tab 只在視窗內循環
const { trapTab } = useDialogFocus()

// 預設停在「取消」，避免誤按 Enter 就刪掉
const cancelButton = ref(null)
onMounted(() => cancelButton.value?.focus())
</script>
