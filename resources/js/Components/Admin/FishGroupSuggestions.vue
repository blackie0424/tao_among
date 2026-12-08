<template>
  <section aria-labelledby="suggestions-heading" class="mt-6 border-t border-rule pt-4">
    <h2
      id="suggestions-heading"
      ref="heading"
      tabindex="-1"
      data-testid="suggestions-heading"
      class="text-elder-body font-bold text-elder-text"
    >
      可能也屬於這組的魚（{{ suggestions.length }}）
    </h2>

    <!-- 宣告區要一開始就在畫面上，報讀軟體才會念出之後出現的文字 -->
    <p role="status" data-testid="suggestion-announce" class="sr-only">{{ announcement }}</p>
    <div role="alert" data-testid="suggestion-skipped" class="mt-2">
      <p v-for="line in skippedLines" :key="line" class="text-elder-aux text-red-700">
        {{ line }}
      </p>
    </div>
    <div role="alert" data-testid="suggestion-failure" class="mt-2">
      <FishGroupFailureNotice
        v-if="adoptFailure"
        :message="adoptFailure"
        @recheck="$emit('recheck', clearAdoptFailure)"
      />
    </div>

    <template v-if="suggestions.length">
      <ul ref="list" class="mt-2">
        <li
          v-for="(item, index) in suggestions"
          :key="item.id"
          data-testid="suggestion-row"
          class="flex min-h-[4.5rem] items-center justify-between gap-3 border-b border-rule py-2"
        >
          <label class="flex min-w-0 items-center gap-3">
            <input
              v-model="selected"
              type="checkbox"
              :value="item.id"
              :aria-label="`${item.name}，${item.reason}`"
              class="h-7 w-7 shrink-0 accent-brand"
            />
            <img
              :src="item.image_url"
              alt=""
              width="56"
              height="56"
              class="h-14 w-14 shrink-0 rounded object-cover"
            />
            <span class="min-w-0">
              <span class="block break-words font-serif text-elder-name text-elder-text">{{
                item.name
              }}</span>
              <span class="block text-elder-aux text-elder-subtext">{{ item.reason }}</span>
            </span>
          </label>
          <button
            type="button"
            data-testid="suggestion-exclude"
            :aria-label="`${item.name}不是${groupName}這組`"
            class="min-h-touch-secondary shrink-0 rounded-lg border border-brand px-4 text-elder-body text-brand"
            @click="exclude(item, index)"
          >
            不是這組
          </button>
        </li>
      </ul>

      <div class="sticky bottom-0 mt-3 border-t border-rule bg-paper-raised py-2">
        <p
          aria-live="polite"
          data-testid="suggestion-count"
          class="text-elder-aux text-elder-subtext"
        >
          已勾 {{ selected.length }} 條
        </p>
        <button
          type="button"
          data-testid="suggestion-adopt"
          :disabled="!selected.length || adopting"
          :aria-describedby="selected.length ? undefined : 'suggestion-adopt-hint'"
          class="mt-1 flex min-h-touch-primary w-full items-center justify-center rounded-lg bg-brand px-4 text-elder-body font-bold text-white disabled:opacity-60"
          @click="adopt"
        >
          採用已勾的 {{ selected.length }} 條
        </button>
        <p
          v-if="!selected.length"
          id="suggestion-adopt-hint"
          class="mt-1 text-elder-aux text-elder-subtext"
        >
          請至少勾一條
        </p>
      </div>
    </template>
    <p v-else class="mt-2 text-elder-body text-elder-subtext">目前沒有名字對得上的未分組魚</p>

    <div role="alert" data-testid="exclusion-failure" class="mt-2">
      <FishGroupFailureNotice
        v-if="exclusionFailure"
        :message="exclusionFailure"
        @recheck="$emit('recheck', clearExclusionFailure)"
      />
    </div>

    <details class="mt-4">
      <summary
        ref="excludedSummary"
        class="min-h-touch-secondary cursor-pointer text-elder-body text-elder-text"
      >
        已排除的魚（{{ excluded.length }}）
      </summary>
      <ul v-if="excluded.length">
        <li
          v-for="item in excluded"
          :key="item.id"
          data-testid="exclusion-row"
          class="flex min-h-[4.5rem] items-center justify-between gap-3 border-b border-rule py-2"
        >
          <div class="flex min-w-0 items-center gap-3">
            <img
              :src="item.image_url"
              alt=""
              width="56"
              height="56"
              class="h-14 w-14 shrink-0 rounded object-cover"
            />
            <span class="break-words font-serif text-elder-name text-elder-text">{{
              item.name
            }}</span>
          </div>
          <button
            type="button"
            data-testid="exclusion-restore"
            :aria-label="`恢復推薦${item.name}`"
            class="min-h-touch-secondary shrink-0 rounded-lg border border-brand px-4 text-elder-body text-brand"
            @click="restore(item)"
          >
            恢復推薦
          </button>
        </li>
      </ul>
      <p v-else class="mt-2 text-elder-aux text-elder-subtext">沒有排除的魚</p>
    </details>
  </section>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { router, usePage } from '@inertiajs/vue3'
