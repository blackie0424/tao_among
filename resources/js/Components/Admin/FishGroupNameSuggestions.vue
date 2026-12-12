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

    <NameSuggestionCardList
      v-if="suggestions.length"
      ref="suggestionDeck"
      :cards="suggestions"
      testid-prefix="name-suggestion"
      :is-included="isIncluded"
    >
      <template #zoom-extra="{ card, fish }">
        <label
          class="flex min-h-touch-secondary items-center gap-2 text-elder-body text-elder-text"
        >
          <input
            type="checkbox"
            data-testid="name-suggestion-include"
            :checked="isIncluded(card, fish)"
            :aria-label="`加入${fish.name}，編號 ${fish.id}`"
            class="h-7 w-7 shrink-0 accent-brand"
            @change="toggleIncluded(card, fish)"
          />
          加入
        </label>
      </template>
      <template #footer="{ card, index }">
        <p
          aria-live="polite"
          data-testid="name-suggestion-count"
          class="mt-1 text-elder-aux text-elder-subtext"
        >
          加入 {{ includedIds(card).length }} 條
        </p>
        <div class="mt-2 flex gap-3">
          <button
            type="button"
            data-testid="name-suggestion-create"
            :aria-label="`建立總稱${card.name}，加入 ${includedIds(card).length} 條`"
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
            class="min-h-touch-primary rounded-lg border-2 border-brand px-4 text-elder-body font-bold text-brand hover:bg-paper-raised"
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
          請至少加入一條
        </p>
      </template>
    </NameSuggestionCardList>
    <p v-else class="mt-2 text-elder-body text-elder-subtext">目前沒有建議新增的總稱</p>

    <details class="mt-4" @toggle="dismissedDeck?.measure()">
      <summary
        ref="dismissedSummary"
        class="min-h-touch-secondary cursor-pointer text-elder-body text-elder-text"
      >
        已略過的建議（{{ dismissed.length }}）
      </summary>
      <NameSuggestionCardList
        v-if="dismissed.length"
        ref="dismissedDeck"
        :cards="dismissed"
        testid-prefix="name-dismissed"
      >
        <template #footer="{ card }">
          <div class="mt-2">
            <button
              type="button"
              data-testid="name-dismissed-restore"
              :aria-label="`將${card.name}加入推薦`"
              class="min-h-touch-primary w-full rounded-lg border-2 border-brand px-4 text-elder-body font-bold text-brand hover:bg-paper-raised"
              @click="restore(card)"
            >
              加入推薦
            </button>
          </div>
        </template>
      </NameSuggestionCardList>
      <p v-else class="mt-2 text-elder-aux text-elder-subtext">沒有略過的建議</p>
    </details>
  </section>
</template>

<script setup>
import { nextTick, ref, watch } from 'vue'
import { router, usePage } from '@inertiajs/vue3'
import FishGroupFailureNotice from '@/Components/Admin/FishGroupFailureNotice.vue'
import NameSuggestionCardList from '@/Components/Admin/NameSuggestionCardList.vue'
import { unconfirmedMessage, useRequestFailure } from '@/composables/useRequestFailure'

const props = defineProps({
  suggestions: { type: Array, required: true },
  dismissed: { type: Array, required: true },
})
defineEmits(['recheck'])

const BASE_URL = '/admin/fish-groups'
const RECHECK_HINT = '請按「重新確認」看目前的狀態。'
const page = usePage()

const heading = ref(null)
const suggestionDeck = ref(null)
const dismissedDeck = ref(null)
const dismissedSummary = ref(null)
const excluded = ref({}) // { 卡片 key: [取消加入的魚編號] }
const creating = ref(false)
const skippedLines = ref([])
const announcement = ref('')

let action = '建立總稱'
const {
  failure,
  track,
  clear: clearFailure,
} = useRequestFailure(() => unconfirmedMessage(action, RECHECK_HINT))

const isIncluded = (card, fish) => !(excluded.value[card.key] ?? []).includes(fish.id)
// 只算還在這張卡裡的魚；重算後消失的魚編號自然不會被送出
const includedIds = (card) =>
  card.fish.filter((fish) => isIncluded(card, fish)).map((fish) => fish.id)

function toggleIncluded(card, fish) {
  const current = excluded.value[card.key] ?? []
  excluded.value = {
    ...excluded.value,
    [card.key]: current.includes(fish.id)
      ? current.filter((id) => id !== fish.id)
      : [...current, fish.id],
  }
  announcement.value = `加入 ${includedIds(card).length} 條`
}

function forget(key) {
  suggestionDeck.value?.forgetZoom(key)
  const { [key]: _gone, ...rest } = excluded.value
  excluded.value = rest
}

// 建議重算（重新確認、略過、恢復…）後：只留下還在卡片裡的取消狀態
// （放大狀態與左右導覽的重新測量在卡片列表元件裡處理）
watch(
  () => props.suggestions,
  (items) => {
    const fishByKey = new Map(items.map((card) => [card.key, card.fish.map((fish) => fish.id)]))
    excluded.value = Object.fromEntries(
      Object.entries(excluded.value)
        .filter(([key]) => fishByKey.has(key))
        .map(([key, ids]) => [key, ids.filter((id) => fishByKey.get(key).includes(id))])
        .filter(([, ids]) => ids.length)
    )
  }
)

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
        const next = suggestionDeck.value?.findCard(nextKey)
        ;(next?.querySelector('[data-testid="name-suggestion-create"]') ?? heading.value)?.focus()
      },
    })
  )
}

function restore(item) {
  action = '加入推薦'
  router.delete(
    `${BASE_URL}/name-suggestion-dismissals/${item.id}`,
    track({
      preserveScroll: true,
      onSuccess: async () => {
        announcement.value = `已將${item.name}加入推薦`
        await nextTick()
        dismissedSummary.value?.focus()
      },
    })
  )
}
</script>
