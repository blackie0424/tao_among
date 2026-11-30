<template>
  <!-- #232 我的圖鑑：#247 起是看過的魚（釣起就收），依收集時間編第 N 條；每條列自己在自己部落記的三題。
       寫好（至少一題有答）的卡照常顯示、按鈕「改我的說法」；還沒寫的卡照片灰階、字是灰的、按鈕「寫我的說法」。
       兩個按鈕都發出 edit（魚編號），「關閉」或 Esc 發出 close -->
  <div
    data-testid="collection"
    role="dialog"
    aria-modal="true"
    aria-labelledby="island-collection-title"
    class="fixed inset-0 z-30 flex items-end justify-center bg-black/40 p-3 min-[801px]:items-center"
    @keydown.esc="emit('close')"
  >
    <div class="max-h-full w-full max-w-xl overflow-y-auto rounded-island bg-island-sea p-4">
      <!-- #238 AC 4：標題第一行角色名、第二行自己的部落與條數 -->
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <h2 id="island-collection-title" class="text-elder-title font-extrabold">
            {{ characterName }} 的圖鑑
          </h2>
          <p data-testid="collection-summary" class="text-elder-aux text-island-muted">
            {{ islandTribeLabel(tribe) }}・已收集 {{ entries.length }} 條・寫好
            {{ writtenCount }} 條
          </p>
        </div>
        <button ref="closeButton" type="button" :class="secondaryButton" @click="emit('close')">
          關閉
        </button>
      </div>

      <p v-if="entries.length === 0" class="mt-4 text-elder-body">還沒有魚，去海邊找一條</p>
      <ul v-else class="mt-3 space-y-2">
        <li
          v-for="entry in entries"
          :key="entry.fish_id"
          data-testid="collection-card"
          class="rounded-island bg-white p-3"
        >
          <div class="flex gap-3">
            <img
              :src="entry.fish.image_url"
              :alt="`第 ${entry.number} 條`"
              width="96"
              height="72"
              class="aspect-[4/3] w-24 flex-none rounded-island bg-island-line object-cover"
              :class="{ grayscale: !entry.written }"
            />
            <div class="min-w-0">
              <p
                class="text-elder-body font-extrabold"
                :class="entry.written ? 'text-island-accent' : 'text-island-muted'"
              >
                第 {{ entry.number }} 條
              </p>
              <dl class="text-elder-aux">
                <div v-for="(label, key) in LABELS" :key="key" class="flex gap-2">
                  <dt class="text-island-muted">{{ label }}</dt>
                  <dd v-if="entry.written" class="font-bold">
                    {{ entry.my[key] || NOT_RECORDED }}
                  </dd>
                  <dd v-else class="font-bold text-island-muted">{{ NOT_WRITTEN }}</dd>
                </div>
              </dl>
            </div>
          </div>
          <button
            type="button"
            :class="[entry.written ? secondaryButton : primaryButton, 'mt-2 w-full']"
            @click="emit('edit', entry.fish_id)"
          >
            {{ entry.written ? '改我的說法' : '寫我的說法' }}
          </button>
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { NOT_RECORDED } from '@/island3d/fishTalk'
import { islandTribeLabel } from '@/constants/island'

const props = defineProps({
  // 圖鑑（collection）：[{ fish_id, number, my }]，依編號
  collection: { type: Array, required: true },
  // 魚編號 → 魚（照片）
  fishById: { type: Map, required: true },
  // #238 標題用：角色名與角色自己的部落
  characterName: { type: String, required: true },
  tribe: { type: String, required: true },
})
const emit = defineEmits(['close', 'edit'])

const LABELS = { name: '叫法', food_category: '分類', processing_method: '處理' }
// #247 還沒寫的卡三題都寫這句
const NOT_WRITTEN = '還沒寫'
const secondaryButton =
  'flex min-h-touch-primary items-center justify-center rounded-island border-2 border-island-line bg-white px-4 text-elder-body font-bold'
const primaryButton =
  'flex min-h-touch-primary items-center justify-center rounded-island bg-island-accent px-4 text-elder-body font-bold text-white'
const closeButton = ref(null)

// 寫好＝自己部落這條魚的三題至少一題有答（空字串當成沒答，#247 AC 10）
const isWritten = (my) => Object.keys(LABELS).some((key) => Boolean(my?.[key]))

// 魚清單裡找不到的（軟刪除後還沒重新整理）不列、不算
const entries = computed(() =>
  props.collection
    .map((entry) => ({
      ...entry,
      fish: props.fishById.get(entry.fish_id),
      written: isWritten(entry.my),
    }))
    .filter((entry) => entry.fish)
)
const writtenCount = computed(() => entries.value.filter((entry) => entry.written).length)

onMounted(() => closeButton.value?.focus())
</script>
