<script setup>
import { onMounted, onUnmounted } from 'vue';
import OLMap from 'ol/Map';
import View from 'ol/View';
import Draw from 'ol/interaction/Draw';
import Modify from 'ol/interaction/Modify';
import Select from 'ol/interaction/Select';
import VectorLayer from 'ol/layer/Vector';
import VectorSource from 'ol/source/Vector';
import GeoJSON from 'ol/format/GeoJSON';
import Style from 'ol/style/Style';
import CircleStyle from 'ol/style/Circle';
import Fill from 'ol/style/Fill';
import Stroke from 'ol/style/Stroke';
import Text from 'ol/style/Text';
import { fromLonLat, toLonLat } from 'ol/proj';
import { getLength } from 'ol/sphere';
import buffer from '@turf/buffer';
import { point as turfPoint } from '@turf/helpers';
import { INITIAL_VIEW, TIANDITU_KEY } from '../config/mapConfig';
import { createBaseLayer } from '../utils/geoServer';
import samplePoints from '../data/samplePoints.json';

const emit = defineEmits(['pointer', 'status', 'feature-selected', 'feature-modified']);

let map;
let baseLayer;
let sampleLayer;
let drawLayer;
let bufferLayer;
let drawInteraction;
let modifyInteraction;
let selectInteraction;
let wfsSource = null;
let bufferRadiusKm = 500;
let layerSeq = 0;
const serviceLayers = new Map();

const pointStyle = new Style({
  image: new CircleStyle({
    radius: 7,
    fill: new Fill({ color: '#1677ff' }),
    stroke: new Stroke({ color: '#fff', width: 2 }),
  }),
  text: new Text({ offsetY: -14, fill: new Fill({ color: '#222' }), stroke: new Stroke({ color: '#fff', width: 3 }) }),
});

const bufferStyle = new Style({
  fill: new Fill({ color: 'rgba(22, 119, 255, 0.12)' }),
  stroke: new Stroke({ color: '#1677ff', width: 2, lineDash: [6, 4] }),
});

const hitStyle = new Style({
  image: new CircleStyle({ radius: 10, fill: new Fill({ color: '#52c41a' }), stroke: new Stroke({ color: '#fff', width: 2 }) }),
  text: new Text({ offsetY: -16, fill: new Fill({ color: '#389e0d' }), stroke: new Stroke({ color: '#fff', width: 3 }) }),
});

const selectedStyle = new Style({
  image: new CircleStyle({
    radius: 12,
    fill: new Fill({ color: 'rgba(250, 140, 22, 0.35)' }),
    stroke: new Stroke({ color: '#fa8c16', width: 3 }),
  }),
});

function setBaseMap(id) {
  if (baseLayer) map.removeLayer(baseLayer);
  baseLayer = createBaseLayer(id, TIANDITU_KEY);
  map.getLayers().insertAt(0, baseLayer);
}

function addServiceLayer(layer) {
  const id = `svc-${++layerSeq}`;
  layer.set('id', id);
  map.addLayer(layer);
  serviceLayers.set(id, layer);
  if (layer.get('protocol') === 'WFS') wfsSource = layer.getSource();
  return id;
}

function removeServiceLayer(id) {
  const layer = serviceLayers.get(id);
  if (!layer) return;
  if (layer.getSource() === wfsSource) wfsSource = null;
  map.removeLayer(layer);
  serviceLayers.delete(id);
}

function clearBufferHits() {
  wfsSource?.getFeatures().forEach((f) => f.setStyle(null));
}

function applyBuffer(pointFeature, silent = false) {
  const center3857 = pointFeature.getGeometry().getCoordinates();
  const [lng, lat] = toLonLat(center3857);
  const circle = buffer(turfPoint([lng, lat]), bufferRadiusKm, { units: 'kilometers', steps: 64 });
  const polygon = new GeoJSON().readFeature(circle, {
    dataProjection: 'EPSG:4326',
    featureProjection: 'EPSG:3857',
  });
  bufferLayer.getSource().clear();
  bufferLayer.getSource().addFeature(polygon);

  clearBufferHits();
  const polyGeom = polygon.getGeometry();
  const hits = (wfsSource?.getFeatures() || []).filter((f) => {
    const geom = f.getGeometry();
    return geom.getType() === 'Point'
      ? polyGeom.intersectsCoordinate(geom.getCoordinates())
      : polyGeom.intersectsExtent(geom.getExtent());
  });
  hits.forEach((f) => {
    const s = hitStyle.clone();
    s.getText().setText(f.get('name') || '');
    f.setStyle(s);
  });
  if (!silent) {
    const names = hits.map((f) => f.get('name')).filter(Boolean).join('、');
    emit('status', `缓冲区 ${bufferRadiusKm} km 内命中 ${hits.length} 个要素${names ? '：' + names : ''}`);
    emit('feature-selected', null);
  }
  return hits;
}

function showBufferAt(feature, radiusKm) {
  if (typeof radiusKm === 'number' && radiusKm > 0) bufferRadiusKm = radiusKm;
  return applyBuffer(feature, true);
}

