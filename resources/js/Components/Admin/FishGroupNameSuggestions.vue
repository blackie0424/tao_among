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

    <ul v-if="suggestions.length" ref="list" class="mt-2 space-y-3">
      <li
        v-for="(card, index) in suggestions"
        :key="card.key"
        data-testid="name-suggestion-card"
        :data-key="card.key"
        class="rounded-lg border border-rule bg-paper-raised p-4"
      >
        <h3 class="break-words font-serif text-elder-name text-elder-text">{{ card.name }}</h3>
        <p class="text-elder-aux text-elder-subtext">{{ card.count }} 條魚叫這個名字</p>

        <ul v-if="openKey !== card.key" class="mt-2 space-y-2">
          <li
            v-for="fish in card.fish"
            :key="fish.id"
            data-testid="name-suggestion-fish-summary"
            class="flex min-w-0 items-center gap-3"
          >
            <img
              :src="fish.image_url"
              alt=""
              width="56"
              height="56"
              class="h-14 w-14 shrink-0 rounded object-cover"
            />
            <span class="min-w-0">
              <span class="block break-words font-serif text-elder-name text-elder-text">{{
                fish.name
              }}</span>
              <span class="block text-elder-aux text-elder-subtext">編號 {{ fish.id }}</span>
            </span>
          </li>
        </ul>

        <div v-if="openKey !== card.key" class="mt-3 flex gap-3">
          <button
            type="button"
            data-testid="name-suggestion-open"
            :aria-expanded="'false'"
            class="min-h-touch-primary flex-1 rounded-lg bg-brand px-4 text-elder-body font-bold text-white hover:bg-brand-dark"
            @click="open(card)"
          >
            開總稱並放入 {{ card.count }} 條
          </button>
          <button
            type="button"
            data-testid="name-suggestion-dismiss"
            :aria-label="`${card.name}不要這個建議`"
            class="min-h-touch-primary rounded-lg border-2 border-brand px-4 text-elder-body font-bold text-brand"
            @click="dismiss(card, index)"
          >
            不要這個建議
          </button>
        </div>

        <div v-else data-testid="name-suggestion-confirm" class="mt-2">
          <ul>
            <li
              v-for="fish in card.fish"
              :key="fish.id"
              data-testid="name-suggestion-fish"
              class="border-b border-rule py-2"
            >
              <label class="flex min-w-0 items-center gap-3">
                <input
                  v-model="selected"
                  type="checkbox"
                  :value="fish.id"
                  :aria-label="`${fish.name}，編號 ${fish.id}`"
                  class="h-7 w-7 shrink-0 accent-brand"
                />
                <img
                  :src="fish.image_url"
                  alt=""
                  width="56"
                  height="56"
                  class="h-14 w-14 shrink-0 rounded object-cover"
                />
                <span class="min-w-0">
                  <span class="block break-words font-serif text-elder-name text-elder-text">{{
                    fish.name
                  }}</span>
                  <span class="block text-elder-aux text-elder-subtext">編號 {{ fish.id }}</span>
                </span>
              </label>
            </li>
          </ul>
          <p
            aria-live="polite"
            data-testid="name-suggestion-count"
            class="mt-2 text-elder-aux text-elder-subtext"
          >
            已勾 {{ selected.length }} 條
          </p>
          <div class="mt-1 flex gap-3">
            <button
              type="button"
              data-testid="name-suggestion-create"
              :disabled="!selected.length || creating"
              :aria-describedby="selected.length ? undefined : 'name-suggestion-create-hint'"
              class="min-h-touch-primary flex-1 rounded-lg bg-brand px-4 text-elder-body font-bold text-white disabled:opacity-60"
              @click="create(card)"
            >
              建立總稱並放入已勾的 {{ selected.length }} 條
            </button>
            <button
              type="button"
              data-testid="name-suggestion-cancel"
              class="min-h-touch-primary rounded-lg border-2 border-brand px-6 text-elder-body font-bold text-brand"
              @click="cancel"
            >
              取消
            </button>
          </div>
          <p
            v-if="!selected.length"
            id="name-suggestion-create-hint"
            class="mt-1 text-elder-aux text-elder-subtext"
          >
            請至少勾一條
          </p>
        </div>
      </li>
    </ul>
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
import { nextTick, ref } from 'vue'
import { router, usePage } from '@inertiajs/vue3'
import FishGroupFailureNotice from '@/Components/Admin/FishGroupFailureNotice.vue'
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
const list = ref(null)
const dismissedSummary = ref(null)
const openKey = ref(null)
const selected = ref([])
const creating = ref(false)
const skippedLines = ref([])
const announcement = ref('')

let action = '建立總稱'
const {
  failure,
  track,
  clear: clearFailure,
} = useRequestFailure(() => unconfirmedMessage(action, RECHECK_HINT))

async function open(card) {
  skippedLines.value = []
  openKey.value = card.key
  selected.value = card.fish.map((fish) => fish.id) // 預設全勾
  await nextTick()
  list.value?.querySelector('[data-testid="name-suggestion-confirm"] input')?.focus()
}

// 取消後焦點回到這張卡的「開總稱並放入」按鈕
async function cancel() {
  const cardIndex = [...list.value.children].findIndex((li) =>
    li.querySelector('[data-testid="name-suggestion-confirm"]')
  )
  openKey.value = null
  await nextTick()
  list.value?.children[cardIndex]?.querySelector('[data-testid="name-suggestion-open"]')?.focus()
}

function create(card) {
  action = '建立總稱'
  skippedLines.value = []
  router.post(
    `${BASE_URL}/name-suggestions`,
    { name: card.name, fish_ids: [...selected.value] },
    track({
      preserveScroll: true,
      onStart: () => {
        creating.value = true
      },
      onSuccess: finishCreate,
      onError: (errors) => {
        // 有加入一部分、另一部分被跳過時，伺服器會同時帶成功訊息與跳過原因
        skippedLines.value = (
          errors.skipped ??
          errors.name ??
          errors.fish_ids ??
          '建立失敗，請稍後再試。'
        ).split('\n')
        finishCreate()
      },
      onFinish: () => {
        creating.value = false
      },
    })
  )
}

// 有建立（至少一條放進去）：卡片收起、焦點回標題；全部跳過或重名：卡片留著，焦點回標題看訊息
async function finishCreate() {
  if (page.props.flash?.success) openKey.value = null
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
        announcement.value = `已略過${card.name}`
        await nextTick()
        const next = [...(list.value?.children ?? [])].find((li) => li.dataset.key === nextKey)
        ;(next?.querySelector('[data-testid="name-suggestion-open"]') ?? heading.value)?.focus()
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
