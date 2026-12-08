<template>
  <Head title="依總稱分組 | among" />
  <FishAppLayout pageTitle="依總稱分組" mobileBackUrl="/" mobileBackText="首頁">
    <h1 class="font-serif text-elder-title text-elder-text">依總稱分組</h1>
    <p class="mb-4 mt-1 text-elder-body text-elder-subtext">
      叫法相同或相近的魚放在一起。左右滑看同一組的魚，點下方露出的一條看各部落的分類。
    </p>
    <FishGroupList :groups="groups" :ungrouped="ungrouped" :tribe-count="tribe_count" />
  </FishAppLayout>
</template>

<script setup>
import { Head } from '@inertiajs/vue3'
import FishAppLayout from '@/Layouts/FishAppLayout.vue'
import FishGroupList from '@/Components/FishGroups/FishGroupList.vue'

// 舊的獨立分組頁，步驟 3 改成轉址到首頁看法後移除
defineProps({
  groups: { type: Array, default: () => [] },
  ungrouped: { type: Array, default: () => [] },
  tribe_count: { type: Number, default: 6 },
})
</script>
