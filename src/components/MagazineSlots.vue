<script setup lang="ts">
import { computed } from 'vue';
import type { KnownShell } from '../engine';
import { useGameStore } from '../stores/gameStore';

const store = useGameStore();

const MAX_BAYS = 8;

const bays = computed(() => {
  const result: { index: number; code: string; loaded: boolean; state: KnownShell }[] = [];
  for (let i = 0; i < MAX_BAYS; i++) {
    const loaded = i < store.state.known.length;
    result.push({
      index: i,
      code: String(i + 1).padStart(2, '0'),
      loaded,
      state: loaded ? store.state.known[i] : 0,
    });
  }
  return result;
});

const probColor = computed(() => {
  if (store.totalShells === 0) return 'var(--text-muted)';
  if (store.slot0LiveProb >= 0.999) return 'var(--shell-live-ink)';
  if (store.slot0LiveProb <= 0.001) return 'var(--shell-blank-ink)';
  return 'var(--text-primary)';
});
</script>

<template>
  <section
    class="rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-card)] p-4"
  >
    <!-- 标题与第 1 发条件概率读数 -->
    <div class="mb-3 flex flex-wrap items-baseline justify-between gap-3">
      <div class="flex flex-wrap items-baseline gap-3">
        <h2 class="text-sm font-medium text-[var(--text-primary)]">弹匣槽位</h2>
        <span class="font-mono text-xs tabular-nums text-[var(--text-muted)]">
          {{ store.totalShells }}/8 发
        </span>
        <span class="text-xs text-[var(--text-muted)]">
          左键切换已知弹种，右键清空
        </span>
      </div>

      <div v-if="store.totalShells > 0" class="flex items-baseline gap-2">
        <span class="text-xs text-[var(--text-secondary)]">第 1 发实弹</span>
        <span
          class="font-mono text-xl font-medium leading-none tabular-nums"
          :style="{ color: probColor }"
        >
          {{ (store.slot0LiveProb * 100).toFixed(1) }}%
        </span>
        <span
          v-if="store.state.isInverted"
          class="font-mono text-xs text-[var(--accent)]"
        >
          已逆转
        </span>
      </div>
    </div>

    <!-- Moment #1：8 位实体霰弹槽架（01 膛口位带黄铜刻度） -->
    <div
      class="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-deepest)] p-3"
    >
      <div class="grid grid-cols-4 gap-2 sm:grid-cols-8">
        <template v-for="bay in bays" :key="bay.code">
          <!-- 已装弹槽位：实体 12 号霰弹 -->
          <button
            v-if="bay.loaded"
            type="button"
            class="btn-surface group relative flex h-24 flex-col items-center justify-between rounded-[8px] border px-2 py-2"
            :class="
              bay.index === 0
                ? 'border-[var(--accent-border)] bg-[var(--bg-card)]'
                : 'border-[var(--border-hairline)] bg-[var(--bg-card)]/60 hover:border-[var(--border-strong)] hover:bg-[var(--bg-raised)]'
            "
            :title="`第 ${bay.index + 1} 发（左键切换未知/实弹/空弹，右键清空）`"
            @click="store.cycleKnownSlot(bay.index)"
            @contextmenu.prevent="store.clearKnownSlot(bay.index)"
          >
            <!-- 膛口 01 黄铜索引刻度线（专属 Signature 细节） -->
            <span
              v-if="bay.index === 0"
              class="absolute inset-x-3 top-0 h-[2px] rounded-b-[2px] bg-[var(--accent)]"
            />

            <span
              class="font-mono text-xs leading-none tabular-nums"
              :style="{
                color: bay.index === 0 ? 'var(--accent)' : 'var(--text-muted)',
              }"
            >
              {{ bay.index === 0 ? '01·膛' : bay.code }}
            </span>

            <!-- 12 号霰弹壳体 + 棱纹 + 黄铜底缘 -->
            <div class="flex flex-col items-center">
              <!-- 卷口顶盖 -->
              <div
                class="h-1 w-5 rounded-t-[2px]"
                :class="
                  bay.state === 1
                    ? 'bg-[#7b2525]'
                    : bay.state === 2
                      ? 'bg-[#2c4257]'
                      : 'bg-[#1a1816]'
                "
              />
              <!-- 壳体柱身 -->
              <div
                class="relative flex h-7 w-6 items-center justify-center overflow-hidden rounded-t-[1px]"
                :class="
                  bay.state === 1
                    ? 'shell-hull-live'
                    : bay.state === 2
                      ? 'shell-hull-blank'
                      : 'shell-hull-unknown'
                "
              >
                <span
                  v-if="bay.state === 0"
                  class="font-mono text-xs text-[var(--text-muted)]"
                >
                  ?
                </span>
                <!-- 壳体纵向棱纹 -->
                <div
                  v-else
                  class="pointer-events-none absolute inset-y-1 inset-x-1.5 flex justify-between opacity-20"
                >
                  <span class="w-px bg-black" />
                  <span class="w-px bg-white" />
                  <span class="w-px bg-black" />
                </div>
              </div>
              <!-- 黄铜底托 -->
              <div
                class="h-2.5 w-6 rounded-b-[1px]"
                :class="
                  bay.state === 1
                    ? 'shell-brass-live'
                    : bay.state === 2
                      ? 'shell-brass-blank'
                      : 'shell-brass-unknown'
                "
              />
              <!-- 底缘凸边 -->
              <div
                class="h-1 w-7 rounded-[1px]"
                :class="
                  bay.state === 1
                    ? 'shell-brass-live'
                    : bay.state === 2
                      ? 'shell-brass-blank'
                      : 'shell-brass-unknown'
                "
              />
            </div>

            <span
              class="text-xs font-medium leading-none"
              :style="{
                color:
                  bay.state === 1
                    ? 'var(--shell-live-ink)'
                    : bay.state === 2
                      ? 'var(--shell-blank-ink)'
                      : 'var(--text-secondary)',
              }"
            >
              {{ bay.state === 1 ? '实弹' : bay.state === 2 ? '空弹' : '未知' }}
            </span>
          </button>

          <!-- 空槽位：暗色凹槽刻字，保持 8 位弹架完整平衡 -->
          <div
            v-else
            class="flex h-24 flex-col items-center justify-between rounded-[8px] border border-dashed border-[var(--border-hairline)] bg-[var(--bg-page)]/40 px-2 py-2 opacity-50"
          >
            <span class="font-mono text-xs leading-none tabular-nums text-[var(--text-muted)]">
              {{ bay.code }}
            </span>
            <div class="h-10 w-6 rounded-[3px] border border-[var(--border-hairline)] bg-[var(--bg-deepest)]" />
            <span class="font-mono text-xs leading-none text-[var(--text-muted)]">—</span>
          </div>
        </template>
      </div>
    </div>
  </section>
</template>
