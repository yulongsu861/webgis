<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import Feature from 'ol/Feature';
import VectorLayer from 'ol/layer/Vector';
import VectorSource from 'ol/source/Vector';
import GeoJSON from 'ol/format/GeoJSON';
import { toLonLat } from 'ol/proj';
import MapView from './components/MapView.vue';
import CesiumView from './components/CesiumView.vue';
import FacilityPanel from './components/FacilityPanel.vue';
import FacilityDetail from './components/FacilityDetail.vue';
import RoadTopologyView from './components/RoadTopologyView.vue';
import { GEOSERVER_BASE_URL } from './config/mapConfig';
import facilitiesMock from './data/facilities.json';
import {
  FACILITY_FEATURE_NS, FACILITY_FEATURE_TYPE, FACILITY_LAYER, facilityStyle, BUFFER_OPTIONS,
} from './config/facilityConfig';
import { createWfsLayer, commitWfsTransaction } from './utils/geoServer';

const WFS_URL = `${GEOSERVER_BASE_URL}/wfs`;
const mapRef = ref(null);
const dataSource = ref('mock'); // mock：本地假数据；geoserver：真实 OGC 服务
let activeLayerId = null;
const workspace = ref('facility'); // facility：网点管理；road：路网拓扑检查
const view3d = ref(false);
const baseMapId = ref('tdt-vector');
const mode = ref('pan');
const pointer = ref({ lng: '-', lat: '-', zoom: '-' });
const status = ref('准备就绪');

const features = ref([]);
const keyword = ref('');
const typeFilter = ref('');
const selectedFid = ref('');
const selectedRaw = ref(null);
const selected = ref(null);
const isNew = ref(false);
const coverage = ref(null);
const rawById = new Map();

function toPlain(f) {
  const props = f.getProperties();
  const [lng, lat] = toLonLat(f.getGeometry().getCoordinates());
  return {
    fid: f.getId(), id: props.id, name: props.name, type: props.type,
    population: props.population, address: props.address, status: props.status,
    lng, lat,
  };
}

const filteredFeatures = computed(() => features.value.filter((f) => {
  const kw = keyword.value.trim();
  return (!kw || f.name?.includes(kw) || f.address?.includes(kw))
    && (!typeFilter.value || f.type === typeFilter.value);
}));

function onWfsLoaded(rawFeatures) {
  rawById.clear();
  rawFeatures.forEach((f) => rawById.set(f.getId(), f));
  features.value = rawFeatures.map(toPlain);
}

function closeDetail() {
  selected.value = null;
  selectedRaw.value = null;
  selectedFid.value = '';
  isNew.value = false;
  coverage.value = null;
  mode.value = 'pan';
  mapRef.value?.setMode('pan');
  mapRef.value?.clearDraft();
}

function onFeatureSelected(feature) {
  if (!feature) {
    if (isNew.value) {
      const drafts = mapRef.value?.getDraftFeatures() || [];
      const coord = drafts.length ? toLonLat(drafts.at(-1).getGeometry().getCoordinates()) : null;
      selected.value = coord ? { lng: coord[0], lat: coord[1] } : null;
      selectedFid.value = '';
    } else {
      selected.value = null;
      selectedRaw.value = null;
      selectedFid.value = '';
    }
    return;
  }
  isNew.value = false;
  coverage.value = null;
  selectedRaw.value = feature;
  selectedFid.value = feature.getId();
  selected.value = toPlain(feature);
}

function onFeatureModified(feature) {
  onFeatureSelected(feature);
  status.value = dataSource.value === 'mock'
    ? '位置已改动，点「保存修改」更新本地示例数据'
    : '位置已改动，点「保存修改」写回 GeoServer';
}

function selectFromList(fid) {
  const raw = rawById.get(fid);
  if (!raw) return;
  isNew.value = false;
  coverage.value = null;
  selectedRaw.value = raw;
  selectedFid.value = fid;
  selected.value = toPlain(raw);
  mapRef.value?.focusFeature(raw);
}

function startCreate() {
  isNew.value = true;
  selectedRaw.value = null;
  selectedFid.value = '';
  selected.value = null;
  coverage.value = null;
  mode.value = 'point';
  mapRef.value?.setMode('point');
  status.value = '新增模式：在地图点选网点位置';
}

// 假数据模式：仅在前端内存里增删改，不请求 GeoServer
function applyMockTransaction(payload, onSuccess) {
  const layerSource = mapRef.value?.getActiveSource?.();
  if (!layerSource) return;
  payload.inserts?.forEach((f) => layerSource.addFeature(f));
  payload.updates?.forEach((f) => {
    const old = layerSource.getFeatureById(f.getId());
    if (!old) return;
    old.setGeometry(f.getGeometry());
    Object.entries(f.getProperties()).forEach(([k, v]) => {
      if (k !== 'geometry') old.set(k, v);
    });
  });
  payload.deletes?.forEach((f) => layerSource.removeFeature(layerSource.getFeatureById(f.getId())));
  onWfsLoaded(layerSource.getFeatures());
  onSuccess?.();
}

