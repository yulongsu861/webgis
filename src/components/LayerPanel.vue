<script setup>
import { ref } from 'vue';
import { BASE_MAPS, GEOSERVER_BASE_URL } from '../config/mapConfig';

const props = defineProps({
  baseMapId: String,
  layers: Array,
  mode: String,
  bufferRadius: Number,
});
const emit = defineEmits(['update:baseMapId', 'update:mode', 'update:bufferRadius', 'add-service', 'remove-layer', 'clear-draw']);

const serviceUrl = ref(GEOSERVER_BASE_URL);
const typeName = ref('webgis:cities');
const protocol = ref('WMS');

function submit() {
  emit('add-service', {
    url: serviceUrl.value.trim(),
    typeName: typeName.value.trim(),
    protocol: protocol.value,
  });
}
</script>

<template>
  <aside class="panel">
    <h1>WebGIS 骨架</h1>

    <label>底图</label>
    <select :value="props.baseMapId" @change="emit('update:baseMapId', $event.target.value)">
      <option v-for="b in BASE_MAPS" :key="b.id" :value="b.id">{{ b.name }}</option>
    </select>

    <label>交互</label>
    <div class="row">
      <button :class="{ active: props.mode === 'pan' }" @click="emit('update:mode', 'pan')">浏览</button>
      <button :class="{ active: props.mode === 'point' }" @click="emit('update:mode', 'point')">加点</button>
      <button :class="{ active: props.mode === 'measure' }" @click="emit('update:mode', 'measure')">测距</button>
      <button :class="{ active: props.mode === 'modify' }" @click="emit('update:mode', 'modify')">编辑</button>
    </div>
    <div class="row">
      <button :class="{ active: props.mode === 'buffer' }" @click="emit('update:mode', 'buffer')">缓冲区</button>
      <input type="number" min="1" placeholder="半径 km" :value="props.bufferRadius" @input="emit('update:bufferRadius', Number($event.target.value) || 500)" title="缓冲半径（km）">
    </div>
    <button class="full" @click="emit('clear-draw')">清除绘制</button>

    <hr>
    <h2>GeoServer 服务</h2>
    <label>服务地址</label>
    <input v-model="serviceUrl" placeholder="http://localhost:8080/geoserver">
    <div class="row">
      <input v-model="typeName" placeholder="工作区:图层名">
      <select v-model="protocol">
        <option>WMS</option>
        <option>WFS</option>
        <option>WMTS</option>
      </select>
    </div>
    <button class="full primary" @click="submit">添加图层</button>

    <p class="tip">WMTS 需先保证 GeoServer 已发布 WMTS 矩阵集；WFS 需图层开启矢量服务。</p>

    <div class="layer-list">
      <div class="layer-item" v-for="l in props.layers" :key="l.id">
        <span>[{{ l.protocol }}] {{ l.name }}</span>
        <button class="del" @click="emit('remove-layer', l.id)">×</button>
      </div>
      <p v-if="!props.layers.length" class="empty">暂无业务图层</p>
    </div>
  </aside>
</template>

<style scoped>
.panel {
  position: absolute; top: 16px; left: 16px; z-index: 10; width: 268px;
  padding: 14px 16px; border-radius: 10px; background: #fff;
  box-shadow: 0 4px 18px rgba(0,0,0,.16); font-size: 13px;
}
h1 { margin: 0 0 12px; font-size: 16px; }
h2 { margin: 12px 0 8px; font-size: 14px; }
label { display: block; margin: 8px 0 4px; color: #666; }
select, input { padding: 6px 8px; border: 1px solid #d0d7de; border-radius: 6px; width: 100%; background: #fff; }
.row { display: flex; gap: 6px; margin: 6px 0; }
.row input { flex: 2; min-width: 0; }
.row select { flex: 1; width: auto; }
button {
  padding: 6px 8px; border: 1px solid #d0d7de; border-radius: 6px;
  background: #f6f8fa; cursor: pointer; flex: 1;
}
button:hover { background: #eaeef2; }
button.active, button.primary { background: #1677ff; border-color: #1677ff; color: #fff; }
button.full { width: 100%; margin-top: 6px; }
hr { border: none; border-top: 1px solid #eee; margin: 12px 0 4px; }
.tip { color: #888; font-size: 11px; line-height: 1.5; margin: 8px 0; }
.layer-list { max-height: 180px; overflow: auto; }
.layer-item { display: flex; justify-content: space-between; align-items: center; padding: 5px 0; border-top: 1px solid #f0f0f0; }
.layer-item .del { flex: none; padding: 0 7px; border: none; background: none; color: #999; font-size: 16px; }
.empty { color: #aaa; font-size: 12px; }
</style>