import FishGroupFailureNotice from '@/Components/Admin/FishGroupFailureNotice.vue'
import { unconfirmedMessage, useRequestFailure } from '@/composables/useRequestFailure'

const props = defineProps({
  groupId: { type: Number, required: true },
  groupName: { type: String, required: true },
  suggestions: { type: Array, required: true },
  excluded: { type: Array, required: true },
})
const emit = defineEmits(['adopted', 'recheck'])

const RECHECK_HINT = '請按「重新確認」看目前的狀態。'
const baseUrl = `/admin/fish-groups/${props.groupId}`
const page = usePage()

const heading = ref(null)
const list = ref(null)
const excludedSummary = ref(null)
const selected = ref(props.suggestions.map((item) => item.id)) // 預設全勾
const adopting = ref(false)
const skippedLines = ref([])
const announcement = ref('')

const {
  failure: adoptFailure,
  track: trackAdopt,
  clear: clearAdoptFailure,
} = useRequestFailure(() =>
  unconfirmedMessage(
    '採用成功',
    `${RECHECK_HINT}你勾選的 ${selected.value.length} 條還在，要重送也可以。`
  )
)
let exclusionAction = '標成「不是這組」'
const {
  failure: exclusionFailure,
  track: trackExclusion,
  clear: clearExclusionFailure,
} = useRequestFailure(() => unconfirmedMessage(exclusionAction, RECHECK_HINT))

// 清單變動時：原本勾著的維持勾著，新出現的魚預設勾起來
let knownIds = new Set(props.suggestions.map((item) => item.id))
watch(
  () => props.suggestions,
  (items) => {
    const ids = items.map((item) => item.id)
    selected.value = ids.filter((id) => selected.value.includes(id) || !knownIds.has(id))
    knownIds = new Set(ids)
  }
)

const adoptedCount = computed(() => (page.props.flash?.success ? 1 : 0))

function adopt() {
  skippedLines.value = []
  announcement.value = ''
  router.post(
    `${baseUrl}/suggestions`,
    { fish_ids: [...selected.value] },
    trackAdopt({
      preserveScroll: true,
      onStart: () => {
        adopting.value = true
      },
      onSuccess: finishAdopt,
      onError: (errors) => {
        skippedLines.value = (errors.skipped ?? errors.fish_ids ?? '加入失敗，請稍後再試。').split(
          '\n'
        )
        finishAdopt()
      },
      onFinish: () => {
        adopting.value = false
      },
    })
  )
}

// 有加入（K≥1）：焦點交給頁面移到「底下的魚」；全部跳過或都已在本組：移到推薦區標題
async function finishAdopt() {
  await nextTick()
  if (adoptedCount.value) emit('adopted')
  else heading.value?.focus()
}

// 排除後焦點移到下一條的勾選框，沒有下一條就移到標題
function exclude(item, index) {
  exclusionAction = '標成「不是這組」'
  router.post(
    `${baseUrl}/exclusions`,
    { fish_id: item.id },
    trackExclusion({
      preserveScroll: true,
      onSuccess: async () => {
        announcement.value = `已排除${item.name}`
        await nextTick()
        const next = list.value?.querySelectorAll('input[type="checkbox"]')[index]
        ;(next ?? heading.value)?.focus()
      },
    })
  )
}

function restore(item) {
  exclusionAction = '恢復推薦'
  router.delete(
    `${baseUrl}/exclusions/${item.id}`,
    trackExclusion({
      preserveScroll: true,
      onSuccess: async () => {
        announcement.value = `已恢復推薦${item.name}`
        await nextTick()
        excludedSummary.value?.focus()
      },
    })
  )
}
</script>
