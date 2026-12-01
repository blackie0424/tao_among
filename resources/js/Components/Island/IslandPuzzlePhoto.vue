<template>
  <!-- #254 拼圖照片（#239 抽出，圖鑑格子與記錄視窗共用）：4:3 設在外框（照片壞掉也維持底色），
       照片整張放進框裡、不裁切；分三塊（左叫法、中分類、右處理），沒寫的那塊蓋白霧（看得到輪廓） -->
  <span
    data-testid="photo-frame"
    class="relative block aspect-[4/3] overflow-hidden rounded-island bg-island-line"
  >
    <img
      v-if="!broken"
      :src="imageUrl"
      alt=""
      class="h-full w-full object-contain"
      @error="broken = true"
    />
    <template v-for="(key, index) in PUZZLE_KEYS" :key="key">
      <span
        v-if="!hasAnswer(answers, key)"
        data-testid="photo-fog"
        :data-piece="key"
        aria-hidden="true"
        class="absolute inset-y-0 w-1/3 bg-white/75"
        :class="PIECE_POSITIONS[index]"
      />
    </template>
  </span>
</template>

<script>
// 拼圖三塊對應的題目，依位置（叫法、分類、處理）
export const PUZZLE_KEYS = ['name', 'food_category', 'processing_method']
// 有寫＝這一題有選或有填（選「我不知道」也算；null、空字串當成沒寫）
export const hasAnswer = (answers, key) => Boolean(answers?.[key])
// 三題都有答（#254 完成、#284 先寫才能問家人）
export const isRecordComplete = (answers) => PUZZLE_KEYS.every((key) => hasAnswer(answers, key))
</script>

<script setup>
import { ref, watch } from 'vue'

const props = defineProps({
  imageUrl: { type: String, default: null },
  // 三題的答案：{ name, food_category, processing_method }
  answers: { type: Object, default: null },
})

const PIECE_POSITIONS = ['left-0', 'left-1/3', 'left-2/3']
// 照片打不開：只留外框底色，不顯示破圖；換照片時重試
const broken = ref(false)
watch(
  () => props.imageUrl,
  () => (broken.value = false)
)
</script>
