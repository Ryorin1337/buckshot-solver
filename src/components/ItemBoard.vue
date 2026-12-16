<script setup lang="ts">
import { ITEM_KEYS, ITEM_META, type ItemKey } from '../engine';
import { useGameStore } from '../stores/gameStore';
import ItemIcon from './ItemIcon.vue';

const store = useGameStore();

const ITEM_HINT: Record<ItemKey, string> = {
  mag: '查看当前膛内弹种',
  saw: '下一发实弹造成 2 点伤害',
  beer: '退出当前发弹药（不重置锯管）',
  cuff: '跳过对手下一个回合',
  cig: '回复 1 点血量',
  inv: '翻转当前膛内弹药极性',
  adrenaline: '偷取并立即使用对手一件道具',
  med: '40% 回 2 血，60% 扣 1 血',
  phone: '随机揭示第 2 发至末发中一发',
};
</script>

<template>
  <section
    class="rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-card)] p-4"
  >
    <!-- 上半区：庄家道具 -->
    <div>
      <div class="mb-2 flex items-baseline justify-between">
        <h2 class="text-sm font-medium text-[var(--text-primary)]">庄家道具</h2>
        <span
          class="font-mono text-xs tabular-nums"
          :style="{
            color:
              store.dealerItemTotal >= 8 ? 'var(--accent)' : 'var(--text-muted)',
          }"
        >
          {{ store.dealerItemTotal }}/8
        </span>
      </div>

      <div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <div
          v-for="key in ITEM_KEYS"
          :key="`d-${key}`"
          class="btn-surface flex h-9 items-center gap-2 rounded-[8px] border px-3 select-none"
          :class="
            store.state.dealerItems[key] > 0
              ? 'inset-highlight border-[var(--border-strong)] bg-[var(--bg-raised)] text-[var(--text-primary)]'
              : 'border-[var(--border-hairline)] bg-[var(--bg-deepest)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-secondary)]'
          "
          :title="`${ITEM_META[key].name}：${ITEM_HINT[key]}（左键 +1，右键 -1）`"
          @click="store.adjustItem('dealer', key, 1)"
          @contextmenu.prevent="store.adjustItem('dealer', key, -1)"
        >
          <ItemIcon :item="key" />
          <span
            class="flex-1 truncate text-xs"
            :class="store.state.dealerItems[key] > 0 ? 'font-medium' : 'font-normal'"
          >
            {{ ITEM_META[key].name }}
          </span>
          <div class="flex shrink-0 items-center gap-1" @click.stop>
            <button
              type="button"
              :disabled="store.state.dealerItems[key] <= 0"
              :aria-label="`庄家${ITEM_META[key].name}减 1`"
              class="btn-surface flex h-6 w-6 items-center justify-center rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-card)] font-mono text-xs text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-25"
              @click="store.adjustItem('dealer', key, -1)"
            >
              -
            </button>
            <span
              class="w-5 text-center font-mono text-xs font-medium tabular-nums"
              :style="{
                color:
                  store.state.dealerItems[key] > 0
                    ? 'var(--accent)'
                    : 'var(--text-muted)',
              }"
            >
              {{ store.state.dealerItems[key] }}
            </span>
            <button
              type="button"
              :disabled="store.dealerItemTotal >= 8"
              :aria-label="`庄家${ITEM_META[key].name}加 1`"
              class="btn-surface flex h-6 w-6 items-center justify-center rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-card)] font-mono text-xs text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-25"
              @click="store.adjustItem('dealer', key, 1)"
            >
              +
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 桌面分界线 -->
    <div class="my-3 flex items-center gap-3">
      <div class="h-px flex-1 bg-[var(--border-hairline)]" />
      <span class="text-xs text-[var(--text-muted)]">左键 +1 · 右键 -1</span>
      <div class="h-px flex-1 bg-[var(--border-hairline)]" />
    </div>

    <!-- 下半区：我方道具（完全镜像对齐） -->
    <div>
      <div class="mb-2 flex items-baseline justify-between">
        <h2 class="text-sm font-medium text-[var(--text-primary)]">我方道具</h2>
        <span
          class="font-mono text-xs tabular-nums"
          :style="{
            color:
              store.playerItemTotal >= 8 ? 'var(--accent)' : 'var(--text-muted)',
          }"
        >
          {{ store.playerItemTotal }}/8
        </span>
      </div>

      <div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <div
          v-for="key in ITEM_KEYS"
          :key="`p-${key}`"
          class="btn-surface flex h-9 items-center gap-2 rounded-[8px] border px-3 select-none"
          :class="
            store.state.playerItems[key] > 0
              ? 'inset-highlight border-[var(--border-strong)] bg-[var(--bg-raised)] text-[var(--text-primary)]'
              : 'border-[var(--border-hairline)] bg-[var(--bg-deepest)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-secondary)]'
          "
          :title="`${ITEM_META[key].name}：${ITEM_HINT[key]}（左键 +1，右键 -1）`"
          @click="store.adjustItem('player', key, 1)"
          @contextmenu.prevent="store.adjustItem('player', key, -1)"
        >
          <ItemIcon :item="key" />
          <span
            class="flex-1 truncate text-xs"
            :class="store.state.playerItems[key] > 0 ? 'font-medium' : 'font-normal'"
          >
            {{ ITEM_META[key].name }}
          </span>
          <div class="flex shrink-0 items-center gap-1" @click.stop>
            <button
              type="button"
              :disabled="store.state.playerItems[key] <= 0"
              :aria-label="`我方${ITEM_META[key].name}减 1`"
              class="btn-surface flex h-6 w-6 items-center justify-center rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-card)] font-mono text-xs text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-25"
              @click="store.adjustItem('player', key, -1)"
            >
              -
            </button>
            <span
              class="w-5 text-center font-mono text-xs font-medium tabular-nums"
              :style="{
                color:
                  store.state.playerItems[key] > 0
                    ? 'var(--accent)'
                    : 'var(--text-muted)',
              }"
            >
              {{ store.state.playerItems[key] }}
            </span>
            <button
              type="button"
              :disabled="store.playerItemTotal >= 8"
              :aria-label="`我方${ITEM_META[key].name}加 1`"
              class="btn-surface flex h-6 w-6 items-center justify-center rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-card)] font-mono text-xs text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-25"
              @click="store.adjustItem('player', key, 1)"
            >
              +
            </button>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