async function runTransaction(label, payload, onSuccess) {
  if (dataSource.value === 'mock') {
    applyMockTransaction(payload, onSuccess);
    status.value = `${label}成功（仅本地示例数据，未写回 GeoServer）`;
    return;
  }
  try {
    await commitWfsTransaction({
      url: WFS_URL,
      featurePrefix: 'webgis',
      featureType: FACILITY_FEATURE_TYPE,
      featureNS: FACILITY_FEATURE_NS,
      ...payload,
    });
    mapRef.value?.refreshWfs();
    onSuccess?.();
    status.value = `${label}成功，已同步到 GeoServer`;
  } catch (err) {
    status.value = `${label}失败：${err.message}`;
  }
}

function saveForm(form) {
  if (!form.name?.trim()) { status.value = '请填写网点名称'; return; }
  if (isNew.value) {
    const drafts = mapRef.value?.getDraftFeatures() || [];
    if (!drafts.length) { status.value = '请先在地图上点选位置'; return; }
    const lonLat = toLonLat(drafts.at(-1).getGeometry().getCoordinates());
    const entity = new Feature({
      the_geom: drafts.at(-1).getGeometry().clone(),
      id: Math.floor(Date.now() / 1000),
      name: form.name.trim(),
      type: form.type,
      population: Number(form.population) || 0,
      address: form.address || '',
      status: form.status,
    });
    runTransaction('新增网点', { inserts: [entity] }, () => {
      closeDetail();
      status.value = `新增网点成功：${form.name.trim()}（${lonLat[1].toFixed(5)}, ${lonLat[0].toFixed(5)}）`;
    });
    return;
  }
  if (!selectedRaw.value) return;
  const updated = selectedRaw.value.clone();
  updated.setId(selectedRaw.value.getId());
  Object.entries(form).forEach(([key, val]) => updated.set(key, val));
  runTransaction('保存修改', { updates: [updated] }, () => { closeDetail(); });
}

function deleteSelected() {
  if (!selectedRaw.value) return;
  runTransaction('删除网点', { deletes: [selectedRaw.value] }, () => { closeDetail(); });
}

function runCoverage(radiusKm) {
  const center = selectedRaw.value;
  if (!center) { status.value = '请先选中一个网点作为服务中心'; return; }
  const hits = mapRef.value?.showBufferAt(center, radiusKm) || [];
  const opt = BUFFER_OPTIONS.find((o) => o.km === radiusKm);
  coverage.value = {
    radiusLabel: opt?.label || `${radiusKm} km`,
    count: hits.length,
    population: hits.reduce((sum, f) => sum + (Number(f.get('population')) || 0), 0),
    names: hits.map((f) => f.get('name')).filter(Boolean).join('、'),
  };
  status.value = `服务圈分析完成：${coverage.value.radiusLabel} 内覆盖 ${hits.length} 个网点`;
}

function setBaseMap(id) {
  baseMapId.value = id;
  mapRef.value?.setBaseMap(id);
}

function clearBuffer() {
  mapRef.value?.clearBuffer();
  coverage.value = null;
}

watch(view3d, async (is3d) => {
  await nextTick();
  if (!is3d) window.dispatchEvent(new Event('resize'));
});

watch(workspace, async (ws) => {
  await nextTick();
  if (ws === 'facility') window.dispatchEvent(new Event('resize'));
});

function createMockLayer() {
  const features = new GeoJSON().readFeatures(facilitiesMock, {
    dataProjection: 'EPSG:4326',
    featureProjection: 'EPSG:3857',
  });
  features.forEach((f) => f.setId(`facilities.${f.get('id')}`));
  return new VectorLayer({
    // protocol 供 MapView 识别为可点选/编辑的业务图层
    properties: { title: '便民服务网点（本地示例）', protocol: 'WFS' },
    source: new VectorSource({ features }),
    style: facilityStyle,
  });
}

