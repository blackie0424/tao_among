<template>
  <section aria-labelledby="name-suggestions-heading" class="mb-6">
    <h2
      id="name-suggestions-heading"
      ref="heading"
      tabindex="-1"
      data-testid="name-suggestions-heading"
      class="text-elder-body font-bold text-elder-text"
    >
      建議新增的總稱（{{ suggestions.length }}）
    </h2>
    <p class="text-elder-aux text-elder-subtext">還沒分組的魚裡，這些名字有兩條以上一樣。</p>

    <!-- 宣告區要一開始就在畫面上，報讀軟體才會念出之後出現的文字 -->
    <p role="status" data-testid="name-suggestion-announce" class="sr-only">{{ announcement }}</p>
    <div role="alert" data-testid="name-suggestion-skipped" class="mt-2">
      <p v-for="line in skippedLines" :key="line" class="text-elder-aux text-red-700">
        {{ line }}
      </p>
    </div>
    <div role="alert" data-testid="name-suggestion-failure" class="mt-2">
      <FishGroupFailureNotice
        v-if="failure"
        :message="failure"
        @recheck="$emit('recheck', clearFailure)"
      />
    </div>

    <template v-if="suggestions.length">
      <div class="mt-2 flex items-center justify-between gap-2">
        <p data-testid="name-suggestion-position" class="text-elder-aux text-elder-subtext">
          第 {{ currentIndex }} 張，共 {{ suggestions.length }} 張
        </p>
        <div class="flex gap-2">
          <button
            type="button"
            data-testid="name-suggestion-prev"
            :disabled="!position.canPrev"
            class="min-h-touch-secondary rounded-lg border border-brand px-3 text-elder-aux text-brand disabled:opacity-40"
            @click="scrollToLeft(position.prevLeft)"
          >
            上一張
          </button>
          <button
            type="button"
            data-testid="name-suggestion-next"
            :disabled="!position.canNext"
            class="min-h-touch-secondary rounded-lg border border-brand px-3 text-elder-aux text-brand disabled:opacity-40"
            @click="scrollToLeft(position.nextLeft)"
          >
            下一張
          </button>
        </div>
      </div>

      <ul
        ref="list"
        data-testid="name-suggestion-scroller"
        class="relative mt-2 flex snap-x snap-mandatory items-start gap-3 overflow-x-auto pb-2"
        @scroll.passive="measure"
      >
        <li
          v-for="(card, index) in suggestions"
          :key="card.key"
          role="group"
          :aria-label="`第 ${index + 1} 張，共 ${suggestions.length} 張：${card.name}`"
          data-testid="name-suggestion-card"
          :data-key="card.key"
          class="w-[calc(100%-48px)] flex-none snap-start rounded-lg border border-rule bg-paper-raised p-4 sm:w-[320px]"
          @keydown.esc="closeZoom(card)"
        >
          <h3 class="break-words font-serif text-elder-name text-elder-text">{{ card.name }}</h3>
          <p class="text-elder-aux text-elder-subtext">{{ card.count }} 條魚叫這個名字</p>

          <!-- 展開的大圖與開關在 DOM 裡緊接在被點的縮圖後面（Tab：縮圖 → 放入開關），畫面上用 order 排到整排縮圖上方 -->
          <ul class="mt-2 flex flex-wrap gap-2">
            <template v-for="fish in card.fish" :key="fish.id">
              <li class="order-1">
                <button
                  type="button"
                  data-testid="name-suggestion-thumb"
                  :data-fish-id="fish.id"
                  :aria-expanded="isZoomed(card, fish) ? 'true' : 'false'"
                  :aria-label="`${fish.name}，編號 ${fish.id}，${isIncluded(card, fish) ? '放入' : '不放入'}`"
                  class="relative block h-[60px] w-[60px] overflow-hidden rounded"
                  :class="[
                    isZoomed(card, fish) ? 'outline outline-4 outline-brand' : '',
                    isIncluded(card, fish) ? '' : 'opacity-40',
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
                    v-if="!isIncluded(card, fish)"
                    aria-hidden="true"
                    class="absolute inset-0 flex items-center justify-center bg-white/60 text-xl font-bold text-red-700"
                    >✕</span
                  >
                </button>
              </li>
              <li
                v-if="isZoomed(card, fish)"
                data-testid="name-suggestion-zoom"
                class="order-first basis-full"
              >
                <!-- 縮小用滑鼠或 Esc；不放進 Tab 順序，免得擋在縮圖與放入開關中間 -->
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
                  <button
                    type="button"
                    role="switch"
                    data-testid="name-suggestion-switch"
                    :aria-checked="isIncluded(card, fish) ? 'true' : 'false'"
                    :aria-label="`放入${fish.name}，編號 ${fish.id}`"
                    class="min-h-touch-secondary rounded-full border-2 border-brand px-4 text-elder-body font-bold"
                    :class="isIncluded(card, fish) ? 'bg-brand text-white' : 'text-brand'"
                    @click="toggleIncluded(card, fish)"
                  >
                    {{ isIncluded(card, fish) ? '✓ 放入' : '不放入' }}
                  </button>
                </div>
              </li>
            </template>
          </ul>
          <p class="mt-1 text-elder-aux text-elder-subtext">點圖放大，再點一次縮小</p>

          <p
            aria-live="polite"
            data-testid="name-suggestion-count"
            class="mt-1 text-elder-aux text-elder-subtext"
          >
            放入 {{ includedIds(card).length }} 條
          </p>
          <div class="mt-2 flex gap-3">
            <button
              type="button"
              data-testid="name-suggestion-create"
              :aria-label="`建立總稱${card.name}，放入 ${includedIds(card).length} 條`"
              :disabled="!includedIds(card).length || creating"
              :aria-describedby="
                includedIds(card).length ? undefined : `name-suggestion-hint-${index}`
              "
              class="min-h-touch-primary flex-1 rounded-lg bg-brand px-4 text-elder-body font-bold text-white hover:bg-brand-dark disabled:opacity-60"
              @click="create(card)"
            >
              建立
            </button>
            <button
              type="button"
              data-testid="name-suggestion-dismiss"
              :aria-label="`略過${card.name}這個建議`"
              class="min-h-touch-primary rounded-lg border-2 border-brand px-4 text-elder-body font-bold text-brand"
              @click="dismiss(card, index)"
            >
              略過
            </button>
          </div>
          <p
            v-if="!includedIds(card).length"
            :id="`name-suggestion-hint-${index}`"
            class="mt-1 text-elder-aux text-elder-subtext"
          >
            請至少放入一條
          </p>
        </li>
      </ul>
    </template>
    <p v-else class="mt-2 text-elder-body text-elder-subtext">目前沒有建議新增的總稱</p>

    <details class="mt-4">
      <summary
        ref="dismissedSummary"
        class="min-h-touch-secondary cursor-pointer text-elder-body text-elder-text"
      >
        已略過的建議（{{ dismissed.length }}）
      </summary>
      <ul v-if="dismissed.length">
        <li
          v-for="item in dismissed"
          :key="item.id"
          data-testid="name-dismissed-row"
          class="flex min-h-[4.5rem] items-center justify-between gap-3 border-b border-rule py-2"
        >
          <div class="min-w-0">
            <span class="block break-words font-serif text-elder-name text-elder-text">{{
              item.name
            }}</span>
            <span class="block text-elder-aux text-elder-subtext"
              >{{ item.count }} 條魚叫這個名字</span
            >
          </div>
          <button
            type="button"
            data-testid="name-dismissed-restore"
            :aria-label="`恢復${item.name}的建議`"
            class="min-h-touch-secondary shrink-0 rounded-lg border border-brand px-4 text-elder-body text-brand"
            @click="restore(item)"
          >
            恢復
          </button>
        </li>
      </ul>
      <p v-else class="mt-2 text-elder-aux text-elder-subtext">沒有略過的建議</p>
    </details>
  </section>
