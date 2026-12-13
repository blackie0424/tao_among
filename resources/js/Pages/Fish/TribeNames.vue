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

    <section v-if="legacyNames.length" class="mb-6 border border-rule rounded-lg p-4" aria-labelledby="legacy-heading" data-testid="legacy-names">
      <h2 id="legacy-heading" class="text-elder-body font-bold mb-1">舊名稱（還沒搬完）</h2>
      <p class="text-elder-subtext mb-3">這些名稱還留在魚名裡。勾選它屬於哪些部落後按「存歸類」；這不會改魚名。</p>
      <fieldset v-for="item in legacyNames" :key="item.name" class="mb-4">
        <legend class="text-elder-body font-bold">
          {{ item.name }}
          <span v-if="!item.tribes.length" class="font-normal text-elder-subtext">（尚未歸類）</span>
        </legend>
        <div class="flex flex-wrap gap-x-4 gap-y-1 my-1">
          <label v-for="tribe in tribeKeys" :key="tribe" class="inline-flex items-center gap-1 min-h-touch-secondary">
            <input v-model="selected[item.name]" type="checkbox" :value="tribe" />
            {{ tribe }}
          </label>
        </div>
        <div class="flex flex-wrap items-center gap-3">
          <button type="button" class="min-h-touch-secondary px-3 rounded bg-brand text-white" @click="classify(item)">存歸類</button>
          <!-- 已經歸到至少一個部落才開放；移除後這個名稱仍在各部落名稱裡，魚頁與清單照樣列出 -->
          <button
            type="button"
            class="min-h-touch-secondary px-3 rounded border border-red-600 text-red-700 disabled:opacity-50"
            :disabled="!item.tribes.length"
            :aria-describedby="`remove-hint-${item.name}`"
            data-testid="remove-legacy"
            @click="removeLegacy(item)"
          >
            從魚名移除
          </button>
          <span :id="`remove-hint-${item.name}`" class="text-elder-aux text-elder-subtext">
            {{ item.tribes.length ? '會先備份，部落名稱不受影響' : '先歸到至少一個部落才能移除' }}
          </span>
        </div>
      </fieldset>
    </section>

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

    <section v-if="backups.length" class="mt-8 border border-rule rounded-lg p-4" aria-labelledby="backup-heading" data-testid="backups">
      <h2 id="backup-heading" class="text-elder-body font-bold mb-1">還原</h2>
      <p class="text-elder-subtext mb-2">每次異動前自動備份，保留最近 5 份。還原只改魚名與部落名稱，不改錄音。</p>
      <ul>
        <li v-for="b in backups" :key="b.id" class="flex flex-wrap items-center gap-2 py-1">
          <span>{{ b.created_at }} 之前的狀態</span>
          <button type="button" class="min-h-touch-secondary px-3 underline text-brand" @click="openPreview(b, $event)">還原到這份…</button>
        </li>
      </ul>
    </section>

    <div v-if="preview" ref="dialogRoot" class="fixed inset-0 bg-black/40 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="restore-title" data-testid="restore-dialog" @keydown.esc="closePreview" @keydown.tab="trapTab">
      <div class="bg-white rounded-lg p-4 max-w-lg w-full">
        <h2 id="restore-title" ref="dialogTitle" tabindex="-1" class="text-elder-body font-bold mb-2">確認還原到 {{ preview.backup.created_at }} 之前</h2>
        <p v-if="preview.loading" role="status">讀取差異中…</p>
        <p v-if="preview.error" role="alert" class="text-red-700">{{ preview.error }}</p>
        <template v-if="!preview.loading && !preview.error">
          <p v-if="!preview.fish_name && !preview.add.length && !preview.remove.length">目前狀態與這份備份相同，沒有要改的。</p>
          <p v-if="preview.fish_name">魚名：「{{ preview.fish_name.from }}」→「{{ preview.fish_name.to }}」</p>
          <ul v-if="preview.add.length" class="mb-1">
            <li v-for="r in preview.add" :key="`a-${r.tribe}-${r.name}`">新增：{{ r.tribe }}　{{ r.name }}</li>
          </ul>
          <ul v-if="preview.remove.length" class="mb-1">
            <li v-for="r in preview.remove" :key="`r-${r.tribe}-${r.name}`">移除：{{ r.tribe }}　{{ r.name }}</li>
          </ul>
        </template>
        <div class="flex gap-2 mt-3">
          <button v-if="preview.token" type="button" class="min-h-touch-secondary px-3 rounded bg-brand text-white disabled:opacity-50" :disabled="restoring" @click="confirmRestore">{{ restoring ? '還原中…' : '確認還原' }}</button>
          <button type="button" class="min-h-touch-secondary px-3 underline disabled:opacity-50" :disabled="restoring" @click="closePreview">取消</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, reactive, ref } from 'vue'
