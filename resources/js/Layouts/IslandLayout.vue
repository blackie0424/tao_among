<template>
  <!-- 魚島自己的版面：不共用 among 的導覽列與頁尾（風格見 design-spec.md「魚島」） -->
  <!-- #238 full：3D 主畫面佔滿可見範圍（動態可見高度、不能捲動），不留邊距、不顯示標題列 -->
  <div
    v-if="full"
    data-testid="island-layout"
    class="relative h-dvh w-full overflow-hidden bg-island-sea text-island-ink"
  >
    <slot />
  </div>
  <div v-else data-testid="island-layout" class="min-h-screen bg-island-sea text-island-ink">
    <div class="mx-auto w-full max-w-md px-3 pb-8 pt-4">
      <header v-if="$slots.header" class="flex items-center justify-between gap-3 px-1 pb-3">
        <slot name="header" />
      </header>
      <main>
        <slot />
      </main>
    </div>
  </div>
</template>

<script setup>
defineProps({
  // #238 3D 主畫面滿版（原本的寬版 wide 只有它用，一起換掉）；其他頁面維持手機寬度的單欄
  full: { type: Boolean, default: false },
})
</script>
