<template>
  <!-- #232 我的圖鑑：#247 起是看過的魚（釣起就收），依收集時間編第 N 條。
       #254 打開先看照片格子：照片分三塊（叫法／分類／處理），沒寫的那塊蓋霧；名牌三題都寫是叫法，否則提醒第一個沒寫的。
       點照片換成那條魚的細節（IslandCollectionDetail）。細節的寫／改按鈕發出 edit（魚編號）；
       格子裡「✕」或 Esc 發出 close，細節裡 Esc 回格子 -->
  <div
    data-testid="collection"
    role="dialog"
    aria-modal="true"
    aria-labelledby="island-collection-title"
    class="fixed inset-0 z-30 flex items-end justify-center bg-black/40 p-3 min-[801px]:items-center"
    @keydown.esc="onEscape"
  >
    <div
      class="flex max-h-full w-full max-w-xl flex-col overflow-hidden rounded-island bg-island-sea"
    >
      <!-- 格子用 v-show 留著：回格子時找得到照片按鈕、還原捲動位置 -->
      <div
        v-show="!viewing"
        ref="gridScroller"
        data-testid="collection-scroll"
        class="min-h-0 flex-1 overflow-y-auto p-4"
      >
        <!-- #238 AC 4：標題第一行角色名、第二行自己的部落與條數 -->
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <h2 id="island-collection-title" class="text-elder-title font-extrabold">
              {{ characterName }} 的圖鑑
            </h2>
            <p data-testid="collection-summary" class="text-elder-aux text-island-muted">
              {{ islandTribeLabel(tribe) }}・已收集 {{ entries.length }} 條・完成
              {{ completeCount }} 條
            </p>
          </div>
          <button
            ref="closeButton"
            type="button"
            aria-label="關閉"
            :class="[secondaryButton, 'min-w-touch-primary flex-none !px-0']"
            @click="emit('close')"
          >
            ✕
          </button>
        </div>

        <p v-if="entries.length === 0" class="mt-4 text-elder-body">還沒有魚，去海邊找一條</p>
        <ul v-else class="mt-3 grid grid-cols-2 gap-3 min-[801px]:grid-cols-3">
          <li v-for="entry in entries" :key="entry.fish_id">
            <button
              :ref="(el) => rememberItem(entry.fish_id, el)"
              type="button"
              data-testid="collection-item"
              :aria-label="`第 ${entry.number} 條，${entry.nameplate}`"
              class="block w-full rounded-island"
              @click="openDetail(entry.fish_id)"
            >
              <!-- 4:3 設在外框（照片壞掉也維持底色），照片整張放進框裡、不裁切 -->
              <span
                data-testid="photo-frame"
                class="relative block aspect-[4/3] overflow-hidden rounded-island bg-island-line"
              >
                <img
                  v-if="!brokenImages.has(entry.fish.image_url)"
                  :src="entry.fish.image_url"
                  alt=""
                  class="h-full w-full object-contain"
                  @error="brokenImages.add(entry.fish.image_url)"
                />
                <!-- 拼圖三塊：左叫法、中分類、右處理；沒寫的那塊蓋白霧（看得到輪廓） -->
                <template v-for="(key, index) in QUESTION_KEYS" :key="key">
                  <span
                    v-if="!hasAnswer(entry.my, key)"
                    data-testid="photo-fog"
                    :data-piece="key"
                    aria-hidden="true"
                    class="absolute inset-y-0 w-1/3 bg-white/75"
                    :class="PIECE_POSITIONS[index]"
                  />
                </template>
              </span>
              <span
                data-testid="collection-nameplate"
                class="mt-1 block truncate rounded-island py-0.5 text-center text-elder-body font-extrabold"
                :class="
                  entry.complete
                    ? 'text-island-accent'
                    : 'border-2 border-dashed border-island-line text-island-muted'
                "
              >
                {{ entry.nameplate }}
              </span>
            </button>
          </li>
        </ul>
      </div>

      <!-- 細節時標題跟著格子藏起來，aria-labelledby 照樣讀得到 -->
      <IslandCollectionDetail
        v-if="viewing"
        :entry="viewing"
        :position="viewingIndex + 1"
        :total="entries.length"
        @back="backToGrid"
        @edit="(id) => emit('edit', id)"
        @prev="viewNeighbour(-1)"
        @next="viewNeighbour(1)"
      />
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { islandTribeLabel } from '@/constants/island'
import IslandCollectionDetail, {
  LABELS,
  secondaryButton,
} from '@/Components/Island/IslandCollectionDetail.vue'