function setBufferRadius(km) {
  if (typeof km === 'number' && km > 0) bufferRadiusKm = km;
}

function focusFeature(feature) {
  if (!feature?.getGeometry()) return;
  map.getView().fit(feature.getGeometry().getExtent(), { padding: [80, 80, 80, 320], maxZoom: 15, duration: 400 });
  selectInteraction?.getFeatures().clear();
  selectInteraction?.getFeatures().push(feature);
}

function getWfsFeatures() {
  return wfsSource?.getFeatures() || [];
}

function clearBuffer() {
  bufferLayer.getSource().clear();
  clearBufferHits();
  emit('status', '已清除缓冲区');
}

function setMode(mode, radiusKm) {
  if (typeof radiusKm === 'number' && radiusKm > 0) bufferRadiusKm = radiusKm;
  if (drawInteraction) { map.removeInteraction(drawInteraction); drawInteraction = null; }
  if (modifyInteraction) { map.removeInteraction(modifyInteraction); modifyInteraction = null; }
  if (mode === 'modify') {
    if (!wfsSource) { emit('status', '请先加载 WFS 图层'); return; }
    modifyInteraction = new Modify({ source: wfsSource });
    modifyInteraction.on('modifyend', (e) => emit('feature-modified', e.features.item(0)));
    map.addInteraction(modifyInteraction);
    emit('status', '编辑模式：拖动红点改位置，再点弹窗「保存修改」');
    return;
  }
  if (mode === 'pan') return;
  drawInteraction = new Draw({
    source: drawLayer.getSource(),
    type: mode === 'measure' ? 'LineString' : 'Point',
  });
  drawInteraction.on('drawend', (e) => {
    if (mode === 'measure') {
      const km = (getLength(e.feature.getGeometry(), { projection: 'EPSG:3857' }) / 1000).toFixed(2);
      emit('status', `测得距离：${km} km`);
    } else if (mode === 'buffer') {
      applyBuffer(e.feature);
      drawLayer.getSource().clear();
    } else {
      const [lng, lat] = toLonLat(e.feature.getGeometry().getCoordinates());
      emit('status', `新增点：${lat.toFixed(5)}, ${lng.toFixed(5)}，在弹窗中填写名称并提交`);
      emit('feature-selected', null);
    }
  });
  map.addInteraction(drawInteraction);
  if (mode === 'buffer') emit('status', `缓冲区模式：点地图生成 ${bufferRadiusKm} km 缓冲并高亮范围内要素`);
}

function getDraftFeatures() {
  return drawLayer.getSource().getFeatures();
}

function clearDraft() {
  drawLayer.getSource().clear();
}

function refreshWfs() {
  selectInteraction?.getFeatures().clear();
  wfsSource?.refresh();
}

function clearDraw() {
  drawLayer.getSource().clear();
  emit('status', '已清除绘制要素');
}

function setSampleVisible(visible) {
  sampleLayer.setVisible(visible);
}

function zoomToSampleData() {
  const extent = drawLayer.getSource().getExtent();
  if (!isFinite(extent[0])) return;
  map.getView().fit(extent, { padding: [60, 60, 60, 60], maxZoom: 14 });
}

onMounted(() => {
  drawLayer = new VectorLayer({ source: new VectorSource() });
  bufferLayer = new VectorLayer({ source: new VectorSource(), style: bufferStyle });
  sampleLayer = new VectorLayer({
    properties: { title: '示例城市点' },
    source: new VectorSource({
      features: new GeoJSON().readFeatures(samplePoints, { dataProjection: 'EPSG:4326', featureProjection: 'EPSG:3857' }),
    }),
    style: (feature) => {
      const s = pointStyle.clone();
      s.getText().setText(feature.get('name') || '');
      return s;
    },
  });

  map = new OLMap({
    target: 'ol-map',
    layers: [sampleLayer, bufferLayer, drawLayer],
    view: new View({ center: fromLonLat(INITIAL_VIEW.center), zoom: INITIAL_VIEW.zoom }),
  });
  setBaseMap('tdt-vector');

  selectInteraction = new Select({ style: selectedStyle });
  selectInteraction.on('select', (e) => {
    const feature = e.selected[0];
    if (!feature) { emit('feature-selected', null); return; }
    emit('feature-selected', feature);
  });
  map.addInteraction(selectInteraction);

  map.on('pointermove', (e) => {
    const [lng, lat] = toLonLat(e.coordinate);
    emit('pointer', { lng: lng.toFixed(5), lat: lat.toFixed(5), zoom: map.getView().getZoom().toFixed(1) });
  });
});

onUnmounted(() => { if (map) map.setTarget(undefined); });

defineExpose({
  setBaseMap, addServiceLayer, removeServiceLayer, setMode, clearDraw, clearBuffer,
  setSampleVisible, zoomToSampleData, getDraftFeatures, clearDraft, refreshWfs,
  showBufferAt, setBufferRadius, focusFeature, getWfsFeatures,
  getActiveSource: () => wfsSource,
});
</script>

<template>
  <div id="ol-map"></div>
</template>

<style scoped>
#ol-map { width: 100%; height: 100vh; }
</style>