</template>

<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { router, usePage } from '@inertiajs/vue3'
import FishGroupFailureNotice from '@/Components/Admin/FishGroupFailureNotice.vue'
import { unconfirmedMessage, useRequestFailure } from '@/composables/useRequestFailure'
import { rowPosition } from '@/utils/fishGroupRowPosition'

const props = defineProps({
  suggestions: { type: Array, required: true },
  dismissed: { type: Array, required: true },
})
defineEmits(['recheck'])

const BASE_URL = '/admin/fish-groups'
const RECHECK_HINT = '請按「重新確認」看目前的狀態。'
const page = usePage()

const heading = ref(null)
const list = ref(null)
const dismissedSummary = ref(null)
const zoomed = ref(null) // { key, id }：同時只展開一條魚的大圖
const excluded = ref({}) // { 卡片 key: [取消放入的魚編號] }
const creating = ref(false)
const skippedLines = ref([])
const announcement = ref('')

let action = '建立總稱'
const {
  failure,
  track,
  clear: clearFailure,
} = useRequestFailure(() => unconfirmedMessage(action, RECHECK_HINT))

const isZoomed = (card, fish) => zoomed.value?.key === card.key && zoomed.value.id === fish.id
const zoomedFish = (card) =>
  zoomed.value?.key === card.key ? card.fish.find((fish) => fish.id === zoomed.value.id) : null