function loadDataSource(src) {
  if (activeLayerId) mapRef.value?.removeServiceLayer(activeLayerId);
  closeDetail();
  if (src === 'mock') {
    const layer = createMockLayer();
    activeLayerId = mapRef.value.addServiceLayer(layer);
    onWfsLoaded(layer.getSource().getFeatures());
    status.value = '已加载本地假数据（未连接 GeoServer，编辑仅保存在内存）';
  } else {
    const layer = createWfsLayer({
      url: WFS_URL,
      typeName: FACILITY_LAYER,
      name: '便民服务网点',
      style: facilityStyle,
      onFeatures: onWfsLoaded,
    });
    activeLayerId = mapRef.value.addServiceLayer(layer);
    status.value = `已加载 ${FACILITY_LAYER}（WFS，支持点选与 WFS-T 编辑）`;
  }
}

function setDataSource(src) {
  dataSource.value = src;
  loadDataSource(src);
}

onMounted(() => {
  mapRef.value?.setSampleVisible(false);
  loadDataSource(dataSource.value);
});
</script>

<template>
  <div class="workspace-switch">
    <button :class="{ active: workspace === 'facility' }" @click="workspace = 'facility'">网点管理</button>
    <button :class="{ active: workspace === 'road' }" @click="workspace = 'road'">路网质检</button>
  </div>

  <RoadTopologyView v-if="workspace === 'road'" @status="status = $event" />

  <template v-else>
  <div class="engine-switch">
    <button :class="{ active: !view3d }" @click="view3d = false">2D · OpenLayers</button>
    <button :class="{ active: view3d }" @click="view3d = true">3D · Cesium</button>
  </div>
  <div v-if="!view3d" class="map-tools">
    <select :value="dataSource" @change="setDataSource($event.target.value)" title="数据来源">
      <option value="mock">本地假数据</option>
      <option value="geoserver">GeoServer</option>
    </select>
    <select :value="baseMapId" @change="setBaseMap($event.target.value)">
      <option value="tdt-vector">矢量底图</option>
      <option value="tdt-image">影像底图</option>
      <option value="blank">空白底图</option>
    </select>
    <button @click="clearBuffer">清除服务圈</button>
  </div>

  <MapView
    v-show="!view3d" ref="mapRef" @pointer="pointer = $event" @status="status = $event"
    @feature-selected="onFeatureSelected" @feature-modified="onFeatureModified"
  />
  <CesiumView v-if="view3d" :key="dataSource" :data-source="dataSource" @status="status = $event" />
  <FacilityPanel
    v-if="!view3d"
    :features="filteredFeatures" :keyword="keyword" :type-filter="typeFilter" :selected-fid="selectedFid"
    @update:keyword="keyword = $event" @update:type-filter="typeFilter = $event"
    @select="selectFromList" @add="startCreate"
  />
  <FacilityDetail
    v-if="!view3d && selected"
    :feature="selected" :is-new="isNew" :coverage="coverage"
    @save="saveForm" @delete="deleteSelected" @coverage="runCoverage" @close="closeDetail"
  />

  <div class="statusbar">
    <span>{{ status }}</span>
    <span>经纬度 {{ pointer.lat }}, {{ pointer.lng }} · 缩放 {{ pointer.zoom }}</span>
  </div>
  </template>
</template>

<style scoped>
.workspace-switch {
  position: absolute; top: 14px; left: 16px; z-index: 20; display: flex; gap: 4px;
  padding: 4px; border-radius: 8px; background: rgba(255,255,255,.94);
  box-shadow: 0 2px 10px rgba(0,0,0,.14);
}
.workspace-switch button {
  padding: 6px 12px; border: none; border-radius: 6px; background: transparent;
  font-size: 12px; color: #444; cursor: pointer;
}
.workspace-switch button.active { background: #1677ff; color: #fff; }
.engine-switch {
  position: absolute; top: 14px; left: 50%; transform: translateX(-50%);
  z-index: 20; display: flex; gap: 4px; padding: 4px; border-radius: 8px;
  background: rgba(255,255,255,.94); box-shadow: 0 2px 10px rgba(0,0,0,.14);
}
.engine-switch button {
  padding: 6px 12px; border: none; border-radius: 6px; background: transparent;
  font-size: 12px; color: #444; cursor: pointer;
}
.engine-switch button.active { background: #1677ff; color: #fff; }
.map-tools {
  position: absolute; top: 14px; right: 16px; z-index: 12; display: flex; gap: 6px;
}
.map-tools select, .map-tools button {
  padding: 6px 10px; border: 1px solid #d0d7de; border-radius: 6px;
  background: rgba(255,255,255,.94); font-size: 12px; cursor: pointer;
}
.statusbar {
  position: absolute; bottom: 12px; left: 50%; transform: translateX(-50%);
  z-index: 10; display: flex; gap: 20px; padding: 7px 16px; border-radius: 6px;
  background: rgba(255,255,255,.92); box-shadow: 0 2px 10px rgba(0,0,0,.12);
  font-size: 12px; color: #444; white-space: nowrap;
}
</style>
