<template>
  <Head title="魚類分組 | among" />
  <FishAppLayout
    pageTitle="魚類分組"
    mobileBackUrl="/workspace"
    mobileBackText="工作區"
    :showFlash="false"
  >
    <FishGroupFlash />

    <p class="mb-4 text-elder-body text-elder-subtext">把叫法相同或相近的魚歸在一個總稱底下。</p>

    <FishGroupNameSuggestions
      :suggestions="name_suggestions"
      :dismissed="dismissed_suggestions"
      @recheck="recheckSuggestions"
    />

    <button
      ref="toggleButton"
      type="button"
      data-testid="new-group-toggle"
      aria-controls="new-group-form"
      :aria-expanded="formOpen ? 'true' : 'false'"
      class="flex min-h-touch-primary w-full items-center justify-center rounded-lg border-2 border-brand px-4 text-elder-body font-bold transition"
      :class="formOpen ? 'bg-paper-raised text-brand' : 'bg-brand text-white hover:bg-brand-dark'"
      @click="toggleForm"
    >
      新增總稱 <span v-if="formOpen" aria-hidden="true">▴</span>
    </button>

    <form
      v-if="formOpen"
      id="new-group-form"
      class="mt-2 border-y border-rule bg-paper-raised px-4 py-4"
      novalidate
      @submit.prevent="submit"
      @keydown.esc="closeForm"
    >
      <label for="new-group-name" class="block text-elder-body font-bold text-elder-text"
        >總稱名稱</label
      >
      <input
        id="new-group-name"
        name="name"
        ref="nameInput"
        v-model="form.name"
        type="text"
        autocomplete="off"
        :aria-invalid="form.errors.name ? 'true' : 'false'"
        :aria-describedby="form.errors.name ? 'new-group-name-error' : undefined"
        class="mt-1 min-h-touch-primary w-full rounded-lg border border-rule-strong bg-paper-raised px-4 text-elder-body text-elder-text"
      />
      <p v-if="form.errors.name" id="new-group-name-error" class="mt-1 text-elder-aux text-red-700">
        {{ form.errors.name }}
      </p>
      <div role="alert" data-testid="new-group-failure" class="mt-2">
        <FishGroupFailureNotice v-if="submitFailure" :message="submitFailure" @recheck="recheck" />
      </div>
      <div class="mt-3 flex gap-3">
        <button
          type="submit"
          :disabled="form.processing"
          class="min-h-touch-primary flex-1 rounded-lg bg-brand px-4 text-elder-body font-bold text-white hover:bg-brand-dark disabled:opacity-60"
        >
          建立
        </button>
        <button
          type="button"
          data-testid="new-group-cancel"
          class="min-h-touch-primary rounded-lg border-2 border-brand px-6 text-elder-body font-bold text-brand"
          @click="closeForm"
        >
          取消
        </button>
      </div>
    </form>

    <ul v-if="groups.length" class="mt-4">
      <li
        v-for="group in groups"
        :key="group.id"
        data-testid="fish-group-row"
        class="flex min-h-[4.5rem] items-center justify-between gap-3 border-b border-rule py-2"
      >
        <div class="min-w-0">
          <h2 class="break-words font-serif text-elder-name text-elder-text">{{ group.name }}</h2>
          <p class="text-elder-aux text-elder-subtext">
            {{ group.fish_count }} 條<span v-if="group.fish_count === 0">・還沒有魚</span>
          </p>
        </div>
        <Link
          :href="`/admin/fish-groups/${group.id}/edit`"
          :aria-label="`編輯${group.name}`"
          class="flex min-h-touch-secondary shrink-0 items-center px-2 text-elder-body text-brand underline"
        >
          編輯
        </Link>
      </li>
    </ul>
    <p v-else data-testid="fish-groups-empty" class="mt-6 text-elder-body text-elder-subtext">
      還沒有任何總稱。按「新增總稱」建立第一個。
    </p>
  </FishAppLayout>
</template>

<script setup>
import { nextTick, ref } from 'vue'
import { Head, Link, router, useForm } from '@inertiajs/vue3'
import FishAppLayout from '@/Layouts/FishAppLayout.vue'
import FishGroupFlash from '@/Components/Admin/FishGroupFlash.vue'
import FishGroupFailureNotice from '@/Components/Admin/FishGroupFailureNotice.vue'
import FishGroupNameSuggestions from '@/Components/Admin/FishGroupNameSuggestions.vue'
import { unconfirmedMessage, useRequestFailure } from '@/composables/useRequestFailure'

defineProps({
  groups: { type: Array, required: true },
  // 舊的測試與頁面沒帶建議時也能顯示
  name_suggestions: { type: Array, default: () => [] },
  dismissed_suggestions: { type: Array, default: () => [] },
})

const {
  failure: submitFailure,
  track,
  clear: clearFailure,
} = useRequestFailure(
  unconfirmedMessage(
    '建立成功',
    '請按「重新確認」看目前的列表；你輸入的名稱還在，要重送也可以。',
    '總稱可能已經建立'
  )
)

const form = useForm({ name: '' })
const formOpen = ref(false)
const toggleButton = ref(null)
const nameInput = ref(null)

async function toggleForm() {
  if (formOpen.value) {
    closeForm()
    return
  }
  formOpen.value = true
  await nextTick()
  nameInput.value?.focus()
}

// 收合後把焦點還給「新增總稱」按鈕
async function closeForm() {
  formOpen.value = false
  clearFailure()
  form.reset()
  form.clearErrors()
  await nextTick()
  toggleButton.value?.focus()
}

function submit() {
  form.post(
    '/admin/fish-groups',
    track({
      preserveScroll: true,
      onSuccess: closeForm,
      onError: () => nameInput.value?.focus(),
    })
  )
}

// 重新載入列表看實際狀態；表單與輸入的名稱保留
function recheck() {
  router.reload({ only: ['groups'], onSuccess: clearFailure })
}

// 建議區的「重新確認」：重新載入建議與總稱列表
function recheckSuggestions(done) {
  router.reload({
    only: ['groups', 'name_suggestions', 'dismissed_suggestions'],
    onSuccess: done,
  })
}
</script>
