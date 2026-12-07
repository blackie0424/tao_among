<template>
  <section aria-labelledby="picker-heading" class="mt-6 border-t border-rule pt-4">
    <h2 id="picker-heading" class="text-elder-body font-bold text-elder-text">加入魚</h2>

    <label for="member-search" class="sr-only">搜尋魚名</label>
    <input
      id="member-search"
      v-model="query"
      type="search"
      name="q"
      autocomplete="off"
      placeholder="搜尋魚名…"
      class="mt-2 min-h-touch-primary w-full rounded-lg border border-rule-strong bg-paper-raised px-4 text-elder-body text-elder-text"
    />

    <div role="alert" data-testid="member-search-failure" class="mt-2">
      <div v-if="searchFailed" class="text-elder-aux text-red-700">
        搜尋失敗，可能是網路中斷或逾時。你輸入的字還在。
        <button
          type="button"
          data-testid="member-search-retry"
          class="ml-2 min-h-touch-secondary px-2 text-brand underline"
          @click="runSearch"
        >
          再試一次
        </button>
      </div>
    </div>

    <p v-if="stale && !searchFailed" class="mt-2 text-elder-aux text-elder-subtext">搜尋中…</p>
    <p v-else-if="!searched && !searchFailed" class="mt-2 text-elder-aux text-elder-subtext">
      輸入魚名開始搜尋
    </p>
    <p
      v-else-if="searched && !results.length && !stale"
      class="mt-2 text-elder-aux text-elder-subtext"
    >
      找不到名稱含有「{{ searched }}」的魚
    </p>

    <ul v-if="results.length && !stale" class="mt-2">
      <li
        v-for="fish in results"
        :key="fish.id"
        data-testid="member-option"
        class="border-b border-rule"
      >
        <label
          class="flex min-h-touch-primary items-center gap-3 py-2"
          :class="isMember(fish) ? 'opacity-60' : ''"
        >
          <input
            v-model="selected"
            type="checkbox"
            :value="fish.id"
            :disabled="isMember(fish)"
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
            <span class="block text-elder-aux text-elder-subtext">{{ ownerText(fish) }}</span>
          </span>
        </label>
      </li>
    </ul>
    <p v-if="hasMore && !stale" class="mt-2 text-elder-aux text-elder-subtext">
      還有更多，請輸入更多字
    </p>

    <div class="sticky bottom-0 mt-3 border-t border-rule bg-paper-raised py-2">
      <p
        aria-live="polite"
        data-testid="member-selected-count"
        class="text-elder-aux text-elder-subtext"
      >
        已選 {{ selected.length }} 條
      </p>
      <div role="alert" data-testid="member-add-failure">
        <p v-if="addError" class="text-elder-aux text-red-700">{{ addError }}</p>
        <FishGroupFailureNotice v-else-if="addFailure" :message="addFailure" @recheck="recheck" />
      </div>
      <button
        type="button"
        data-testid="member-add"
        :disabled="!selected.length || adding"
        :aria-describedby="selected.length ? undefined : 'member-add-hint'"
        class="mt-1 flex min-h-touch-primary w-full items-center justify-center rounded-lg bg-brand px-4 text-elder-body font-bold text-white disabled:opacity-60"
        @click="add"
      >
        加入已選的 {{ selected.length }} 條
      </button>
      <p
        v-if="!selected.length"
        id="member-add-hint"
        class="mt-1 text-elder-aux text-elder-subtext"
      >
        請先勾選要加入的魚
      </p>
    </div>
  </section>
</template>

<script setup>
import { ref, watch } from 'vue'
import axios from 'axios'
import { router } from '@inertiajs/vue3'
import FishGroupFailureNotice from '@/Components/Admin/FishGroupFailureNotice.vue'
import { unconfirmedMessage, useRequestFailure } from '@/composables/useRequestFailure'

const SEARCH_DEBOUNCE_MS = 300