import { Link, router, usePage } from '@inertiajs/vue3'

const props = defineProps({
  fish: Object,
  tribes: Object,
  canUseMainName: Boolean,
  legacyNames: { type: Array, default: () => [] },
  backups: { type: Array, default: () => [] },
})

const base = `/fish/${props.fish.id}/tribe-names`
const errors = computed(() => usePage().props.errors || {})
const tribeKeys = Object.keys(props.tribes)
const selected = reactive(Object.fromEntries(props.legacyNames.map((l) => [l.name, [...l.tribes]])))
const preview = ref(null)
const dialogTitle = ref(null)
const dialogRoot = ref(null)
const restoring = ref(false)
let opener = null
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

function removeLegacy(item) {
  if (!item.tribes.length) return
  if (!window.confirm(`把「${item.name}」從魚名移除？部落名稱會保留，之後還能從備份還原。`)) return
  router.post(`${base}/remove-legacy`, { name: item.name }, opts)
}

function classify(item) {
  router.post(`${base}/classify`, { name: item.name, tribes: selected[item.name] ?? [] }, opts)
}

let previewSeq = 0

async function openPreview(backup, event) {
  opener = event?.currentTarget ?? null
  const seq = ++previewSeq
  preview.value = { backup, loading: true, token: null, fish_name: null, add: [], remove: [], error: null }
  nextTick(() => dialogTitle.value?.focus())
  try {
    const res = await fetch(`${base}/backups/${backup.id}/preview`, { headers: { Accept: 'application/json' } })
    const data = await res.json()
    if (seq !== previewSeq || !preview.value) return // 已關閉或換成別份備份：舊回應不套用
    preview.value = res.ok
      ? { ...preview.value, ...data, loading: false }
      : { ...preview.value, loading: false, error: data.message || '讀不到這份備份' }
  } catch (e) {
    if (seq !== previewSeq || !preview.value) return
    preview.value = { ...preview.value, loading: false, error: '讀不到這份備份' }
  }
}

function closePreview() {
  if (restoring.value) return // 還原送出中不能關，才看得到成功或失敗
  previewSeq++
  preview.value = null
  nextTick(() => opener?.focus())
}

function confirmRestore() {
  if (!preview.value?.token || restoring.value) return
  const seq = previewSeq
  restoring.value = true
  router.post(`${base}/backups/${preview.value.backup.id}/restore`, { preview_token: preview.value.token }, {
    ...opts,
    onSuccess: () => {
      restoring.value = false
      closePreview()
    },
    onError: (errs) => {
      // 送出期間視窗不能關，所以回來時視窗還在；仍檢查歸屬，避免舊回呼動到新開的預覽
      if (seq !== previewSeq || !preview.value) return
      preview.value = { ...preview.value, token: null, error: errs.backup || errs.preview_token || '還原失敗，資料沒有任何改動' }
    },
    onFinish: () => { restoring.value = false },
  })
}

function trapTab(event) {
  const items = [...dialogRoot.value.querySelectorAll('button, [href], input, [tabindex="-1"]')].filter((el) => !el.disabled)
  if (!items.length) return
  const first = items[0]
  const last = items[items.length - 1]
  const active = document.activeElement
  if (event.shiftKey && (active === first || !dialogRoot.value.contains(active))) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && (active === last || !dialogRoot.value.contains(active))) {
    event.preventDefault()
    first.focus()
  }
}

function remove(row) {
  if (!window.confirm(`刪除「${row.name}」？`)) return
  router.delete(`${base}/${row.id}`, { ...opts, data: { current_name: row.name } })
}
</script>
