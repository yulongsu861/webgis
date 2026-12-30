<script setup>
import { computed } from 'vue';
import { FACILITY_TYPES } from '../config/facilityConfig';

const props = defineProps({
  features: Array,
  keyword: String,
  typeFilter: String,
  selectedFid: String,
});
const emit = defineEmits(['update:keyword', 'update:typeFilter', 'select', 'add']);

const total = computed(() => props.features.length);
const activeCount = computed(() => props.features.filter((f) => f.status === '运营中').length);
const totalPopulation = computed(() =>
  props.features.reduce((sum, f) => sum + (Number(f.population) || 0), 0));

function colorOf(type) {
  return FACILITY_TYPES[type] || '#1677ff';
}
</script>

<template>
  <aside class="facility-panel">
    <div class="brand">
      <div class="brand-title">城市便民服务网点管理平台</div>
      <div class="brand-sub">空间数据展示与管理 · WebGIS Demo</div>
    </div>

    <div class="stats">
      <div><b>{{ total }}</b><span>网点总数</span></div>
      <div><b>{{ activeCount }}</b><span>运营中</span></div>
      <div><b>{{ (totalPopulation / 10000).toFixed(1) }}万</b><span>服务人数</span></div>
    </div>

    <div class="tools">
      <input :value="props.keyword" placeholder="搜索网点名称 / 地址" @input="emit('update:keyword', $event.target.value)">
      <select :value="props.typeFilter" @change="emit('update:typeFilter', $event.target.value)">
        <option value="">全部类型</option>
        <option v-for="(_, type) in FACILITY_TYPES" :key="type" :value="type">{{ type }}</option>
      </select>
      <button class="add-btn" @click="emit('add')">＋ 新增网点</button>
    </div>

    <div class="list">
      <div
        v-for="f in props.features" :key="f.fid"
        class="item" :class="{ active: f.fid === props.selectedFid }"
        @click="emit('select', f.fid)"
      >
        <div class="item-head">
          <span class="dot" :style="{ background: colorOf(f.type) }"></span>
          <b>{{ f.name }}</b>
          <span class="tag" :class="{ draft: f.status === '筹建中' }">{{ f.status }}</span>
        </div>
        <div class="item-meta">{{ f.type }} · 服务 {{ (f.population / 10000).toFixed(2) }} 万人</div>
        <div class="item-addr">{{ f.address }}</div>
      </div>
      <p v-if="!props.features.length" class="empty">没有匹配的网点</p>
    </div>
  </aside>
</template>

<style scoped>
.facility-panel {
  position: absolute; top: 0; left: 0; bottom: 0; width: 300px; z-index: 12;
  background: #fff; box-shadow: 2px 0 12px rgba(0,0,0,.1);
  display: flex; flex-direction: column; font-size: 13px;
}
.brand { padding: 16px 16px 12px; background: #1677ff; color: #fff; }
.brand-title { font-size: 15px; font-weight: 600; }
.brand-sub { font-size: 11px; opacity: .85; margin-top: 4px; }
.stats { display: flex; border-bottom: 1px solid #f0f0f0; }
.stats > div { flex: 1; text-align: center; padding: 10px 2px; border-right: 1px solid #f0f0f0; }
.stats > div:last-child { border-right: none; }
.stats b { display: block; font-size: 16px; color: #1677ff; }
.stats span { font-size: 11px; color: #888; }
.tools { padding: 12px 14px 8px; display: grid; gap: 6px; }
input, select {
  padding: 7px 9px; border: 1px solid #d0d7de; border-radius: 6px;
  width: 100%; font-size: 12px; background: #fff;
}
.add-btn {
  padding: 8px; border: none; border-radius: 6px; background: #1677ff;
  color: #fff; font-size: 12px; cursor: pointer;
}
.add-btn:hover { background: #0958d9; }
.list { flex: 1; overflow: auto; padding: 0 10px 12px; }
.item { padding: 10px 8px; border-radius: 7px; cursor: pointer; border: 1px solid transparent; }
.item:hover { background: #f6f8fa; }
.item.active { background: #e6f4ff; border-color: #91caff; }
.item-head { display: flex; align-items: center; gap: 6px; }
.item-head b { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; }
.dot { width: 8px; height: 8px; border-radius: 50%; flex: none; }
.tag { font-size: 10px; color: #389e0d; background: #f6ffed; border-radius: 4px; padding: 1px 5px; flex: none; }
.tag.draft { color: #d46b08; background: #fff7e6; }
.item-meta { color: #666; font-size: 11px; margin-top: 4px; }
.item-addr { color: #999; font-size: 11px; margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.empty { color: #aaa; font-size: 12px; text-align: center; padding: 24px 0; }
</style>
