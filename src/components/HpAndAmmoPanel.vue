<script setup lang="ts">
import type { CuffState } from '../engine';
import { useGameStore } from '../stores/gameStore';

const store = useGameStore();
const maxHpOptions = [2, 3, 4, 5, 6];
const cuffOptions: { value: CuffState; label: string }[] = [
  { value: 0, label: '无' },
  { value: 1, label: '已铐' },
  { value: 2, label: '冷却' },
];
</script>

<template>
  <section
    class="rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-card)] p-4"
  >
    <!-- 顶部控制行 -->
    <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-3">
        <h2 class="text-sm font-medium text-[var(--text-primary)]">生命与弹匣</h2>
        <div class="flex items-center gap-2">
          <span class="text-xs text-[var(--text-muted)]">上限</span>
          <div
            class="inline-flex rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-deepest)] p-0.5"
          >
            <button
              v-for="n in maxHpOptions"
              :key="n"
              type="button"
              class="btn-surface h-7 w-7 rounded-[6px] font-mono text-xs font-medium tabular-nums"
              :class="
                store.state.maxHp === n
                  ? 'inset-highlight bg-[var(--bg-raised)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
              "
              @click="store.setMaxHp(n)"
            >
              {{ n }}
            </button>
          </div>
        </div>
      </div>

      <!-- 回合归属切换 -->
      <div
        class="inline-flex rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-deepest)] p-0.5"
      >
        <button
          type="button"
          class="btn-surface h-7 rounded-[6px] px-3 text-xs font-medium"
          :class="
            store.state.turn === 'player'
              ? 'inset-highlight bg-[var(--bg-raised)] text-[var(--text-primary)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
          "
          @click="store.setTurn('player')"
        >
          我方回合
        </button>
        <button
          type="button"
          class="btn-surface h-7 rounded-[6px] px-3 text-xs font-medium"
          :class="
            store.state.turn === 'dealer'
              ? 'inset-highlight bg-[var(--bg-raised)] text-[var(--text-primary)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
          "
          @click="store.setTurn('dealer')"
        >
          庄家回合
        </button>
      </div>
    </div>

    <!-- 非对称双栏：左 7 列生命电荷监视器 + 右 5 列实空弹配比 -->
    <div class="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <!-- 生命电荷区 -->
      <div
        class="flex flex-col justify-between gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-deepest)] p-3 lg:col-span-7"
      >
        <!-- 庄家血量 -->
        <div class="flex h-8 items-center gap-3">
          <span class="w-10 shrink-0 text-xs text-[var(--text-secondary)]">庄家</span>
          <div class="flex flex-1 gap-1">
            <span
              v-for="i in store.state.maxHp"
              :key="`dhp-${i}`"
              class="h-2 flex-1 rounded-[2px] transition-colors duration-150"
              :style="{
                backgroundColor:
                  i <= store.state.dealerHp
                    ? store.state.dealerHp === 1
                      ? 'var(--sem-negative)'
                      : 'var(--sem-positive)'
                    : 'var(--bg-raised)',
              }"
            />
          </div>
          <span
            class="w-10 shrink-0 text-right font-mono text-sm font-medium tabular-nums"
            :style="{
              color:
                store.state.dealerHp <= 1
                  ? 'var(--sem-negative)'
                  : 'var(--text-primary)',
            }"
          >
            {{ store.state.dealerHp }}/{{ store.state.maxHp }}
          </span>
          <div class="flex shrink-0 items-center gap-1">
            <button
              type="button"
              :disabled="store.state.dealerHp <= 0"
              aria-label="庄家血量减 1"
              class="btn-surface flex h-7 w-7 items-center justify-center rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-card)] font-mono text-sm text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-raised)] disabled:opacity-30"
              @click="store.adjustHp('dealer', -1)"
            >
              -
            </button>
            <button
              type="button"
              :disabled="store.state.dealerHp >= store.state.maxHp"
              aria-label="庄家血量加 1"
              class="btn-surface flex h-7 w-7 items-center justify-center rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-card)] font-mono text-sm text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-raised)] disabled:opacity-30"
              @click="store.adjustHp('dealer', 1)"
            >
              +
            </button>
          </div>
        </div>

        <div class="h-px bg-[var(--border-hairline)]" />

        <!-- 我方血量 -->
        <div class="flex h-8 items-center gap-3">
          <span class="w-10 shrink-0 text-xs text-[var(--text-secondary)]">我方</span>
          <div class="flex flex-1 gap-1">
            <span
              v-for="i in store.state.maxHp"
              :key="`php-${i}`"
              class="h-2 flex-1 rounded-[2px] transition-colors duration-150"
              :style="{
                backgroundColor:
                  i <= store.state.playerHp
                    ? store.state.playerHp === 1
                      ? 'var(--sem-negative)'
                      : 'var(--sem-positive)'
                    : 'var(--bg-raised)',
              }"
            />
          </div>
          <span
            class="w-10 shrink-0 text-right font-mono text-sm font-medium tabular-nums"
            :style="{
              color:
                store.state.playerHp <= 1
                  ? 'var(--sem-negative)'
                  : 'var(--text-primary)',
            }"
          >
            {{ store.state.playerHp }}/{{ store.state.maxHp }}
          </span>
          <div class="flex shrink-0 items-center gap-1">
            <button
              type="button"
              :disabled="store.state.playerHp <= 0"
              aria-label="我方血量减 1"
              class="btn-surface flex h-7 w-7 items-center justify-center rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-card)] font-mono text-sm text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-raised)] disabled:opacity-30"
              @click="store.adjustHp('player', -1)"
            >
              -
            </button>
            <button
              type="button"
              :disabled="store.state.playerHp >= store.state.maxHp"
              aria-label="我方血量加 1"
              class="btn-surface flex h-7 w-7 items-center justify-center rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-card)] font-mono text-sm text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-raised)] disabled:opacity-30"
              @click="store.adjustHp('player', 1)"
            >
              +
            </button>
          </div>
        </div>
      </div>

      <!-- 弹药计数区：中性深底 + 克制弹色圆点 -->
      <div
        class="flex flex-col justify-between gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-deepest)] p-3 lg:col-span-5"
      >
        <!-- 实弹 -->
        <div class="flex h-8 items-center justify-between gap-3">
          <div class="flex items-center gap-2">
            <span
              class="h-2 w-2 shrink-0 rounded-full"
              style="background-color: var(--shell-live)"
            />
            <span class="text-xs text-[var(--text-secondary)]">实弹</span>
          </div>
          <div class="flex items-center gap-3">
            <span
              class="w-6 text-right font-mono text-base font-medium tabular-nums"
              style="color: var(--shell-live-ink)"
            >
              {{ store.state.live }}
            </span>
            <div class="flex items-center gap-1">
              <button
                type="button"
                :disabled="store.state.live <= 0"
                aria-label="实弹减 1"
                class="btn-surface flex h-7 w-7 items-center justify-center rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-card)] font-mono text-sm text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-raised)] disabled:opacity-30"
                @click="store.adjustAmmo('live', -1)"
              >
                -
              </button>
              <button
                type="button"
                :disabled="store.totalShells >= 8"
                aria-label="实弹加 1"
                class="btn-surface flex h-7 w-7 items-center justify-center rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-card)] font-mono text-sm text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-raised)] disabled:opacity-30"
                @click="store.adjustAmmo('live', 1)"
              >
                +
              </button>
            </div>
          </div>
        </div>

        <div class="h-px bg-[var(--border-hairline)]" />

        <!-- 空弹 -->
        <div class="flex h-8 items-center justify-between gap-3">
          <div class="flex items-center gap-2">
            <span
              class="h-2 w-2 shrink-0 rounded-full"
              style="background-color: var(--shell-blank)"
            />
            <span class="text-xs text-[var(--text-secondary)]">空弹</span>
          </div>
          <div class="flex items-center gap-3">
            <span
              class="w-6 text-right font-mono text-base font-medium tabular-nums"
              style="color: var(--shell-blank-ink)"
            >
              {{ store.state.blank }}
            </span>
            <div class="flex items-center gap-1">
              <button
                type="button"
                :disabled="store.state.blank <= 0"
                aria-label="空弹减 1"
                class="btn-surface flex h-7 w-7 items-center justify-center rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-card)] font-mono text-sm text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-raised)] disabled:opacity-30"
                @click="store.adjustAmmo('blank', -1)"
              >
                -
              </button>
              <button
                type="button"
                :disabled="store.totalShells >= 8"
                aria-label="空弹加 1"
                class="btn-surface flex h-7 w-7 items-center justify-center rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-card)] font-mono text-sm text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-raised)] disabled:opacity-30"
                @click="store.adjustAmmo('blank', 1)"
              >
                +
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 回合状态条 -->
    <div
      class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[var(--border-hairline)] pt-3"
    >
      <button
        type="button"
        class="btn-surface inline-flex h-8 items-center gap-2 rounded-[8px] border px-3 text-xs font-medium"
        :class="
          store.state.isSawed
            ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
            : 'border-[var(--border-hairline)] bg-[var(--bg-deepest)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
        "
        title="下一发实弹造成 2 点伤害；喝啤酒不重置，开枪或换弹后重置"
        @click="store.toggleSawed()"
      >
        <span
          class="h-1.5 w-1.5 rounded-full"
          :style="{
            backgroundColor: store.state.isSawed ? 'var(--accent)' : 'var(--text-muted)',
          }"
        />
        枪管锯断
      </button>

      <button
        type="button"
        class="btn-surface inline-flex h-8 items-center gap-2 rounded-[8px] border px-3 text-xs font-medium"
        :class="
          store.state.isInverted
            ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
            : 'border-[var(--border-hairline)] bg-[var(--bg-deepest)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
        "
        title="未知弹位使用逆转器后的延迟极性标记"
        @click="store.toggleInverted()"
      >
        <span
          class="h-1.5 w-1.5 rounded-full"
          :style="{
            backgroundColor: store.state.isInverted ? 'var(--accent)' : 'var(--text-muted)',
          }"
        />
        未知逆转
      </button>

      <div class="flex items-center gap-2">
        <span class="text-xs text-[var(--text-muted)]">庄家手铐</span>
        <div
          class="inline-flex rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-deepest)] p-0.5"
        >
          <button
            v-for="opt in cuffOptions"
            :key="`dc-${opt.value}`"
            type="button"
            class="btn-surface h-7 rounded-[6px] px-2 text-xs font-medium"
            :class="
              store.state.dealerCuff === opt.value
                ? opt.value === 1
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'inset-highlight bg-[var(--bg-raised)] text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
            "
            @click="store.setCuff('dealer', opt.value)"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>

      <div class="flex items-center gap-2">
        <span class="text-xs text-[var(--text-muted)]">我方手铐</span>
        <div
          class="inline-flex rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-deepest)] p-0.5"
        >
          <button
            v-for="opt in cuffOptions"
            :key="`pc-${opt.value}`"
            type="button"
            class="btn-surface h-7 rounded-[6px] px-2 text-xs font-medium"
            :class="
              store.state.playerCuff === opt.value
                ? opt.value === 1
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'inset-highlight bg-[var(--bg-raised)] text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
            "
            @click="store.setCuff('player', opt.value)"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>
    </div>
  </section>
</template>
