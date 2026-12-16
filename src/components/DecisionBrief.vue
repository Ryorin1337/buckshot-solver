<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { Action, ActionOutcome } from '../engine';
import { useGameStore } from '../stores/gameStore';

const store = useGameStore();

const reloadLive = ref(2);
const reloadBlank = ref(2);
const phoneSlotIndex = ref(1);

const res = computed(() => store.solveResult);
const best = computed(() => res.value?.ranked[0] ?? null);
const second = computed(() => res.value?.ranked[1] ?? null);

const edgePct = computed(() => {
  if (!best.value || !second.value) return null;
  return (best.value.ev - second.value.ev) * 100;
});

const pendingKind = computed<'shell' | 'med' | 'phone' | null>(() => {
  const a = store.pendingAction;
  if (!a) return null;
  if (a.type === 'shoot') return 'shell';
  const item = a.type === 'item' ? a.item : a.steal;
  if (item === 'med') return 'med';
  if (item === 'phone') return 'phone';
  return 'shell';
});

const phoneCandidateSlots = computed(() => {
  const slots: { index: number; code: string; label: string; isUnknown: boolean }[] = [];
  for (let i = 1; i < store.state.known.length; i++) {
    slots.push({
      index: i,
      code: String(i + 1).padStart(2, '0'),
      label: `第 ${i + 1} 发`,
      isUnknown: store.state.known[i] === 0,
    });
  }
  return slots;
});

watch(
  () => store.pendingAction,
  (action) => {
    if (!action) return;
    const item =
      action.type === 'item'
        ? action.item
        : action.type === 'adrenaline'
          ? action.steal
          : null;
    if (item === 'phone') {
      const firstUnknown = phoneCandidateSlots.value.find((s) => s.isUnknown);
      phoneSlotIndex.value =
        firstUnknown?.index ?? phoneCandidateSlots.value[0]?.index ?? 1;
    }
  },
);

const canSlot0BeLive = computed(() => store.slot0LiveProb > 1e-9);
const canSlot0BeBlank = computed(() => store.slot0LiveProb < 1 - 1e-9);

function formatPct(v: number): string {
  return `${(v * 100).toFixed(1)}%`;
}

function submitOutcome(outcome: ActionOutcome): void {
  if (!store.pendingAction) return;
  store.executeActionWithOutcome(store.pendingAction, outcome);
}

function executeBranchDirectly(action: Action, outcome: ActionOutcome): void {
  store.executeActionWithOutcome(action, outcome);
}

function adjustReload(kind: 'live' | 'blank', delta: number): void {
  if (kind === 'live') {
    const maxAllowed = 8 - reloadBlank.value;
    reloadLive.value = Math.max(0, Math.min(maxAllowed, reloadLive.value + delta));
  } else {
    const maxAllowed = 8 - reloadLive.value;
    reloadBlank.value = Math.max(0, Math.min(maxAllowed, reloadBlank.value + delta));
  }
}

function confirmReload(): void {
  if (reloadLive.value + reloadBlank.value <= 0) return;
  store.startNewMagazine(reloadLive.value, reloadBlank.value);
}
</script>

