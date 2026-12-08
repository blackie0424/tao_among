<template>
  <div data-testid="group-tab">
    <TabEditActions
      v-if="canManage"
      :items="[{ label: '管理分組', href: `/admin/fish-groups/${group.id}/edit` }]"
    />
    <h2 class="font-serif text-elder-name text-elder-text">總稱：{{ group.name }}</h2>
    <p data-testid="group-summary" class="mt-1 text-elder-body text-elder-subtext">{{ summary }}</p>
    <div
      v-if="group.fish.length"
      data-testid="group-fish-grid"
      class="mt-4 grid grid-cols-2 gap-x-4 gap-y-6"
    >
      <!-- 卡片內已有魚名文字，照片 alt 留空，報讀軟體才不會把魚名念兩次 -->
      <ItemCard
        v-for="(fish, index) in group.fish"
        :key="fish.id"
        :href="`/fish/${fish.id}`"
        :imageUrl="fish.image_url"
        :title="fish.name"
        :imageStyle="buildImageDisplayStyle(fish.display_image_position, fish.display_image_scale)"
        :index="index"
        imageAlt=""
        :imageAspect="PHOTO_ASPECT"
        variant="fish"
      />
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import ItemCard from '@/Components/UI/ItemCard.vue'
import TabEditActions from '@/Components/Global/TabEditActions.vue'
import { buildImageDisplayStyle } from '@/composables/useImageDisplayStyle'

// 手機版魚類列表卡片的照片框：寬 358px（390px 螢幕扣掉左右各 16px）、高 190px。兩欄不隨欄寬拉成扁長，魚才不會被裁
const PHOTO_ASPECT = 'aspect-[358/190]'

const props = defineProps({
  // 後端 fishGroup prop：{ id, name, fish: 同組其他魚（不含自己） }
  group: { type: Object, required: true },
  canManage: { type: Boolean, default: false },
})

const summary = computed(() => {
  const { name, fish } = props.group
  return fish.length
    ? `同屬總稱「${name}」的還有 ${fish.length} 條魚（不一定是同一種）`
    : `總稱「${name}」底下目前只有這一條魚`
})
</script>
