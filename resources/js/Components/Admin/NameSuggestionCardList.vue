<template>
  <div v-if="cards.length">
    <div class="mt-2 flex items-center justify-between gap-2">
      <p :data-testid="`${testidPrefix}-position`" class="text-elder-aux text-elder-subtext">
        第 {{ currentIndex }} 張，共 {{ cards.length }} 張
      </p>
      <div class="flex gap-2">
        <button
          type="button"
          :data-testid="`${testidPrefix}-prev`"
          :disabled="!position.canPrev"
          class="min-h-touch-secondary rounded-lg border border-brand px-3 text-elder-aux text-brand enabled:hover:border-brand-dark enabled:hover:text-brand-dark disabled:opacity-40"
          @click="scrollToLeft(position.prevLeft)"
        >
          上一張
        </button>
        <button
          type="button"
          :data-testid="`${testidPrefix}-next`"
          :disabled="!position.canNext"
          class="min-h-touch-secondary rounded-lg border border-brand px-3 text-elder-aux text-brand enabled:hover:border-brand-dark enabled:hover:text-brand-dark disabled:opacity-40"
          @click="scrollToLeft(position.nextLeft)"
        >
          下一張
        </button>
      </div>
    </div>

    <ul
      ref="list"
      :data-testid="`${testidPrefix}-scroller`"
      class="relative mt-2 flex snap-x snap-mandatory items-start gap-3 overflow-x-auto pb-2"
      @scroll.passive="measure"
    >
      <li
        v-for="(card, index) in cards"
        :key="card.key"
        role="group"
        :aria-label="`第 ${index + 1} 張，共 ${cards.length} 張：${card.name}`"
        :data-testid="`${testidPrefix}-card`"
        :data-key="card.key"
        class="w-[calc(100%-48px)] flex-none snap-start rounded-lg border border-rule bg-paper-raised p-4 sm:w-[320px]"
        @keydown.esc="closeZoom(card)"
      >
        <h3 class="break-words font-serif text-elder-name text-elder-text">{{ card.name }}</h3>
        <p class="text-elder-aux text-elder-subtext">{{ card.count }} 條魚叫這個名字</p>

        <!-- 展開的大圖與旁邊的內容在 DOM 裡緊接在被點的縮圖後面（Tab：縮圖 → 旁邊的內容），畫面上用 order 排到整排縮圖上方 -->
        <ul class="mt-2 flex flex-wrap gap-2">
          <template v-for="fish in card.fish" :key="fish.id">
            <li class="order-1">
              <button
                type="button"
                :data-testid="`${testidPrefix}-thumb`"
                :data-fish-id="fish.id"
                :aria-expanded="isZoomed(card, fish) ? 'true' : 'false'"
                :aria-label="thumbLabel(card, fish)"
                class="relative block h-[60px] w-[60px] overflow-hidden rounded"
                :class="[
                  isZoomed(card, fish) ? 'outline outline-4 outline-brand' : '',
                  isIncludedIn(card, fish) ? '' : 'opacity-40',
                ]"
                @click="toggleZoom(card, fish)"
              >
                <img
                  :src="fish.image_url"
                  alt=""
                  width="60"
                  height="60"
                  class="h-full w-full object-cover"
                />
                <span
                  v-if="!isIncludedIn(card, fish)"
                  aria-hidden="true"
                  class="absolute inset-0 flex items-center justify-center bg-white/60 text-xl font-bold text-red-700"
                  >✕</span
                >
              </button>
            </li>
            <li
              v-if="isZoomed(card, fish)"
              :data-testid="`${testidPrefix}-zoom`"
              class="order-first basis-full"
            >
              <!-- 縮小用滑鼠或 Esc；不放進 Tab 順序，免得擋在縮圖與旁邊的內容中間 -->
              <button
                type="button"
                tabindex="-1"
                :aria-label="`縮小編號 ${fish.id}`"
                class="block w-full"
                @click="closeZoom(card)"
              >
                <img
                  :src="fish.image_url"
                  alt=""
                  width="320"
                  height="208"
                  class="h-52 w-full rounded-lg object-cover"
                />
              </button>
              <div class="mt-1 flex items-center justify-between gap-2">
                <span class="text-elder-aux text-elder-subtext">編號 {{ fish.id }}</span>
                <slot name="zoom-extra" :card="card" :fish="fish" />
              </div>
            </li>
          </template>
        </ul>
        <p class="mt-1 text-elder-aux text-elder-subtext">點圖放大，再點一次縮小</p>

        <slot name="footer" :card="card" :index="index" />
      </li>
    </ul>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { rowPosition } from '@/utils/fishGroupRowPosition'

