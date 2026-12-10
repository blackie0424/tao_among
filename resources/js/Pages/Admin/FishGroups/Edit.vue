<template>
  <Head :title="`${group.name} | 魚類分組 | among`" />
  <FishAppLayout
    :pageTitle="group.name"
    mobileBackUrl="/admin/fish-groups"
    mobileBackText="魚類分組"
    :showFlash="false"
  >
    <FishGroupFlash />

    <section data-testid="section-name" aria-labelledby="rename-heading">
      <h2 id="rename-heading" class="text-elder-body font-bold text-elder-text">總稱名稱</h2>
      <form id="rename-form" novalidate @submit.prevent="rename">
        <label for="group-name" class="sr-only">總稱名稱</label>
        <input
          id="group-name"
          ref="nameInput"
          v-model="form.name"
          type="text"
          name="name"
          autocomplete="off"
          :aria-invalid="form.errors.name ? 'true' : 'false'"
          :aria-describedby="form.errors.name ? 'group-name-error' : undefined"
          class="mt-1 min-h-touch-primary w-full rounded-lg border border-rule-strong bg-paper-raised px-4 text-elder-body text-elder-text"
        />
        <p v-if="form.errors.name" id="group-name-error" class="mt-1 text-elder-aux text-red-700">
          {{ form.errors.name }}
        </p>
        <div role="alert" data-testid="rename-failure" class="mt-1">
          <FishGroupFailureNotice
            v-if="renameFailure"
            :message="renameFailure"
            @recheck="recheck(clearRenameFailure)"
          />
        </div>
        <div class="mt-2 text-right">
          <button
            type="submit"
            :disabled="form.processing"
            class="min-h-touch-secondary rounded-lg border border-brand px-4 text-elder-body text-brand disabled:opacity-60"
          >
            改名
          </button>
        </div>
      </form>
    </section>

    <section
      data-testid="section-members"
      aria-labelledby="members-heading"
      class="mt-6 border-t border-rule pt-4"
    >
      <h2
        id="members-heading"
        ref="membersHeading"
        tabindex="-1"
        data-testid="members-heading"
        class="text-elder-body font-bold text-elder-text"
      >
        底下的魚（{{ fish.length }}）
      </h2>
      <div role="alert" data-testid="remove-failure" class="mt-1">
        <FishGroupFailureNotice
          v-if="removeFailure"
          :message="removeFailure"
          @recheck="recheck(clearRemoveFailure)"
        />
      </div>
      <ul v-if="fish.length" ref="memberList">
        <li
          v-for="(item, index) in fish"
          :key="item.id"
          data-testid="member-row"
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
            :aria-label="`把${item.name}移出${group.name}`"
            class="min-h-touch-secondary shrink-0 rounded-lg border border-brand px-4 text-elder-body text-brand"
            @click="remove(item, index)"
          >
            移出
          </button>
        </li>
      </ul>
      <p v-else data-testid="members-empty" class="mt-2 text-elder-body text-elder-subtext">
        這個總稱底下還沒有魚。從下面搜尋加入。
      </p>
    </section>

    <FishGroupSuggestions
      :group-id="group.id"
      :group-name="group.name"
      :suggestions="suggestions"
      :excluded="excluded"
      @adopted="focusMembers"
      @recheck="recheck"
    />

    <FishGroupMemberPicker :group-id="group.id" :group-name="group.name" />

    <div class="mt-8 border-t border-rule pt-4">
      <button
        type="button"
        data-testid="delete-group"
        class="flex min-h-touch-secondary w-full items-center justify-center rounded-lg border-2 border-red-700 px-4 text-elder-body text-red-700"
        @click="confirmOpen = true"
      >
        刪除這個總稱
      </button>
    </div>

    <FishGroupDeleteDialog
      v-if="confirmOpen"
      :group-name="group.name"
      :fish-count="fish.length"
      :failure="deleteFailure"
      :processing="deleting"
      @cancel="cancelDelete"
      @confirm="confirmDelete"
      @recheck="router.visit('/admin/fish-groups')"
    />
  </FishAppLayout>
</template>

<script setup>
import { nextTick, ref } from 'vue'
import { Head, router, useForm } from '@inertiajs/vue3'
import FishAppLayout from '@/Layouts/FishAppLayout.vue'
import FishGroupFlash from '@/Components/Admin/FishGroupFlash.vue'
import FishGroupFailureNotice from '@/Components/Admin/FishGroupFailureNotice.vue'
import FishGroupSuggestions from '@/Components/Admin/FishGroupSuggestions.vue'
import FishGroupMemberPicker from '@/Components/Admin/FishGroupMemberPicker.vue'
import FishGroupDeleteDialog from '@/Components/Admin/FishGroupDeleteDialog.vue'
import { unconfirmedMessage, useRequestFailure } from '@/composables/useRequestFailure'

const props = defineProps({
  group: { type: Object, required: true },
  fish: { type: Array, required: true },
  suggestions: { type: Array, default: () => [] },
  excluded: { type: Array, default: () => [] },
})

const groupUrl = `/admin/fish-groups/${props.group.id}`

const form = useForm({ name: props.group.name })
const nameInput = ref(null)
const membersHeading = ref(null)
const memberList = ref(null)
const confirmOpen = ref(false)
const deleting = ref(false)

const RECHECK_HINT = '請按「重新確認」看目前的狀態。'
const {
  failure: renameFailure,
  track: trackRename,
  clear: clearRenameFailure,
} = useRequestFailure(
  unconfirmedMessage('改名成功', `${RECHECK_HINT}你輸入的名稱還在，要重送也可以。`)
)
const {
  failure: removeFailure,
  track: trackRemove,
  clear: clearRemoveFailure,
} = useRequestFailure(unconfirmedMessage('移出成功', RECHECK_HINT))
const {
  failure: deleteFailure,
  track: trackDelete,
  clear: clearDeleteFailure,
} = useRequestFailure(
  unconfirmedMessage('刪除成功', '請按「回到列表確認」。', '總稱有可能已經刪除')
)

function rename() {
  form.put(groupUrl, trackRename({ preserveScroll: true, onError: () => nameInput.value?.focus() }))
}

// 移出後焦點移到下一條的「移出」；沒有下一條就移到標題
function remove(item, index) {
  router.delete(
    `${groupUrl}/fish/${item.id}`,
    trackRemove({
      preserveScroll: true,
      onSuccess: async () => {
        await nextTick()
        const next = memberList.value?.querySelectorAll('button')[index]
        ;(next ?? membersHeading.value)?.focus()
      },
    })
  )
}

// 重新載入這個總稱與底下的魚，看實際狀態；輸入的名稱保留
function recheck(clearFailure) {
  router.reload({ only: ['group', 'fish', 'suggestions', 'excluded'], onSuccess: clearFailure })
}

// 採用後加入的魚出現在「底下的魚」，焦點移到那個標題
async function focusMembers() {
  await nextTick()
  membersHeading.value?.focus()
}

function cancelDelete() {
  confirmOpen.value = false
  clearDeleteFailure()
}

function confirmDelete() {
  deleting.value = true
  router.delete(groupUrl, trackDelete({ onFinish: () => (deleting.value = false) }))
}
</script>
