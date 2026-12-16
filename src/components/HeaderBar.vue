<script setup lang="ts">
import { ref } from 'vue';
import { PRESET_SCENARIOS, useGameStore } from '../stores/gameStore';

const store = useGameStore();
const selectedPreset = ref<string>('');

function onSelectPreset(event: Event): void {
  const select = event.target as HTMLSelectElement;
  const id = select.value;
  if (!id) return;
  store.loadPreset(id);
  selectedPreset.value = '';
}
</script>

<template>
  <header
    class="sticky top-0 z-20 border-b border-[var(--border-hairline)] bg-[var(--bg-page)]/95 backdrop-blur-sm"
  >
    <div
      class="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-4 px-6"
    >
      <!-- 品牌标识：纯平单色双膛几何标记 + 产品名 -->
      <div class="flex items-center gap-3">
        <svg
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
          class="shrink-0 text-[var(--accent)]"
        >
          <circle cx="8" cy="12" r="4.5" />
          <circle cx="16" cy="12" r="4.5" />
          <circle cx="8" cy="12" r="1.2" fill="currentColor" stroke="none" />
        </svg>
        <div class="flex items-baseline gap-2">
          <h1 class="text-base font-medium leading-none text-[var(--text-primary)]">
            恶魔轮盘求解器
          </h1>
          <span class="text-xs text-[var(--text-muted)]">无尽模式</span>
        </div>
      </div>

      <!-- 顶部工具栏：统一 32px 高度、8px 圆角、安静中性色 -->
      <div class="flex items-center gap-2">
        <div class="relative">
          <select
            v-model="selectedPreset"
            aria-label="预设局面"
            class="btn-surface h-8 appearance-none rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-card)] pl-3 pr-8 text-xs text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-raised)]"
            @change="onSelectPreset"
          >
            <option value="" disabled>预设局面</option>
            <option v-for="p in PRESET_SCENARIOS" :key="p.id" :value="p.id">
              {{ p.name }}
            </option>
          </select>
          <svg
            viewBox="0 0 24 24"
            width="14"
            height="14"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
            class="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </div>

        <button
          type="button"
          class="btn-surface h-8 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-card)] px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-raised)]"
          title="保留双方血量与剩余道具，清空手铐和锯管并装填新弹匣"
          @click="store.startNewMagazine(2, 2)"
        >
          新弹匣
        </button>

        <button
          type="button"
          :disabled="!store.canUndo"
          class="btn-surface inline-flex h-8 items-center gap-2 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-card)] px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-raised)] disabled:opacity-35"
          @click="store.undo()"
        >
          <span>撤销</span>
          <span
            v-if="store.undoCount > 0"
            class="font-mono text-xs tabular-nums text-[var(--text-secondary)]"
          >
            {{ store.undoCount }}
          </span>
          <kbd
            class="hidden rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-deepest)] px-1.5 py-0.5 font-mono text-xs leading-none text-[var(--text-muted)] sm:inline"
          >
            Ctrl Z
          </kbd>
        </button>

        <button
          type="button"
          class="btn-surface h-8 rounded-[8px] border border-[var(--border-hairline)] bg-transparent px-3 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)]"
          @click="store.resetAll()"
        >
          重置
        </button>
      </div>
    </div>
  </header>
</template>
