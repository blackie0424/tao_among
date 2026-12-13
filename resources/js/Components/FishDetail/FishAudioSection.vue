<template>
  <div class="bg-paper-raised border border-rule-strong p-6 space-y-4">
    <h2 class="text-elder-name font-bold text-elder-text">發音</h2>

    <ul v-if="showSpellingRows" class="divide-y divide-rule">
      <li
        v-for="row in rows"
        :key="row.name"
        data-testid="audio-spelling-row"
        class="flex min-h-touch-primary flex-wrap items-center gap-x-3 gap-y-1 py-2"
      >
        <span data-testid="spelling" class="min-w-0 break-words font-serif text-elder-name font-bold text-elder-text">{{ row.name }}</span>
        <!-- 名稱所屬的部落（田調人員與管理者才有）：每個標籤各自播那一組（部落、名稱）的錄音 -->
        <template v-if="row.tags.length">
          <span v-for="tag in row.tags" :key="tag.tribe" data-testid="tribe-item" class="inline-flex items-center gap-1">
            <span data-testid="tribe-tag" class="rounded border border-rule px-1 text-elder-aux capitalize text-elder-subtext">{{ tag.tribe }}</span>
            <Volume v-if="tag.audio" :audioUrl="tag.audio.url" :audioId="tag.audio.id" />
            <span v-else data-testid="no-recording" class="text-elder-body text-elder-subtext">還沒有錄音</span>
          </span>
        </template>
        <template v-else>
          <Volume v-if="row.audio" :audioUrl="row.audio.url" :audioId="row.audio.id" />
          <span v-else data-testid="no-recording" class="text-elder-body text-elder-subtext">還沒有錄音</span>
        </template>
      </li>
    </ul>

    <div v-else-if="showCurrentFile" class="flex items-center gap-4 p-4 border border-rule">
      <Volume :audioUrl="fish.audio_url" />
      <span class="text-elder-body text-elder-text">目前發音檔</span>
    </div>

    <p v-else class="text-elder-body text-elder-subtext">尚無發音資料</p>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import Volume from '@/Components/UI/Volume.vue'
import { pickNameRows } from '@/utils/fishSpellings'

const props = defineProps({
  fish: { type: Object, required: true },
})

// 每個名稱一列（見 pickNameRows）；audio 為 null 表示這個名稱（或這個部落標籤）沒有可播的錄音
const rows = computed(() => pickNameRows(props.fish))
const hasAnyRecording = computed(() => rows.value.some((row) => row.audio || row.tags.some((tag) => tag.audio)))
// 舊資料：錄音都還沒對應到名稱、魚卻有目前發音檔時，沿用一列「目前發音檔」（至少一個名稱有錄音就不用）
const showCurrentFile = computed(() => !hasAnyRecording.value && !!props.fish.audio_url)
const showSpellingRows = computed(() => rows.value.length > 0 && !showCurrentFile.value)
</script>
