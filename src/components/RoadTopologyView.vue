<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import OLMap from 'ol/Map';
import View from 'ol/View';
import VectorLayer from 'ol/layer/Vector';
import VectorSource from 'ol/source/Vector';
import GeoJSON from 'ol/format/GeoJSON';
import Style from 'ol/style/Style';
import Stroke from 'ol/style/Stroke';
import CircleStyle from 'ol/style/Circle';
import Fill from 'ol/style/Fill';
import { fromLonLat } from 'ol/proj';
import roadNetworkMock from '../data/roadNetwork.json';
import { TIANDITU_KEY } from '../config/mapConfig';
import { createBaseLayer } from '../utils/geoServer';
import { checkTopology, snapRoadNetwork, ISSUE_TYPES } from '../utils/topologyCheck';

const emit = defineEmits(['status']);
const roadGeojson = ref(roadNetworkMock);
const result = ref({ issues: [], stats: { total: 0, issueCount: 0, byType: {}, badRoadIds: [] } });
const activeType = ref('');
const selectedIssueId = ref('');
let map;
let roadLayer;
let issueLayer;
const format = new GeoJSON();

const filteredIssues = computed(() =>
  activeType.value ? result.value.issues.filter((x) => x.type === activeType.value) : result.value.issues);

const typeSummary = computed(() =>
  Object.entries(ISSUE_TYPES).map(([type, meta]) => ({
    type, ...meta, count: result.value.stats.byType[type] || 0,
  })));

function issueColorForRoad(id) {
  const hit = result.value.issues.find((x) => x.roadIds.includes(id));
  return hit ? hit.color : null;
}

function render() {
  result.value = checkTopology(roadGeojson.value);
  const roadFeatures = format.readFeatures(roadGeojson.value, {
    dataProjection: 'EPSG:4326', featureProjection: 'EPSG:3857',
  });
  roadLayer.getSource().clear();
  roadLayer.getSource().addFeatures(roadFeatures);
  roadLayer.setStyle((f) => {
    const color = issueColorForRoad(f.get('id'));
    return new Style({ stroke: new Stroke({ color: color || '#5c6673', width: color ? 5 : 3 }) });
  });

  issueLayer.getSource().clear();
  result.value.issues.forEach((issue) => {
    const f = format.readFeature(issue.geometry, {
      dataProjection: 'EPSG:4326', featureProjection: 'EPSG:3857',
    });
    f.set('issue', issue);
    issueLayer.getSource().addFeature(f);
  });
  issueLayer.setStyle((f) => {
    const issue = f.get('issue');
    const active = issue.id === selectedIssueId.value;
    const s = new Style();
    if (f.getGeometry().getType() === 'Point') {
      s.setImage(new CircleStyle({
        radius: active ? 11 : 7,
        fill: new Fill({ color: issue.color }),
        stroke: new Stroke({ color: active ? '#1677ff' : '#fff', width: active ? 3 : 2 }),
      }));
    } else {
      s.setStroke(new Stroke({ color: issue.color, width: active ? 8 : 5 }));
    }
    return s;
  });
  emit('status', `路网拓扑检查：${result.value.stats.total} 条路段，检出 ${result.value.stats.issueCount} 处问题`);
}

function focusIssue(issue) {
  selectedIssueId.value = issue.id;
  issueLayer.changed();
  const target = issueLayer.getSource().getFeatures().find((f) => f.get('issue')?.id === issue.id);
  if (target) {
    map.getView().fit(target.getGeometry().getExtent(), { padding: [100, 360, 80, 80], maxZoom: 16, duration: 400 });
  }
  emit('status', `${issue.label}：${issue.message}`);
}

function snapDangling() {
  const before = result.value.stats.issueCount;
  const { geojson, snappedCount } = snapRoadNetwork(roadGeojson.value, result.value.issues);
  if (!snappedCount) { emit('status', '没有可自动吸附的断头端点'); return; }
  roadGeojson.value = geojson;
  selectedIssueId.value = '';
  render();
  emit('status', `标定吸附 ${snappedCount} 处端点，问题数 ${before} → ${result.value.stats.issueCount}（其余需人工处理）`);
}

function resetData() {
  roadGeojson.value = roadNetworkMock;
  selectedIssueId.value = '';
  activeType.value = '';
  render();
}