const isIncluded = (card, fish) => !(excluded.value[card.key] ?? []).includes(fish.id)
// 只算還在這張卡裡的魚；重算後消失的魚編號自然不會被送出
const includedIds = (card) =>
  card.fish.filter((fish) => isIncluded(card, fish)).map((fish) => fish.id)

// card.key 來自魚名，可能含引號或反斜線，不能拼進 CSS selector：用 dataset 比對找卡
const cardElement = (card) =>
  [...(list.value?.children ?? [])].find((li) => li.dataset.key === card.key)
const thumbOf = (card, fishId) => cardElement(card)?.querySelector(`[data-fish-id="${fishId}"]`)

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

function toggleIncluded(card, fish) {
  const current = excluded.value[card.key] ?? []
  excluded.value = {
    ...excluded.value,
    [card.key]: current.includes(fish.id)
      ? current.filter((id) => id !== fish.id)
      : [...current, fish.id],
  }
  announcement.value = `放入 ${includedIds(card).length} 條`
}

function forget(key) {
  if (zoomed.value?.key === key) zoomed.value = null
  const { [key]: _gone, ...rest } = excluded.value
  excluded.value = rest
}

// 左右滑到第幾張：沿用分組頁一排魚卡的位置計算
const position = ref(rowPosition({ viewportWidth: 0, scrollLeft: 0, cards: [] }))
const currentIndex = computed(() => Math.min(position.value.first, props.suggestions.length) || 1)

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

// 建議重算（重新確認、略過、恢復…）後：只留下還在卡片裡的取消與放大狀態，並重新測量左右導覽
// （建議可能從沒有變成好幾張，卡片數量與位置都變了）
watch(
  () => props.suggestions,
  async (items) => {
    const fishByKey = new Map(items.map((card) => [card.key, card.fish.map((fish) => fish.id)]))
    excluded.value = Object.fromEntries(
      Object.entries(excluded.value)
        .filter(([key]) => fishByKey.has(key))
        .map(([key, ids]) => [key, ids.filter((id) => fishByKey.get(key).includes(id))])
        .filter(([, ids]) => ids.length)
    )
    if (zoomed.value && !fishByKey.get(zoomed.value.key)?.includes(zoomed.value.id))
      zoomed.value = null
    await nextTick()
    measure()
  }
)
const scrollToLeft = (left) => list.value?.scrollTo?.({ left, behavior: 'smooth' })

function create(card) {
  action = '建立總稱'
  skippedLines.value = []
  router.post(
    `${BASE_URL}/name-suggestions`,
    { name: card.name, fish_ids: includedIds(card) },
    track({
      preserveScroll: true,
      onStart: () => {
        creating.value = true
      },
      onSuccess: () => finishCreate(card),
      onError: (errors) => {
        // 有加入一部分、另一部分被跳過時，伺服器會同時帶成功訊息與跳過原因
        skippedLines.value = (
          errors.skipped ??
          errors.name ??
          errors.fish_ids ??
          '建立失敗，請稍後再試。'
        ).split('\n')
        finishCreate(card)
      },
      onFinish: () => {
        creating.value = false
      },
    })
  )
}

// 有建立（至少一條放進去）：這張卡的狀態丟掉；不論結果，焦點回標題看訊息
async function finishCreate(card) {
  if (page.props.flash?.success) forget(card.key)
  await nextTick()
  heading.value?.focus()
}

// 略過後焦點移到「原本的下一張卡」的按鈕；它不見了（別人同時處理、排序變了）或沒有下一張，就移到標題
function dismiss(card, index) {
  action = '略過這個建議'
  const nextKey = props.suggestions[index + 1]?.key
  router.post(
    `${BASE_URL}/name-suggestion-dismissals`,
    { name: card.name },
    track({
      preserveScroll: true,
      onSuccess: async () => {
        forget(card.key)
        announcement.value = `已略過${card.name}`
        await nextTick()
        const next = [...(list.value?.children ?? [])].find((li) => li.dataset.key === nextKey)
        ;(next?.querySelector('[data-testid="name-suggestion-create"]') ?? heading.value)?.focus()
      },
    })
  )
}

function restore(item) {
  action = '恢復這個建議'
  router.delete(
    `${BASE_URL}/name-suggestion-dismissals/${item.id}`,
    track({
      preserveScroll: true,
      onSuccess: async () => {
        announcement.value = `已恢復${item.name}的建議`
        await nextTick()
        dismissedSummary.value?.focus()
      },
    })
  )
}
</script>
