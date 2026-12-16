<script setup lang="ts">
import type { ItemKey } from '../engine';

defineProps<{
  item: ItemKey;
}>();
</script>

<template>
  <svg
    viewBox="0 0 24 24"
    width="16"
    height="16"
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    class="shrink-0"
  >
    <!-- 放大镜 -->
    <template v-if="item === 'mag'">
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.2-4.2" />
    </template>

    <!-- 手锯 -->
    <template v-else-if="item === 'saw'">
      <path d="M4 15.5 16.5 3l3.5 3.5-2 2-1.5-.5-.5 1.5-1.5-.5-.5 1.5-1.5-.5-.5 1.5-1.5-.5-.5 1.5-2.5 2.5Z" />
      <path d="M4 15.5 2.5 17a2 2 0 0 0 0 2.8l1.7 1.7a2 2 0 0 0 2.8 0L8.5 20" />
    </template>

    <!-- 啤酒 -->
    <template v-else-if="item === 'beer'">
      <path d="M7 9h10v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V9Z" />
      <path d="M17 11h2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-2" />
      <path d="M7 9a3 3 0 0 1 2.2-2.9A3.2 3.2 0 0 1 15 6a2.8 2.8 0 0 1 2 3" />
    </template>

    <!-- 手铐 -->
    <template v-else-if="item === 'cuff'">
      <circle cx="7" cy="15.5" r="4.5" />
      <circle cx="17" cy="15.5" r="4.5" />
      <path d="M8.5 11.2 11 8.5h2l2.5 2.7" />
      <path d="M11 8.5V6.5h2v2" />
    </template>

    <!-- 香烟 -->
    <template v-else-if="item === 'cig'">
      <rect x="3" y="14" width="18" height="4" rx="1" />
      <path d="M16 14v4" />
      <path d="M18.5 11c0-1.6-1.5-1.8-1.5-3.4 0-1 .6-1.8 1.4-2.4" />
    </template>

    <!-- 逆转器 -->
    <template v-else-if="item === 'inv'">
      <path d="M4 9h14l-3.5-3.5" />
      <path d="M20 15H6l3.5 3.5" />
    </template>

    <!-- 肾上腺素 -->
    <template v-else-if="item === 'adrenaline'">
      <path d="m18 2 4 4" />
      <path d="m17 7 3-3" />
      <path d="M19 9 8.7 19.3a1.5 1.5 0 0 1-2.1 0L4.7 17.4a1.5 1.5 0 0 1 0-2.1L15 5" />
      <path d="m11 9 4 4" />
      <path d="m5 19-3 3" />
    </template>

    <!-- 过期药 -->
    <template v-else-if="item === 'med'">
      <path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z" />
      <path d="m8.5 8.5 7 7" />
    </template>

    <!-- 一次性手机 -->
    <template v-else-if="item === 'phone'">
      <rect x="7" y="4" width="10" height="17" rx="2" />
      <path d="M10 4V2.5" />
      <path d="M10 8h4" />
      <path d="M10 14h.01M14 14h.01M10 17h.01M14 17h.01" />
    </template>
  </svg>
</template>