const props = defineProps({
  groupId: { type: Number, required: true },
  groupName: { type: String, required: true },
})

const query = ref('')
const results = ref([])
const hasMore = ref(false)
const searched = ref('') // 目前結果是用哪個關鍵字查的
const searchFailed = ref(false)
const stale = ref(false) // 輸入已經變了，眼前的結果不是這個輸入的
const selected = ref([])
const adding = ref(false)
const addError = ref('')
const {
  failure: addFailure,
  track,
  clear: clearAddFailure,
} = useRequestFailure(() =>
  unconfirmedMessage(
    '加入成功',
    `請按「重新確認」看目前的狀態；你勾選的 ${selected.value.length} 條還在，要重送也可以。`
  )
)

let timer = null
let latestSearch = 0
let latestOperation = 0 // 加入與重新確認的序號：只有最新一次操作的確認，才能清掉「還不確定」提示

watch(query, (value) => {
  clearTimeout(timer)
  latestSearch++ // 輸入一變，已經送出的舊查詢就作廢，晚回來也不顯示
  searchFailed.value = false
  if (!value.trim()) {
    clearResults()
    return
  }
  stale.value = true // 舊結果先收起來，不能再勾，等新結果
  timer = setTimeout(runSearch, SEARCH_DEBOUNCE_MS)
})

function clearResults() {
  results.value = []
  hasMore.value = false
  searched.value = ''
  stale.value = false
}

/** @returns {Promise<boolean>} 這次查詢確實完成（沒有被新的輸入取代、也沒有失敗） */
async function runSearch() {
  const keyword = query.value.trim()
  const thisSearch = ++latestSearch
  if (!keyword) {
    clearResults()
    searchFailed.value = false
    return true
  }

  searchFailed.value = false
  stale.value = true // 查詢期間與失敗時，都不顯示可能已經過時的舊結果與歸屬
  try {
    const { data } = await axios.get(`/admin/fish-groups/${props.groupId}/fish-options`, {
      params: { q: keyword },
    })
    if (thisSearch !== latestSearch) return false // 輸入或查詢已經換了
    results.value = data.data
    hasMore.value = data.has_more
    searched.value = keyword
    stale.value = false
    return true
  } catch {
    if (thisSearch === latestSearch) searchFailed.value = true
    return false
  }
}

// 已經在這個總稱裡的魚不能再勾
const isMember = (fish) => fish.group_name === props.groupName

function ownerText(fish) {
  if (isMember(fish)) return '已在這個總稱'
  return `目前：${fish.group_name ?? '未分組'}`
}

function add() {
  addError.value = ''
  latestOperation++
  router.post(
    `/admin/fish-groups/${props.groupId}/fish`,
    { fish_ids: [...selected.value] },
    track({
      preserveScroll: true,
      onStart: () => {
        adding.value = true
      },
      onSuccess: () => {
        selected.value = []
        runSearch() // 「目前屬於」已經變了，重新查
      },
      onError: (errors) => {
        addError.value = errors.fish_ids ?? errors['fish_ids.0'] ?? '加入失敗，請稍後再試。'
      },
      onFinish: () => {
        adding.value = false
      },
    })
  )
}

// 重新載入這個總稱的成員；回傳是否成功
function reloadMembers() {
  return new Promise((resolve) => {
    let ok = false
    router.reload({
      only: ['group', 'fish'],
      onSuccess: () => {
        ok = true
      },
      onFinish: () => resolve(ok),
    })
  })
}

// 加入的回應可能遺失：同時重新查詢（「目前屬於」）與重新載入成員，兩個都確認了才清掉「還不確定」提示
async function recheck() {
  const thisOperation = ++latestOperation
  const [searched, reloaded] = await Promise.all([runSearch(), reloadMembers()])
  // 確認期間又加入了一次（可能又遺失回應），較早的確認不能把新的提示清掉
  if (searched && reloaded && thisOperation === latestOperation) clearAddFailure()
}
</script>
