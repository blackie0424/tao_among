<template>
  <div data-testid="fish-group-list">
    <p
      v-if="!groups.length"
      data-testid="groups-empty"
      class="mb-4 text-elder-body text-elder-text"
    >
      還沒有分組，田調人員建立後會出現在這裡
    </p>

    <!-- 換位後念出新內容；前一張自動換回時不念 -->
    <p data-testid="flip-announcer" aria-live="polite" class="sr-only">{{ announcement }}</p>

    <div class="border-b border-rule">
      <FishGroupRow
        v-for="group in groups"
        :key="group.id"
        :group="group"
        :tribe-count="tribeCount"
        :front-id="frontId"
        :reduced-motion="reducedMotion"
        @toggle="toggleNote"
      />

      <details
        v-if="ungrouped.length"
        data-testid="group-ungrouped"
        :open="ungroupedOpen"
        class="group border-t border-rule"
        @toggle="onUngroupedToggle($event.target.open)"
      >
        <summary
          :aria-label="`未分組，${ungrouped.length} 條`"
          class="flex min-h-touch-primary cursor-pointer list-none items-center justify-between gap-3 py-1 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/30 [&::-webkit-details-marker]:hidden"
        >
          <span class="text-elder-name text-elder-subtext"
            >未分組（{{ ungrouped.length }} 條）</span
          >
          <svg
            aria-hidden="true"
            class="h-6 w-6 flex-shrink-0 text-elder-subtext transition-transform group-open:rotate-90"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            viewBox="0 0 24 24"
          >
            <path d="M9 6l6 6-6 6" />
          </svg>
        </summary>
        <div data-testid="ungrouped-list" class="mb-4 grid max-w-sm gap-4">
          <FishStackCard
            v-for="item in ungrouped"
            :key="item.id"
            :fish="item"
            :tribe-count="tribeCount"
            :note-front="frontId === item.id"
            :reduced-motion="reducedMotion"
            @toggle="toggleNote"
          />
        </div>
      </details>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import FishGroupRow from '@/Components/FishGroups/FishGroupRow.vue'
import FishStackCard from '@/Components/FishGroups/FishStackCard.vue'

const props = defineProps({
  // [{ id, name, fish_count, fish: [{ id, name, image_url, tribal_classifications }] }]，後端已排好、只含有魚的總稱
  groups: { type: Array, default: () => [] },
  // [{ id, name, image_url, tribal_classifications }]
  ungrouped: { type: Array, default: () => [] },
  // 全部部落數，算「其他 N 個部落還沒有紀錄」
  tribeCount: { type: Number, default: 6 },
})

const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

// 整頁同時只有一張便利貼在前；不記憶，載入時都是照片在前
const frontId = ref(null)
const announcement = ref('')

const nameOf = (id) =>
  [...props.groups.flatMap((group) => group.fish), ...props.ungrouped].find(
    (item) => item.id === id
  )?.name ?? ''

const toggleNote = (id) => {
  frontId.value = frontId.value === id ? null : id
  announcement.value = frontId.value === id ? `${nameOf(id)}的部落分類` : `${nameOf(id)}的照片`
}

// 未分組預設收合、不記憶：離開看法元件就卸載，回來又是收合
const ungroupedOpen = ref(false)

// 收合未分組時，裡面在前的便利貼換回照片在前
const onUngroupedToggle = (open) => {
  ungroupedOpen.value = open
  if (!open && props.ungrouped.some((item) => item.id === frontId.value)) frontId.value = null
}
</script>
