<template>
  <article
    :data-testid="`fish-card-${fish.id}`"
    :data-front="noteFront ? 'note' : 'photo'"
    class="relative flex flex-col pb-[22px]"
    :class="{ 'note-hint': hint && !reducedMotion }"
  >
    <div class="grid flex-1">
      <!-- 照片卡：照片在前時蓋住便利貼，便利貼在前時退到後面、下方露出一條 -->
      <div
        data-testid="photo-face"
        class="flex flex-col border border-rule-strong bg-paper-raised pb-7 transition-transform duration-300 [grid-area:1/1] motion-reduce:transition-none"
        :class="noteFront ? 'z-0 translate-y-[22px]' : 'z-10'"
        :aria-hidden="noteFront ? 'true' : undefined"
        :inert.attr="noteFront ? '' : null"
      >
        <Link
          :href="fishHref"
          class="block focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/30"
        >
          <img
            :src="fish.image_url"
            :alt="fish.name"
            loading="lazy"
            width="280"
            height="180"
            class="h-[180px] w-full object-cover"
          />
        </Link>
        <Link
          :href="fishHref"
          class="block truncate px-3 pt-2 font-serif text-elder-name text-elder-text hover:text-brand focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/30"
          >{{ fish.name }}</Link
        >
      </div>

      <!-- 便利貼：部落分類 -->
      <div
        data-testid="note-face"
        class="note-paper border border-rule-strong px-3 pb-12 pt-3 shadow-md transition-transform duration-300 [grid-area:1/1] motion-reduce:transition-none"
        :class="noteFront ? 'z-10' : 'z-0 translate-y-[22px]'"
        :aria-hidden="noteFront ? undefined : 'true'"
        :inert.attr="noteFront ? null : ''"
      >
        <p
          data-testid="note-title"
          class="mb-2 font-serif text-elder-body font-bold text-elder-text"
        >
          {{ fish.name }}的部落分類
        </p>
        <template v-if="classifications.length">
          <table class="w-full table-fixed break-words text-left text-elder-body">
            <thead>
              <tr class="border-b border-rule">
                <th scope="col" class="w-[38%] pb-1 font-bold text-elder-text">部落</th>
                <th scope="col" class="pb-1 font-bold text-elder-text">飲食分類</th>
                <th scope="col" class="pb-1 font-bold text-elder-text">處理方式</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="item in classifications"
                :key="item.tribe"
                class="border-b border-rule last:border-b-0"
              >
                <td class="py-1 pr-1 align-top text-elder-text">{{ item.tribe }}</td>
                <td class="py-1 pr-1 align-top" :class="valueClass(item.food_category)">
                  {{ item.food_category || EMPTY_VALUE }}
                </td>
                <td class="py-1 align-top" :class="valueClass(item.processing_method)">
                  {{ item.processing_method || EMPTY_VALUE }}
                </td>
              </tr>
            </tbody>
          </table>
          <p
            v-if="missingCount > 0"
            data-testid="note-missing"
            class="mt-2 text-elder-aux text-elder-subtext"
          >
            其他 {{ missingCount }} 個部落還沒有紀錄
          </p>
        </template>
        <p v-else data-testid="note-empty" class="text-elder-body text-elder-subtext">
          還沒有任何部落的分類紀錄。
        </p>
      </div>
    </div>

    <!-- 切換按鈕在兩面之外，不會跟著後面那一面被隱藏；視覺上蓋在露出的那一條 -->
    <button
      type="button"
      data-testid="note-toggle"
      :aria-label="noteFront ? `看${fish.name}的照片` : `看${fish.name}的部落分類`"
      class="absolute inset-x-0 bottom-0 z-20 flex min-h-touch-secondary items-end justify-center text-elder-subtext focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/30"
      @click="$emit('toggle', fish.id)"
    >
      <!-- 只用往上的箭頭提示「把後面那張拉上來」，不寫字；報讀念 aria-label -->
      <svg
        aria-hidden="true"
        class="h-5 w-5"
        fill="none"
        stroke="currentColor"
        stroke-width="2.5"
        viewBox="0 0 24 24"
      >
        <path d="M6 15l6-6 6 6" />
      </svg>
    </button>
  </article>
</template>

<script setup>
import { computed } from 'vue'
import { Link } from '@inertiajs/vue3'

/** 有紀錄但其中一欄是空的，與魚頁「地方知識」同一句 */
const EMPTY_VALUE = '尚未紀錄'

const props = defineProps({
  // { id, name, image_url, tribal_classifications: [{ tribe, food_category, processing_method }] }
  fish: { type: Object, required: true },
  // 全部部落數（設定檔），算「其他 N 個部落還沒有紀錄」
  tribeCount: { type: Number, required: true },
  noteFront: { type: Boolean, default: false },
  // 每排第一張：載入時做一次「往下掉再彈回」的提示
  hint: { type: Boolean, default: false },
  reducedMotion: { type: Boolean, default: false },
})

defineEmits(['toggle'])

const fishHref = computed(() => `/fish/${props.fish.id}?from=fish-groups`)
const classifications = computed(() => props.fish.tribal_classifications ?? [])
const missingCount = computed(() => props.tribeCount - classifications.value.length)
const valueClass = (value) => (value ? 'text-elder-text' : 'text-elder-subtext')
</script>

<style scoped>
.note-paper {
  background-color: #fdf6d8;
}

.note-paper.z-0 {
  transform: translateY(22px) rotate(1.2deg);
}

.note-hint [data-testid='note-face'] {
  animation: note-hint 900ms ease-out 400ms 1;
}

@keyframes note-hint {
  0%,
  100% {
    transform: translateY(22px) rotate(1.2deg);
  }
  40% {
    transform: translateY(40px) rotate(1.2deg);
  }
  70% {
    transform: translateY(16px) rotate(1.2deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .note-hint [data-testid='note-face'] {
    animation: none;
  }
}
</style>