const props = defineProps({
  cards: { type: Array, required: true },
  // data-testid 的前綴，同一頁兩區並存時不會互相抓到對方
  testidPrefix: { type: String, required: true },
  // 有「加入」勾選的那一區才傳：縮圖未勾選時變淡打叉，可及名稱也念出勾選狀態
  isIncluded: { type: Function, default: null },
})

const list = ref(null)
const zoomed = ref(null) // { key, id }：同時只展開一條魚的大圖（每個元件實例各一條）

const isZoomed = (card, fish) => zoomed.value?.key === card.key && zoomed.value.id === fish.id
const zoomedFish = (card) =>
  zoomed.value?.key === card.key ? card.fish.find((fish) => fish.id === zoomed.value.id) : null
const isIncludedIn = (card, fish) => (props.isIncluded ? props.isIncluded(card, fish) : true)
const thumbLabel = (card, fish) => {
  const base = `${fish.name}，編號 ${fish.id}`
  if (!props.isIncluded) return base
  return `${base}，${isIncludedIn(card, fish) ? '已勾選加入' : '未勾選加入'}`
}

// card.key 來自魚名，可能含引號或反斜線，不能拼進 CSS selector：用 dataset 比對找卡
const findCard = (key) => [...(list.value?.children ?? [])].find((li) => li.dataset.key === key)
const thumbOf = (card, fishId) => findCard(card.key)?.querySelector(`[data-fish-id="${fishId}"]`)

async function toggleZoom(card, fish) {
  zoomed.value = isZoomed(card, fish) ? null : { key: card.key, id: fish.id }
  await nextTick()
  thumbOf(card, fish.id)?.focus()
}

// 縮回後焦點回到那條魚的縮圖
async function closeZoom(card) {
  const fish = zoomedFish(card)
  if (!fish) return
  zoomed.value = null
  await nextTick()
  thumbOf(card, fish.id)?.focus()
}

function forgetZoom(key) {
  if (zoomed.value?.key === key) zoomed.value = null
}

// 左右滑到第幾張：沿用分組頁一排魚卡的位置計算
const position = ref(rowPosition({ viewportWidth: 0, scrollLeft: 0, cards: [] }))
const currentIndex = computed(() => Math.min(position.value.first, props.cards.length) || 1)

function measure() {
  const scroller = list.value
  if (!scroller) return
  position.value = rowPosition({
    viewportWidth: scroller.clientWidth,
    scrollLeft: scroller.scrollLeft,
    cards: [...scroller.children].map((li) => ({ left: li.offsetLeft, width: li.offsetWidth })),
  })
}
onMounted(measure)

// 卡片重算後：放大的魚不在了就收起，並重新測量左右導覽
// （卡片可能從沒有變成好幾張；收起的區域寬度是 0，打開時由父層再呼叫 measure）
watch(
  () => props.cards,
  async (items) => {
    const fishIds = new Map(items.map((card) => [card.key, card.fish.map((fish) => fish.id)]))
    if (zoomed.value && !fishIds.get(zoomed.value.key)?.includes(zoomed.value.id))
      zoomed.value = null
    await nextTick()
    measure()
  }
)
const prefersReducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
const scrollToLeft = (left) =>
  list.value?.scrollTo?.({ left, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })

defineExpose({ findCard, forgetZoom, measure })
</script>
