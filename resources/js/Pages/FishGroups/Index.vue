<template>
  <Head title="依總稱分組 | among" />
  <FishAppLayout pageTitle="依總稱分組" mobileBackUrl="/" mobileBackText="首頁">
    <h1 class="font-serif text-elder-title text-elder-text">依總稱分組</h1>
    <p class="mb-4 mt-1 text-elder-body text-elder-subtext">
      叫法相同或相近的魚放在一起。點總稱展開。
    </p>

    <p
      v-if="!groups.length"
      data-testid="groups-empty"
      class="mb-4 text-elder-body text-elder-text"
    >
      還沒有分組，田調人員建立後會出現在這裡
    </p>

    <div class="border-b border-rule">
      <details
        v-for="row in rows"
        :key="row.key"
        :data-testid="`group-${row.key}`"
        :open="isOpen(row.key)"
        class="group border-t border-rule"
        @toggle="setOpen(row.key, $event.target.open)"
      >
        <summary
          :aria-label="`${row.name}，${row.fish.length} 條`"
          class="flex min-h-touch-primary cursor-pointer list-none items-center justify-between gap-3 py-1 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/30 [&::-webkit-details-marker]:hidden"
        >
          <span v-if="row.ungrouped" class="text-elder-name text-elder-subtext">
            未分組（{{ row.fish.length }} 條）
          </span>
          <template v-else>
            <span class="font-serif text-elder-name font-bold text-elder-text">{{ row.name }}</span>
            <span class="ml-auto text-elder-body text-elder-subtext">{{ row.fish.length }} 條</span>
          </template>
          <svg
            aria-hidden="true"
            class="h-6 w-6 flex-shrink-0 text-elder-subtext transition-transform group-open:rotate-90"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            viewBox="0 0 24 24"
          >
            <path d="M9 6l6 6-6 6" />
          </svg>
        </summary>
        <ul class="mb-3 ml-2 border-l-2 border-rule pl-6">
          <li v-for="item in row.fish" :key="item.id">
            <Link
              :href="`/fish/${item.id}?from=fish-groups`"
              class="flex min-h-touch-primary items-center gap-3 text-elder-text hover:text-brand focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/30"
            >
              <img
                :src="item.image_url"
                alt=""
                loading="lazy"
                width="64"
                height="48"
                class="h-12 w-16 flex-shrink-0 rounded border border-rule-strong object-cover"
              />
              <span class="font-serif text-elder-body">{{ item.name }}</span>
            </Link>
          </li>
        </ul>
      </details>
    </div>
  </FishAppLayout>
</template>

<script setup>
import { computed } from 'vue'
import { Head, Link } from '@inertiajs/vue3'
import FishAppLayout from '@/Layouts/FishAppLayout.vue'
import { UNGROUPED_KEY, useFishGroupExpansion } from '@/composables/useFishGroupExpansion'

const props = defineProps({
  // [{ id, name, fish_count, fish: [{ id, name, image_url }] }]，後端已排好、只含有魚的總稱
  groups: { type: Array, default: () => [] },
  // [{ id, name, image_url }]
  ungrouped: { type: Array, default: () => [] },
})

// 總稱在前、未分組固定最後；未分組 0 條時不列
const rows = computed(() => [
  ...props.groups.map((group) => ({ key: group.id, name: group.name, fish: group.fish })),
  ...(props.ungrouped.length
    ? [{ key: UNGROUPED_KEY, name: '未分組', fish: props.ungrouped, ungrouped: true }]
    : []),
])

const { isOpen, setOpen } = useFishGroupExpansion(rows.value.map((row) => row.key))
</script>
