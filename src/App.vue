<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';
import DealerQuickSync from './components/DealerQuickSync.vue';
import DecisionBrief from './components/DecisionBrief.vue';
import HeaderBar from './components/HeaderBar.vue';
import HpAndAmmoPanel from './components/HpAndAmmoPanel.vue';
import ItemBoard from './components/ItemBoard.vue';
import MagazineSlots from './components/MagazineSlots.vue';
import { useGameStore } from './stores/gameStore';

const store = useGameStore();

function onKeyDown(e: KeyboardEvent): void {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    e.preventDefault();
    store.undo();
  }
}

onMounted(() => {
  store.runSolveNow();
  window.addEventListener('keydown', onKeyDown);
});

onUnmounted(() => {
  window.removeEventListener('keydown', onKeyDown);
  store.dispose();
});
</script>

<template>
  <div class="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
    <HeaderBar />

    <main
      class="mx-auto grid max-w-[1440px] grid-cols-1 gap-6 px-6 py-4 xl:grid-cols-12"
    >
      <!-- 左侧：桌面镜像操作区 -->
      <div class="enter-panel flex flex-col gap-3 xl:col-span-7">
        <HpAndAmmoPanel />
        <MagazineSlots />
        <ItemBoard />
        <DealerQuickSync />
      </div>

      <!-- 右侧：决策读数与动作排行 -->
      <div class="enter-panel-delay xl:col-span-5">
        <div class="xl:sticky xl:top-[72px]">
          <DecisionBrief />
        </div>
      </div>
    </main>
  </div>
</template>