const props = defineProps({
  // 圖鑑（collection）：[{ fish_id, number, my }]，依編號
  collection: { type: Array, required: true },
  // 魚編號 → 魚（照片）
  fishById: { type: Map, required: true },
  // #238 標題用：角色名與角色自己的部落
  characterName: { type: String, required: true },
  tribe: { type: String, required: true },
  // #263 回答的「我不知道」：完成且叫法是它時名牌改寫 UNKNOWN_NAMEPLATE
  unknownAnswer: { type: String, required: true },
})
const emit = defineEmits(['close', 'edit'])

const closeButton = ref(null)
const gridScroller = ref(null)

const QUESTION_KEYS = Object.keys(LABELS)
// 拼圖三塊的位置，依 QUESTION_KEYS 的順序（叫法、分類、處理）
const PIECE_POSITIONS = ['left-0', 'left-1/3', 'left-2/3']
// 名牌：還沒完成時用問句提醒第一個沒寫的題目（#254 規格修訂 2）
const MISSING_PROMPTS = {
  name: '牠叫什麼？',
  food_category: '誰可以吃？',
  processing_method: '魚鱗怎麼處理？',
}
// #263 叫法選「我不知道」的名牌
const UNKNOWN_NAMEPLATE = '不知道叫什麼'
const completeNameplate = (name) => (name === props.unknownAnswer ? UNKNOWN_NAMEPLATE : name)
// 有寫＝這一題有選或有填（選「我不知道」也算；null、空字串當成沒寫）
const hasAnswer = (my, key) => Boolean(my?.[key])
// 寫好＝至少一題有答（#247 AC 10，細節的按鈕與三題用）；完成＝三題都有寫（#254 規格修訂 1，名牌、拼圖、標題用）
const isWritten = (my) => QUESTION_KEYS.some((key) => hasAnswer(my, key))
// 照片打不開的網址：只留外框底色，不顯示破圖
const brokenImages = reactive(new Set())

// 魚清單裡找不到的（軟刪除後還沒重新整理）不列、不算
const entries = computed(() =>
  props.collection
    .map((entry) => ({
      ...entry,
      fish: props.fishById.get(entry.fish_id),
      written: isWritten(entry.my),
      // 名牌要提醒的第一個沒寫的題目；沒有＝完成
      missing: QUESTION_KEYS.find((key) => !hasAnswer(entry.my, key)) ?? null,
    }))
    .map((entry) => ({
      ...entry,
      complete: entry.missing === null,
      nameplate:
        entry.missing === null ? completeNameplate(entry.my.name) : MISSING_PROMPTS[entry.missing],
    }))
    .filter((entry) => entry.fish)
)
const completeCount = computed(() => entries.value.filter((entry) => entry.complete).length)

// #254 正在看細節的魚（fish_id；null＝看格子）。資料更新時照 fish_id 找回同一條
const viewingId = ref(null)
const viewingIndex = computed(() =>
  entries.value.findIndex((entry) => entry.fish_id === viewingId.value)
)
const viewing = computed(() => entries.value[viewingIndex.value] ?? null)

const itemButtons = new Map()
function rememberItem(id, el) {
  if (el) itemButtons.set(id, el)
  else itemButtons.delete(id)
}

let gridScrollTop = 0
function openDetail(id) {
  gridScrollTop = gridScroller.value?.scrollTop ?? 0
  viewingId.value = id
}

// 回格子：還原捲動位置，焦點在最後看的那條魚的照片（那條不在了就回「關閉」）
async function backToGrid() {
  const lastId = viewingId.value
  viewingId.value = null
  await nextTick()
  if (gridScroller.value) gridScroller.value.scrollTop = gridScrollTop
  ;(itemButtons.get(lastId) ?? closeButton.value)?.focus()
}

function viewNeighbour(offset) {
  const neighbour = entries.value[viewingIndex.value + offset]
  if (neighbour) viewingId.value = neighbour.fish_id
}

// 正在看的那條從圖鑑消失（重新取資料後不在了）：回格子
watch(viewing, (entry) => {
  if (viewingId.value !== null && !entry) backToGrid()
})

function onEscape() {
  if (viewingId.value !== null) backToGrid()
  else emit('close')
}

onMounted(() => closeButton.value?.focus())
</script>
