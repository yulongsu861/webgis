<script setup>
import { onMounted, onUnmounted, ref, shallowRef } from 'vue';
import * as Cesium from 'cesium';
import { GEOSERVER_BASE_URL, TIANDITU_KEY } from '../config/mapConfig';
import { FACILITY_LAYER, FACILITY_TYPES } from '../config/facilityConfig';
import facilitiesMock from '../data/facilities.json';

const props = defineProps({ dataSource: { type: String, default: 'mock' } });
const emit = defineEmits(['status']);
const selected = ref(null);
let viewer;
let clickHandler;
const entityInfo = new Map();

function tiandituProvider(layerName) {
  return new Cesium.UrlTemplateImageryProvider({
    url: `https://{s}.tianditu.gov.cn/${layerName}_w/wmts` +
      `?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layerName}` +
      `&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles` +
      `&TILEMATRIX={tileMatrix}&TILEROW={y}&TILECOL={x}&tk=${encodeURIComponent(TIANDITU_KEY)}`,
    subdomains: ['t0', 't1', 't2', 't3', 't4', 't5', 't6', 't7'],
    customTags: {
      // Cesium level 与天地图 w 矩阵编号一一对应（均从 1 开始，瓦片数 2^level）
      tileMatrix: (_provider, _x, _y, level) => String(level),
    },
    tilingScheme: new Cesium.WebMercatorTilingScheme(),
    minimumLevel: 1,
    maximumLevel: 18,
    credit: '天地图',
  });
}

function flyToCity(info) {
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(info.lng, info.lat, Math.max(8000, info.height * 2.5)),
    orientation: { pitch: Cesium.Math.toRadians(-45) },
    duration: 1.5,
  });
}

async function loadFacilities() {
  let geojson;
  if (props.dataSource === 'mock') {
    geojson = facilitiesMock;
  } else {
    const url = `${GEOSERVER_BASE_URL}/wfs?service=WFS&version=2.0.0&request=GetFeature&typeNames=${FACILITY_LAYER}&outputFormat=application/json`;
    geojson = await (await fetch(url)).json();
  }
  geojson.features.forEach((f, i) => {
    const [lng, lat] = f.geometry.coordinates;
    const props = f.properties;
    const name = props.name || `网点 ${i + 1}`;
    const height = Math.max(3000, (Number(props.population) || 0) * 1); // 柱高按服务人数映射（米）
    const color = Cesium.Color.fromCssColorString(FACILITY_TYPES[props.type] || '#1677ff').withAlpha(0.85);
    const entity = viewer.entities.add({
      name,
      position: Cesium.Cartesian3.fromDegrees(lng, lat, height / 2),
      cylinder: { length: height, topRadius: 1500, bottomRadius: 1500, material: color },
      label: {
        text: name,
        font: '12px sans-serif',
        fillColor: Cesium.Color.WHITE,
        outlineColor: Cesium.Color.BLACK,
        outlineWidth: 2,
        style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
        pixelOffset: new Cesium.Cartesian2(0, -6),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        // 拉远到 25 万米外自动隐藏名称，避免标签堆叠
        distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 250000),
      },
    });
    entityInfo.set(entity, { ...props, name, lng, lat, height });
  });
  emit('status', `3D 视图已加载 ${geojson.features.length} 个服务网点（${props.dataSource === 'mock' ? '本地假数据' : 'GeoServer WFS'}，柱高＝服务人数×1m）`);
}

onMounted(async () => {
  viewer = new Cesium.Viewer('cesium-container', {
    baseLayer: false,
    terrainProvider: new Cesium.EllipsoidTerrainProvider(),
    baseLayerPicker: false,
    geocoder: false,
    homeButton: false,
    sceneModePicker: false,
    navigationHelpButton: false,
    animation: false,
    timeline: false,
    fullscreenButton: false,
    infoBox: false,
    selectionIndicator: false,
  });
  viewer.imageryLayers.addImageryProvider(tiandituProvider('img'));
  viewer.imageryLayers.addImageryProvider(tiandituProvider('cia'));
  viewer.camera.setView({
    destination: Cesium.Cartesian3.fromDegrees(116.4, 39.9, 90000),
    orientation: { pitch: Cesium.Math.toRadians(-35) },
  });

  clickHandler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
  clickHandler.setInputAction((click) => {
    const picked = viewer.scene.pick(click.position);
    const info = picked && entityInfo.get(picked.id);
    selected.value = info || null;
    if (info) emit('status', `3D 选中：${info.name}（${info.lat.toFixed(4)}, ${info.lng.toFixed(4)}）`);
  }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

  try {
    await loadFacilities();
  } catch (err) {
    emit('status', `3D 数据加载失败：${err.message}`);
  }
});

onUnmounted(() => {
  clickHandler?.destroy();
  if (viewer && !viewer.isDestroyed()) viewer.destroy();
});
</script>

<template>
  <div id="cesium-container"></div>
  <div v-if="selected" class="cesium-popup">
    <b>{{ selected.name }}</b>
    <div>{{ selected.type }} · {{ selected.status }}</div>
    <div>地址：{{ selected.address }}</div>
    <div>服务人数：{{ Number(selected.population || 0).toLocaleString() }} 人</div>
    <div>经纬度：{{ selected.lat.toFixed(4) }}, {{ selected.lng.toFixed(4) }}</div>
    <div class="row">
      <button @click="flyToCity(selected)">飞过去</button>
      <button @click="selected = null">关闭</button>
    </div>
  </div>
</template>

<style scoped>
#cesium-container { width: 100%; height: 100vh; }
.cesium-popup {
  position: absolute; top: 16px; right: 16px; z-index: 10; width: 230px;
  padding: 12px 14px; border-radius: 10px; background: #fff;
  box-shadow: 0 4px 18px rgba(0,0,0,.16); font-size: 13px; line-height: 1.7;
}
.cesium-popup .row { display: flex; gap: 8px; margin-top: 8px; }
.cesium-popup button {
  flex: 1; padding: 5px 8px; border: 1px solid #d0d7de; border-radius: 6px;
  background: #f6f8fa; cursor: pointer;
}
</style>
