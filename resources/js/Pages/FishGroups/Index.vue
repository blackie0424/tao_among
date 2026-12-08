<template>
  <Head title="依總稱分組 | among" />
  <FishAppLayout pageTitle="依總稱分組" mobileBackUrl="/" mobileBackText="首頁">
    <h1 class="font-serif text-elder-title text-elder-text">依總稱分組</h1>
    <p class="mb-4 mt-1 text-elder-body text-elder-subtext">
      叫法相同或相近的魚放在一起。左右滑看同一組的魚，點下方露出的一條看各部落的分類。
    </p>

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
        :tribe-count="tribe_count"
        :front-id="frontId"
        :reduced-motion="reducedMotion"
        @toggle="toggleNote"
      />

      <details
        v-if="ungrouped.length"
        data-testid="group-ungrouped"
        :open="isOpen(UNGROUPED_KEY)"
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
            :tribe-count="tribe_count"
            :note-front="frontId === item.id"
            :reduced-motion="reducedMotion"
            @toggle="toggleNote"
          />
        </div>
      </details>
    </div>
  </FishAppLayout>
</template>

<script setup>
import { ref } from 'vue'
import { Head } from '@inertiajs/vue3'
import FishAppLayout from '@/Layouts/FishAppLayout.vue'
import FishGroupRow from '@/Components/FishGroups/FishGroupRow.vue'
import FishStackCard from '@/Components/FishGroups/FishStackCard.vue'
import { UNGROUPED_KEY, useFishGroupExpansion } from '@/composables/useFishGroupExpansion'

const props = defineProps({
  // [{ id, name, fish_count, fish: [{ id, name, image_url, tribal_classifications }] }]，後端已排好、只含有魚的總稱
  groups: { type: Array, default: () => [] },
  // [{ id, name, image_url, tribal_classifications }]
  ungrouped: { type: Array, default: () => [] },
  // 全部部落數，算「其他 N 個部落還沒有紀錄」
  tribe_count: { type: Number, default: 6 },
})

const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

// 整頁同時只有一張便利貼在前；不記憶，載入時都是照片在前
const frontId = ref(null)
const announcement = ref('')

const allFish = [...props.groups.flatMap((group) => group.fish), ...props.ungrouped]
const nameOf = (id) => allFish.find((item) => item.id === id)?.name ?? ''

const toggleNote = (id) => {
  frontId.value = frontId.value === id ? null : id
  announcement.value = frontId.value === id ? `${nameOf(id)}的部落分類` : `${nameOf(id)}的照片`
}

const { isOpen, setOpen } = useFishGroupExpansion(props.ungrouped.length ? [UNGROUPED_KEY] : [])

// 收合未分組時，裡面在前的便利貼換回照片在前
const onUngroupedToggle = (open) => {
  setOpen(UNGROUPED_KEY, open)
  if (!open && props.ungrouped.some((item) => item.id === frontId.value)) frontId.value = null
}
</script>
