<script setup>
import { ref, watch } from 'vue';
import { BUFFER_OPTIONS, FACILITY_TYPES } from '../config/facilityConfig';

const props = defineProps({
  feature: Object,
  isNew: Boolean,
  coverage: Object,
});
const emit = defineEmits(['save', 'delete', 'coverage', 'close']);

const form = ref({ name: '', type: '便民服务站', population: 10000, address: '', status: '运营中' });
const radiusKm = ref(1);

watch(() => props.feature, (f) => {
  form.value = f
    ? { name: f.name || '', type: f.type || '便民服务站', population: f.population || 10000, address: f.address || '', status: f.status || '运营中' }
    : { name: '', type: '便民服务站', population: 10000, address: '', status: '运营中' };
}, { immediate: true });

function submit() {
  emit('save', { ...form.value });
}
</script>

<template>
  <aside class="detail-panel">
    <div class="head">
      <b>{{ props.isNew ? '新增网点' : '网点详情与编辑' }}</b>
      <button class="close" @click="emit('close')">×</button>
    </div>

    <div v-if="props.feature && !props.isNew" class="meta">
      <div>FID：{{ props.feature.fid }}</div>
      <div>坐标：{{ props.feature.lat?.toFixed(5) }}, {{ props.feature.lng?.toFixed(5) }}</div>
    </div>
    <div v-else-if="props.isNew" class="meta">在地图上点选位置后填写网点信息</div>

    <label>名称</label>
    <input v-model="form.name" placeholder="网点名称">
    <label>类型</label>
    <select v-model="form.type">
      <option v-for="(_, type) in FACILITY_TYPES" :key="type" :value="type">{{ type }}</option>
    </select>
    <label>服务人数</label>
    <input v-model.number="form.population" type="number" min="0">
    <label>地址</label>
    <input v-model="form.address" placeholder="详细地址">
    <label>状态</label>
    <select v-model="form.status">
      <option>运营中</option>
      <option>筹建中</option>
    </select>

    <div class="row">
      <button class="primary" @click="submit">{{ props.isNew ? '提交新增' : '保存修改' }}</button>
      <button v-if="!props.isNew" class="danger" @click="emit('delete')">删除</button>
    </div>

    <hr>
    <div class="section-title">服务半径覆盖分析</div>
    <div class="row">
      <select v-model.number="radiusKm">
        <option v-for="o in BUFFER_OPTIONS" :key="o.km" :value="o.km">{{ o.label }}</option>
      </select>
      <button @click="emit('coverage', radiusKm)">生成服务圈</button>
    </div>
    <div v-if="props.coverage" class="coverage">
      <div><b>{{ props.coverage.radiusLabel }}</b> 内共 <b>{{ props.coverage.count }}</b> 个网点</div>
      <div class="sub">覆盖服务人数：{{ (props.coverage.population / 10000).toFixed(2) }} 万人</div>
      <div class="names">{{ props.coverage.names || '无' }}</div>
    </div>
    <p class="tip">缓冲区由 Turf.js 在前端生成，与 WFS 要素做相交统计。</p>
  </aside>
</template>

<style scoped>
.detail-panel {
  position: absolute; top: 68px; right: 16px; width: 270px; z-index: 12;
  background: #fff; border-radius: 10px; padding: 14px 16px;
  box-shadow: 0 4px 18px rgba(0,0,0,.16); font-size: 13px;
}
.head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.head .close { border: none; background: none; font-size: 18px; color: #999; cursor: pointer; }
.meta { color: #666; font-size: 11px; line-height: 1.7; margin-bottom: 8px; }
label { display: block; color: #666; font-size: 11px; margin: 8px 0 3px; }
input, select { padding: 6px 8px; border: 1px solid #d0d7de; border-radius: 6px; width: 100%; font-size: 12px; box-sizing: border-box; }
.row { display: flex; gap: 8px; margin-top: 10px; }
.row > * { flex: 1; min-width: 0; }
button { padding: 7px 8px; border: 1px solid #d0d7de; border-radius: 6px; background: #f6f8fa; cursor: pointer; font-size: 12px; }
button.primary { background: #1677ff; border-color: #1677ff; color: #fff; }
button.danger { background: #fff1f0; border-color: #ffa39e; color: #cf1322; }
hr { border: none; border-top: 1px solid #eee; margin: 12px 0; }
.section-title { font-weight: 600; font-size: 12px; }
.coverage { margin-top: 10px; padding: 9px 10px; border-radius: 6px; background: #f6ffed; border: 1px solid #b7eb8f; font-size: 12px; line-height: 1.6; }
.coverage .sub { color: #555; font-size: 11px; }
.coverage .names { color: #888; font-size: 11px; margin-top: 4px; }
.tip { color: #999; font-size: 10px; line-height: 1.5; margin: 8px 0 0; }
</style>
