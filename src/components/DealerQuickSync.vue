<script setup lang="ts">
import { computed } from 'vue';
import { useGameStore, type DealerQuickSyncKind } from '../stores/gameStore';

const store = useGameStore();

const canBeLive = computed(
  () => store.totalShells > 0 && store.slot0LiveProb > 1e-9,
);
const canBeBlank = computed(
  () => store.totalShells > 0 && store.slot0LiveProb < 1 - 1e-9,
);

const buttons: {
  kind: DealerQuickSyncKind;
  title: string;
  tag: '实' | '空';
  isLive: boolean;
}[] = [
  { kind: 'shoot_player_live', title: '打我', tag: '实', isLive: true },
  { kind: 'shoot_player_blank', title: '打我', tag: '空', isLive: false },
  { kind: 'shoot_self_live', title: '自击', tag: '实', isLive: true },
  { kind: 'shoot_self_blank', title: '自击', tag: '空', isLive: false },
  { kind: 'beer_live', title: '喝酒', tag: '实', isLive: true },
  { kind: 'beer_blank', title: '喝酒', tag: '空', isLive: false },
];

function isDisabled(isLive: boolean): boolean {
  return isLive ? !canBeLive.value : !canBeBlank.value;
}
</script>

<template>
  <section
    class="rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-card)] p-4"
  >
    <div class="mb-2 flex flex-wrap items-baseline justify-between gap-2">
      <h2 class="text-sm font-medium text-[var(--text-primary)]">庄家行动同步</h2>
      <span class="text-xs text-[var(--text-muted)]">
        庄家使用其余道具时，直接在上方道具盘或状态栏点选
      </span>
    </div>

    <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      <button
        v-for="btn in buttons"
        :key="btn.kind"
        type="button"
        :disabled="isDisabled(btn.isLive)"
        class="btn-surface flex h-9 items-center justify-between rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-deepest)] px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-raised)] disabled:opacity-30"
        @click="store.applyDealerQuickSync(btn.kind)"
      >
        <span>{{ btn.title }}</span>
        <span class="inline-flex items-center gap-2 font-mono text-xs">
          <span
            class="h-1.5 w-1.5 rounded-full"
            :style="{
              backgroundColor: btn.isLive ? 'var(--shell-live)' : 'var(--shell-blank)',
            }"
          />
          <span
            :style="{
              color: btn.isLive ? 'var(--shell-live-ink)' : 'var(--shell-blank-ink)',
            }"
          >
            {{ btn.tag }}
          </span>
        </span>
      </button>
    </div>
  </section>
</template>