onMounted(() => {
  roadLayer = new VectorLayer({ source: new VectorSource() });
  issueLayer = new VectorLayer({ source: new VectorSource() });
  map = new OLMap({
    target: 'road-map',
    layers: [roadLayer, issueLayer],
    view: new View({ center: fromLonLat([116.319, 39.98]), zoom: 14 }),
  });
  map.getLayers().insertAt(0, createBaseLayer('tdt-vector', TIANDITU_KEY));
  render();
});

onUnmounted(() => { if (map) map.setTarget(undefined); });
</script>

<template>
  <div id="road-map"></div>
  <div class="road-panel">
    <h3>路网拓扑检查</h3>
    <p class="hint">基于 Turf.js 核查断头、重叠、自相交与交叉未打节点</p>
    <div class="stats">
      <div><b>{{ result.stats.total }}</b><span>路段</span></div>
      <div><b class="warn">{{ result.stats.issueCount }}</b><span>问题</span></div>
    </div>
    <div class="types">
      <button v-for="t in typeSummary" :key="t.type" :class="{ active: activeType === t.type, zero: !t.count }"
        :title="t.desc" @click="activeType = activeType === t.type ? '' : t.type">
        <i :style="{ background: t.color }"></i>{{ t.label }} <b>{{ t.count }}</b>
      </button>
    </div>
    <div class="actions">
      <button class="primary" @click="snapDangling">一键标定吸附</button>
      <button @click="resetData">重置数据</button>
    </div>
    <div class="issue-list">
      <div v-for="issue in filteredIssues" :key="issue.id"
        :class="{ issue: true, active: issue.id === selectedIssueId }" @click="focusIssue(issue)">
        <i :style="{ background: issue.color }"></i>
        <div>
          <b>{{ issue.label }}</b>
          <span>{{ issue.message }}</span>
        </div>
      </div>
      <div v-if="!filteredIssues.length" class="empty">当前筛选下无拓扑问题</div>
    </div>
  </div>
</template>

<style scoped>
#road-map { width: 100%; height: 100vh; }
.road-panel {
  position: absolute; top: 60px; right: 16px; bottom: 52px; z-index: 10; width: 310px;
  display: flex; flex-direction: column; padding: 14px; border-radius: 10px;
  background: rgba(255,255,255,.96); box-shadow: 0 4px 18px rgba(0,0,0,.14);
  font-size: 12px; color: #333;
}
.road-panel h3 { margin: 0 0 4px; font-size: 15px; }
.hint { margin: 0 0 12px; color: #888; line-height: 1.5; }
.stats { display: flex; gap: 8px; margin-bottom: 10px; }
.stats div {
  flex: 1; padding: 8px; border-radius: 8px; background: #f5f7fa; text-align: center;
}
.stats b { display: block; font-size: 20px; }
.stats b.warn { color: #f5222d; }
.stats span { color: #888; }
.types { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 10px; }
.types button {
  display: flex; align-items: center; gap: 5px; padding: 6px 8px; border: 1px solid #e2e6eb;
  border-radius: 6px; background: #fff; color: #444; font-size: 11px; cursor: pointer;
}
.types button.active { border-color: #1677ff; background: #eef5ff; }
.types button.zero { opacity: .55; }
.types i, .issue i { flex: none; width: 8px; height: 8px; border-radius: 50%; }
.types b { margin-left: auto; }
.actions { display: flex; gap: 6px; margin-bottom: 10px; }
.actions button {
  flex: 1; padding: 7px 8px; border: 1px solid #d0d7de; border-radius: 6px;
  background: #f6f8fa; font-size: 12px; cursor: pointer;
}
.actions button.primary { background: #1677ff; border-color: #1677ff; color: #fff; }
.issue-list { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 6px; }
.issue {
  display: flex; gap: 8px; padding: 8px; border: 1px solid #eef0f3; border-radius: 6px;
  background: #fff; cursor: pointer;
}
.issue:hover, .issue.active { border-color: #1677ff; background: #f4f9ff; }
.issue i { margin-top: 5px; }
.issue b { display: block; margin-bottom: 2px; font-size: 12px; }
.issue span { display: block; color: #777; line-height: 1.45; }
.empty { padding: 20px; text-align: center; color: #999; }
</style>
