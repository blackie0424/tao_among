<template>
  <div class="container mx-auto p-4 max-w-2xl">
    <Link :href="`/fish/${fish.id}?tab=basic`" class="inline-block mb-4 text-brand underline">返回魚頁</Link>
    <h1 class="text-elder-title font-bold mb-1">部落名稱</h1>
    <p class="text-elder-body text-elder-subtext mb-4">
      主要名稱：<span class="font-bold text-elder-text">{{ fish.name || '（沒有名稱）' }}</span>
    </p>
    <p v-if="!canUseMainName" class="text-elder-body text-elder-subtext mb-4" data-testid="main-name-unavailable">
      主要名稱是空的、「我不知道」，或還含有「、」，所以不能用「用主要名稱」。
    </p>
    <p v-if="errors.name || errors.tribe" role="alert" class="mb-4 text-red-700 text-elder-body">
      {{ errors.name || errors.tribe }}
    </p>

    <section
      v-for="(names, tribe) in tribes"
      :key="tribe"
      class="mb-6 border border-rule rounded-lg p-4"
      :aria-labelledby="`tribe-${tribe}`"
      :data-testid="`tribe-${tribe}`"
    >
      <h2 :id="`tribe-${tribe}`" class="text-elder-body font-bold mb-2">{{ tribe }}</h2>
      <p v-if="!names.length" class="text-elder-subtext mb-2">沒設定</p>
      <ul v-else class="mb-2">
        <li v-for="row in names" :key="row.id" class="flex flex-wrap items-center gap-2 py-1">
          <template v-if="editingId === row.id">
            <label :for="`rename-${row.id}`" class="sr-only">改名稱（{{ tribe }}）</label>
            <input
              :id="`rename-${row.id}`"
              v-model="editText"
              maxlength="255"
              class="border border-rule rounded px-2 min-h-touch-secondary text-elder-body"
            />
            <button type="button" class="min-h-touch-secondary px-3 rounded bg-brand text-white" @click="saveRename(row)">存檔</button>
            <button type="button" class="min-h-touch-secondary px-3 underline" @click="cancelRename(row)">取消</button>
          </template>
          <template v-else>
            <span class="text-elder-body">{{ row.name }}</span>
            <button :id="`edit-${row.id}`" type="button" class="min-h-touch-secondary px-3 underline text-brand" :aria-label="`改 ${row.name}（${tribe}）`" @click="startRename(row)">改</button>
            <button type="button" class="min-h-touch-secondary px-3 underline text-red-700" :aria-label="`刪除 ${row.name}（${tribe}）`" @click="remove(row)">刪除</button>
          </template>
        </li>
      </ul>

      <div class="flex flex-wrap items-center gap-2">
        <label :for="`new-${tribe}`" class="sr-only">新增名稱（{{ tribe }}）</label>
        <input
          :id="`new-${tribe}`"
          v-model="newNames[tribe]"
          maxlength="255"
          placeholder="新增名稱"
          class="border border-rule rounded px-2 min-h-touch-secondary text-elder-body"
          @keyup.enter="add(tribe)"
        />
        <button type="button" class="min-h-touch-secondary px-3 rounded bg-brand text-white" @click="add(tribe)">新增</button>
        <button
          type="button"
          class="min-h-touch-secondary px-3 rounded border border-rule disabled:opacity-50"
          :disabled="!canUseMainName"
          @click="useMainName(tribe)"
        >
          用主要名稱
        </button>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, nextTick, reactive, ref } from 'vue'
import { Link, router, usePage } from '@inertiajs/vue3'

const props = defineProps({
  fish: Object,
  tribes: Object,
  canUseMainName: Boolean,
})

const base = `/fish/${props.fish.id}/tribe-names`
const errors = computed(() => usePage().props.errors || {})
const newNames = reactive({})
const editingId = ref(null)
const editText = ref('')
const opts = { preserveScroll: true }

function add(tribe) {
  router.post(base, { tribe, name: newNames[tribe] ?? '' }, {
    ...opts,
    onSuccess: () => { newNames[tribe] = '' },
  })
}

function useMainName(tribe) {
  router.post(`${base}/main-name`, { tribe }, opts)
}

function focusById(id) {
  nextTick(() => document.getElementById(id)?.focus())
}

function startRename(row) {
  editingId.value = row.id
  editText.value = row.name
  focusById(`rename-${row.id}`)
}

function cancelRename(row) {
  editingId.value = null
  focusById(`edit-${row.id}`)
}

function saveRename(row) {
  router.put(`${base}/${row.id}`, { name: editText.value, current_name: row.name }, {
    ...opts,
    onSuccess: () => {
      editingId.value = null
      focusById(`edit-${row.id}`)
    },
  })
}

function remove(row) {
  if (!window.confirm(`刪除「${row.name}」？`)) return
  router.delete(`${base}/${row.id}`, { ...opts, data: { current_name: row.name } })
}
</script>
