# 恶魔轮盘求解器 · 无尽模式

《恶魔轮盘（Buckshot Roulette）》**单人无尽模式（Double or Nothing）**桌面镜像填表与 Expectimax 实时求解器。纯前端 Vue 3 + TypeScript + Web Worker 架构，所有计算均在浏览器本地完成。

在线地址：[https://buckshotcalc.ryorin.top](https://buckshotcalc.ryorin.top)

## 主要功能

- **完整 9 件道具建模：** 放大镜、手锯、啤酒、手铐、香烟、逆转器、肾上腺素、过期药（默认 40% 回 2 血 / 60% 扣 1 血）、一次性手机。
- **精确规则与边界处理：**
  - 非对称信息集：我方私有 `known[]` 槽位与庄家内部三态认知 `dealerSlot0` 隔离，庄家决策不偷看玩家放大镜/手机情报。
  - 逆转器延迟极性结算：未知逆转后开枪/喝啤酒按翻转前原始弹种扣减剩余计数，放大镜查看立即清算极性。
  - 手锯重置规则：喝啤酒退弹保留 `isSawed`，仅开枪或换弹匣时重置。
  - 手铐三态冷却（无 / 已铐 / 冷却）与换弹清零。
  - 放行满血肾上腺素偷香烟（销毁庄家回血）与条件防偷动作。
- **防失真 Expectimax 引擎：**
  - 根节点统一深度迭代加深（IDDFS）+ 临时深度缓存，避免大局面节点截断导致排行偏移。
  - 任何触发截断的子树结果严禁写入持久精确缓存（零缓存污染）。
  - 跨轮次残局估值包含相对血差、双向对称 1 血危险修正、换弹我方先手红利与剩余道具价值差。
- **零记忆成本交互：**
  - 8 位可视化 12 号霰弹槽架与实时条件概率读数。
  - 上下镜像 9 道具盘（左键 `+1` / 右键 `-1`）、50 步撤销栈（`Ctrl + Z`）与 6 套常用预设。
  - 确定性动作一键推进、随机动作内联结果选择器（含一次性手机槽位选择）、庄家回合 6 键快捷同步。

## 目录结构

```text
src/
├── engine/                 # 纯 TypeScript 求解引擎（无浏览器依赖）
│   ├── types.ts            # GameState、Action、SolveResult 等类型
│   ├── constants.ts        # 道具元数据、过期药概率、估值权重与预算常量
│   ├── probability.ts      # 条件概率、庄家视野概率与弹匣弹出/清算逻辑
│   ├── heuristic.ts        # 跨轮次残局估值与轮中对称截断估值
│   ├── transition.ts       # 合法动作生成与状态转移
│   ├── dealerAi.ts         # 庄家 AI 固定策略树
│   ├── solver.ts           # Expectimax + IDDFS + 防污染记忆化搜索
│   └── __tests__/          # Vitest 核心算法与 5 题专项验收测试
├── worker/
│   └── solver.worker.ts    # Web Worker 后台求解线程
├── stores/
│   └── gameStore.ts        # Pinia 状态管理、撤销栈、防抖与 Worker 调度
└── components/             # Vue 3 桌面镜像填表与右侧决策读数面板
```

## 本地开发与测试

需要 Node.js 20+ 与 pnpm。

```bash
# 安装依赖
pnpm install

# 启动本地开发服务
pnpm dev

# 类型检查
pnpm typecheck

# 运行全部 32 项单元测试
pnpm test

# 构建生产包
pnpm build
```

## 部署到 Cloudflare Pages

项目构建产物为纯静态资源（`dist/`），可直接通过 Wrangler 部署到 Cloudflare Pages（配置位于 `wrangler.jsonc`）：

```bash
pnpm deploy
```