<template>
  <aside class="flex flex-col gap-4">
    <!-- 顶部静默遥测条：状态、耗时、节点数与错误提示 -->
    <section
      class="rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-card)] px-5 py-4"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2 text-xs">
          <span
            class="h-1.5 w-1.5 rounded-full"
            :style="{
              backgroundColor: store.validationError || store.workerError
                ? 'var(--sem-negative)'
                : store.isSolving || res?.truncated
                  ? 'var(--accent)'
                  : 'var(--sem-positive)',
            }"
          />
          <span
            class="font-medium"
            :style="{
              color: store.validationError || store.workerError
                ? 'var(--sem-negative)'
                : res?.truncated
                  ? 'var(--accent)'
                  : 'var(--text-primary)',
            }"
          >
            {{
              store.validationError || store.workerError
                ? '状态异常'
                : store.isSolving
                  ? '计算中'
                  : res?.truncated
                    ? '快速估值 · 已截断'
                    : '精确求解'
            }}
          </span>
        </div>

        <div
          v-if="res"
          class="flex items-center gap-3 font-mono text-xs tabular-nums text-[var(--text-muted)]"
        >
          <span>{{ res.ms.toFixed(1) }} ms</span>
          <span>{{ res.nodesVisited.toLocaleString() }} 节点</span>
        </div>
      </div>

      <div
        v-if="store.validationError || store.workerError"
        class="mt-3 rounded-[8px] border border-[var(--sem-negative)]/30 bg-[var(--bg-deepest)] px-3 py-2 text-xs"
        style="color: var(--sem-negative)"
      >
        {{ store.validationError || store.workerError }}
      </div>
      <div v-else class="mt-2 truncate text-xs text-[var(--text-muted)]">
        {{ store.lastLog }}
      </div>
    </section>

    <!-- 终局 / 换弹 / 庄家回合态 -->
    <section
      v-if="!store.validationError && res && res.terminal === 'win'"
      class="rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-card)] p-5"
    >
      <div class="text-xs text-[var(--text-muted)]">对局结束</div>
      <div class="mt-2 flex items-baseline justify-between gap-4">
        <div class="text-xl font-medium text-[var(--text-primary)]">我方获胜</div>
        <div
          class="font-mono text-[32px] font-medium leading-none tabular-nums"
          style="color: var(--sem-positive)"
        >
          100.0%
        </div>
      </div>
      <p class="mt-3 text-xs text-[var(--text-secondary)]">
        庄家血量归零，可使用顶部撤销或重置开始下一局
      </p>
    </section>

    <section
      v-else-if="!store.validationError && res && res.terminal === 'loss'"
      class="rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-card)] p-5"
    >
      <div class="text-xs text-[var(--text-muted)]">对局结束</div>
      <div class="mt-2 flex items-baseline justify-between gap-4">
        <div class="text-xl font-medium text-[var(--text-primary)]">我方阵亡</div>
        <div
          class="font-mono text-[32px] font-medium leading-none tabular-nums"
          style="color: var(--sem-negative)"
        >
          0.0%
        </div>
      </div>
      <p class="mt-3 text-xs text-[var(--text-secondary)]">
        可使用顶部撤销回退上一步复盘
      </p>
    </section>

    <section
      v-else-if="!store.validationError && res && res.terminal === 'reload'"
      class="rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-card)] p-5"
    >
      <div class="flex items-baseline justify-between gap-3">
        <h2 class="text-sm font-medium text-[var(--text-primary)]">弹匣已空 · 准备换弹</h2>
        <span class="font-mono text-xl font-medium tabular-nums text-[var(--accent)]">
          {{ formatPct(res.stateEv) }}
        </span>
      </div>
      <p class="mt-2 text-xs text-[var(--text-secondary)]">
        下一轮固定我方先手，手铐与锯管状态清零，选择新弹匣配比继续
      </p>

      <div class="mt-4 flex flex-wrap items-center gap-3">
        <div
          class="flex h-9 items-center gap-2 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-deepest)] px-3 text-xs"
        >
          <span class="h-1.5 w-1.5 rounded-full" style="background-color: var(--shell-live)" />
          <span class="text-[var(--text-secondary)]">实弹</span>
          <button
            type="button"
            class="btn-surface flex h-6 w-6 items-center justify-center rounded-[6px] bg-[var(--bg-card)] font-mono text-[var(--text-primary)] hover:bg-[var(--bg-raised)]"
            @click="adjustReload('live', -1)"
          >
            -
          </button>
          <span class="w-4 text-center font-mono font-medium tabular-nums">
            {{ reloadLive }}
          </span>
          <button
            type="button"
            class="btn-surface flex h-6 w-6 items-center justify-center rounded-[6px] bg-[var(--bg-card)] font-mono text-[var(--text-primary)] hover:bg-[var(--bg-raised)]"
            @click="adjustReload('live', 1)"
          >
            +
          </button>
        </div>

        <div
          class="flex h-9 items-center gap-2 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-deepest)] px-3 text-xs"
        >
          <span class="h-1.5 w-1.5 rounded-full" style="background-color: var(--shell-blank)" />
          <span class="text-[var(--text-secondary)]">空弹</span>
          <button
            type="button"
            class="btn-surface flex h-6 w-6 items-center justify-center rounded-[6px] bg-[var(--bg-card)] font-mono text-[var(--text-primary)] hover:bg-[var(--bg-raised)]"
            @click="adjustReload('blank', -1)"
          >
            -
          </button>
          <span class="w-4 text-center font-mono font-medium tabular-nums">
            {{ reloadBlank }}
          </span>
          <button
            type="button"
            class="btn-surface flex h-6 w-6 items-center justify-center rounded-[6px] bg-[var(--bg-card)] font-mono text-[var(--text-primary)] hover:bg-[var(--bg-raised)]"
            @click="adjustReload('blank', 1)"
          >
            +
          </button>
        </div>

        <button
          type="button"
          :disabled="reloadLive + reloadBlank <= 0"
          class="btn-surface btn-primary-highlight ml-auto h-9 rounded-[8px] bg-[var(--text-primary)] px-4 text-xs font-medium text-[var(--bg-page)] hover:bg-[#f7f2e9] disabled:opacity-35"
          @click="confirmReload"
        >
          装填新弹匣
        </button>
      </div>
    </section>

    <section
      v-else-if="!store.validationError && res && store.state.turn === 'dealer'"
      class="rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-card)] p-5"
    >
      <div class="flex items-baseline justify-between gap-3">
        <h2 class="text-sm font-medium text-[var(--text-primary)]">庄家回合</h2>
        <span class="font-mono text-2xl font-medium tabular-nums text-[var(--text-primary)]">
          {{ formatPct(res.stateEv) }}
        </span>
      </div>
      <p class="mt-2 text-xs text-[var(--text-secondary)]">
        在左侧同步庄家开枪或喝酒结果，或手动切回我方回合
      </p>
      <button
        type="button"
        class="btn-surface mt-4 h-9 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-raised)] px-4 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
        @click="store.setTurn('player')"
      >
        切回我方回合
      </button>
    </section>

    <!-- Moment #2：我方回合决策主面板 -->
    <template v-else-if="!store.validationError && res && best">
      <!-- 当前最优主读数卡（无渐变、高对比骨白主按钮） -->
      <section
        class="rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-card)] p-5"
      >
        <div class="flex items-baseline justify-between gap-2">
          <h2 class="text-xs font-medium text-[var(--text-muted)]">当前最优</h2>
          <span
            v-if="edgePct !== null"
            class="font-mono text-xs tabular-nums text-[var(--text-secondary)]"
          >
            {{ edgePct > 0.05 ? `+${edgePct.toFixed(1)}% 相对次优` : '与次优并列' }}
          </span>
        </div>

        <div class="mt-3 flex items-end justify-between gap-4">
          <div class="min-w-0">
            <div class="truncate text-xl font-medium text-[var(--text-primary)]">
              {{ best.action.label }}
            </div>
            <div class="mt-1 text-xs text-[var(--text-muted)]">
              {{ best.action.stochastic ? '执行后选择随机结果' : '确定性动作，点击立即推进' }}
            </div>
          </div>

          <div class="shrink-0 text-right">
            <div
              class="font-mono text-[32px] font-medium leading-none tabular-nums"
              :style="{
                color: best.ev >= 0.999 ? 'var(--accent)' : 'var(--text-primary)',
              }"
            >
              {{ formatPct(best.ev) }}
            </div>
            <div class="mt-1 text-xs text-[var(--text-muted)]">理论胜率</div>
          </div>
        </div>

        <button
          type="button"
          class="btn-surface btn-primary-highlight mt-5 h-11 w-full rounded-[8px] bg-[var(--text-primary)] text-sm font-medium text-[var(--bg-page)] hover:bg-[#f7f2e9]"
          @click="store.triggerAction(best.action)"
        >
          执行 · {{ best.action.label }}
        </button>

        <!-- 内联随机结果选择器（展开在同一面板底部，视觉不断裂） -->
        <div
          v-if="store.pendingAction"
          class="mt-4 border-t border-[var(--border-hairline)] pt-4"
        >
          <div class="mb-3 flex items-center justify-between">
            <span class="text-xs font-medium text-[var(--accent)]">
              选择「{{ store.pendingAction.label }}」的结果
            </span>
            <button
              type="button"
              class="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              @click="store.cancelPendingAction()"
            >
              取消
            </button>
          </div>

          <!-- 实弹 / 空弹 -->
          <div v-if="pendingKind === 'shell'" class="grid grid-cols-2 gap-2">
            <button
              type="button"
              :disabled="!canSlot0BeLive"
              class="btn-surface flex h-10 items-center justify-center gap-2 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-deepest)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-raised)] disabled:opacity-30"
              @click="submitOutcome({ kind: 'shell', isLive: true })"
            >
              <span class="h-2 w-2 rounded-full" style="background-color: var(--shell-live)" />
              <span>实弹</span>
              <span class="font-mono tabular-nums text-[var(--text-muted)]">
                {{ formatPct(store.slot0LiveProb) }}
              </span>
            </button>
            <button
              type="button"
              :disabled="!canSlot0BeBlank"
              class="btn-surface flex h-10 items-center justify-center gap-2 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-deepest)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-raised)] disabled:opacity-30"
              @click="submitOutcome({ kind: 'shell', isLive: false })"
            >
              <span class="h-2 w-2 rounded-full" style="background-color: var(--shell-blank)" />
              <span>空弹</span>
              <span class="font-mono tabular-nums text-[var(--text-muted)]">
                {{ formatPct(1 - store.slot0LiveProb) }}
              </span>
            </button>
          </div>

          <!-- 过期药 -->
          <div v-else-if="pendingKind === 'med'" class="grid grid-cols-2 gap-2">
            <button
              type="button"
              class="btn-surface flex h-10 items-center justify-center gap-2 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-deepest)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-raised)]"
              @click="submitOutcome({ kind: 'med', healed: true })"
            >
              <span class="h-2 w-2 rounded-full" style="background-color: var(--sem-positive)" />
              <span>生效 (+2 血)</span>
            </button>
            <button
              type="button"
              class="btn-surface flex h-10 items-center justify-center gap-2 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-deepest)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-raised)]"
              @click="submitOutcome({ kind: 'med', healed: false })"
            >
              <span class="h-2 w-2 rounded-full" style="background-color: var(--sem-negative)" />
              <span>失效 (-1 血)</span>
            </button>
          </div>

          <!-- 一次性手机 -->
          <div v-else-if="pendingKind === 'phone'" class="space-y-3">
            <div class="flex flex-wrap gap-2">
              <button
                v-for="slot in phoneCandidateSlots"
                :key="slot.index"
                type="button"
                class="btn-surface h-8 rounded-[6px] border px-3 font-mono text-xs tabular-nums"
                :class="
                  phoneSlotIndex === slot.index
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-deepest)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                "
                @click="phoneSlotIndex = slot.index"
              >
                {{ slot.code }}
              </button>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                class="btn-surface flex h-9 items-center justify-center gap-2 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-deepest)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-raised)]"
                @click="
                  submitOutcome({
                    kind: 'phone',
                    slotIndex: phoneSlotIndex,
                    isLive: true,
                  })
                "
              >
                <span class="h-2 w-2 rounded-full" style="background-color: var(--shell-live)" />
                <span>第 {{ phoneSlotIndex + 1 }} 发实弹</span>
              </button>
              <button
                type="button"
                class="btn-surface flex h-9 items-center justify-center gap-2 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-deepest)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-raised)]"
                @click="
                  submitOutcome({
                    kind: 'phone',
                    slotIndex: phoneSlotIndex,
                    isLive: false,
                  })
                "
              >
                <span class="h-2 w-2 rounded-full" style="background-color: var(--shell-blank)" />
                <span>第 {{ phoneSlotIndex + 1 }} 发空弹</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- 分支预案（仅当最优动作含随机分支时显示） -->
      <section
        v-if="res.topBranches.length > 0"
        class="rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-card)] p-5"
      >
        <div class="mb-3 flex items-baseline justify-between gap-2">
          <h2 class="text-sm font-medium text-[var(--text-primary)]">分支预案</h2>
          <span class="text-xs text-[var(--text-muted)]">点按分支直接推进</span>
        </div>

        <div class="flex flex-col gap-2">
          <button
            v-for="(br, idx) in res.topBranches"
            :key="idx"
            type="button"
            class="btn-surface flex min-h-11 w-full items-center justify-between gap-3 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-deepest)] px-3 py-2 text-left hover:border-[var(--border-strong)] hover:bg-[var(--bg-raised)]"
            @click="executeBranchDirectly(best.action, br.outcome)"
          >
            <div class="min-w-0 flex-1">
              <div class="flex items-baseline gap-2">
                <span class="text-xs font-medium text-[var(--text-primary)]">
                  {{ br.name }}
                </span>
                <span class="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                  {{ formatPct(br.prob) }}
                </span>
              </div>
              <div
                v-if="br.followUp"
                class="mt-1 truncate text-xs text-[var(--text-secondary)]"
              >
                后续建议 → {{ br.followUp }}
              </div>
            </div>
            <span class="shrink-0 font-mono text-sm font-medium tabular-nums text-[var(--text-primary)]">
              {{ formatPct(br.val) }}
            </span>
          </button>
        </div>
      </section>

      <!-- 候选动作胜率排行（仅第 1 名使用黄铜强调条，scaleX GPU 动效） -->
      <section
        class="rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-card)] p-5"
      >
        <div class="mb-3 flex items-baseline justify-between gap-2">
          <div class="flex items-baseline gap-2">
            <h2 class="text-sm font-medium text-[var(--text-primary)]">候选动作</h2>
            <span class="font-mono text-xs tabular-nums text-[var(--text-muted)]">
              {{ res.ranked.length }}
            </span>
          </div>
          <span class="text-xs text-[var(--text-muted)]">点按行直接执行</span>
        </div>

        <div class="flex flex-col gap-1">
          <button
            v-for="(item, idx) in res.ranked"
            :key="item.action.label"
            type="button"
            class="btn-surface group relative flex h-10 w-full items-center gap-3 overflow-hidden rounded-[8px] border px-3 text-left"
            :class="
              idx === 0
                ? 'inset-highlight border-[var(--accent-border)] bg-[var(--bg-raised)]'
                : 'border-transparent bg-[var(--bg-deepest)]/80 hover:border-[var(--border-hairline)] hover:bg-[var(--bg-raised)]'
            "
            @click="store.triggerAction(item.action)"
          >
            <!-- 底部细精度胜率条：只动画 transform: scaleX -->
            <span
              class="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] origin-left transition-transform duration-300 ease-[var(--ease-out)]"
              :style="{
                transform: `scaleX(${Math.max(0.02, item.ev)})`,
                backgroundColor:
                  idx === 0 ? 'var(--accent)' : 'rgba(239, 233, 222, 0.22)',
              }"
            />

            <span
              class="w-6 shrink-0 font-mono text-xs tabular-nums"
              :style="{
                color: idx === 0 ? 'var(--accent)' : 'var(--text-muted)',
              }"
            >
              {{ String(idx + 1).padStart(2, '0') }}
            </span>

            <span
              class="min-w-0 flex-1 truncate text-xs"
              :class="
                idx === 0
                  ? 'font-medium text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]'
              "
            >
              {{ item.action.label }}
            </span>

            <span
              v-if="item.truncated"
              class="shrink-0 font-mono text-xs text-[var(--accent)]"
              title="该分支达到节点上限，使用快速估值"
            >
              估
            </span>

            <span
              class="w-14 shrink-0 text-right font-mono text-xs tabular-nums text-[var(--text-muted)]"
            >
              {{ idx > 0 ? `${((item.ev - best.ev) * 100).toFixed(1)}%` : '最优' }}
            </span>

            <span
              class="w-12 shrink-0 text-right font-mono text-xs font-medium tabular-nums"
              :style="{
                color: idx === 0 ? 'var(--text-primary)' : 'var(--text-secondary)',
              }"
            >
              {{ formatPct(item.ev) }}
            </span>
          </button>
        </div>
      </section>
    </template>
  </aside>
</template>
