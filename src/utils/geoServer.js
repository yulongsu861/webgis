import TileLayer from 'ol/layer/Tile';
import LayerGroup from 'ol/layer/Group';
import VectorLayer from 'ol/layer/Vector';
import XYZ from 'ol/source/XYZ';
import TileWMS from 'ol/source/TileWMS';
import VectorSource from 'ol/source/Vector';
import WMTS from 'ol/source/WMTS';
import WMTSTileGrid from 'ol/tilegrid/WMTS';
import WMTSCapabilities from 'ol/format/WMTSCapabilities';
import { optionsFromCapabilities } from 'ol/source/WMTS';
import GeoJSON from 'ol/format/GeoJSON';
import WFS from 'ol/format/WFS';
import { get as getProjection } from 'ol/proj';
import { getTopLeft, getWidth } from 'ol/extent';
import Style from 'ol/style/Style';
import CircleStyle from 'ol/style/Circle';
import Fill from 'ol/style/Fill';
import Stroke from 'ol/style/Stroke';
import Text from 'ol/style/Text';

// 天地图 WMTS：矩阵 w 的编号与 OpenLayers zoom 一一对应（1~18，瓦片数均为 2^z）
export function createTiandituLayer(layerName, key) {
  const source = new XYZ({
    crossOrigin: 'anonymous',
    minZoom: 1,
    maxZoom: 18,
    tileUrlFunction: ([z, x, y]) => {
      if (z < 1 || z > 18) return null;
      return `https://t${Math.abs(x + y) % 8}.tianditu.gov.cn/${layerName}_w/wmts` +
        `?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layerName}` +
        `&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles` +
        `&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}&tk=${encodeURIComponent(key)}`;
    },
  });
  return new TileLayer({ source });
}

export function createBaseLayer(id, key) {
  if (id === 'tdt-vector') {
    return new LayerGroup({ layers: [createTiandituLayer('vec', key), createTiandituLayer('cva', key)] });
  }
  if (id === 'tdt-image') {
    return new LayerGroup({ layers: [createTiandituLayer('img', key), createTiandituLayer('cia', key)] });
  }
  return new TileLayer({ source: null }); // 空白底图
}

// WMS：栅格图层，适合底图/专题图快速展示
export function createWmsLayer({ url, layers, name }) {
  return new TileLayer({
    properties: { title: name, protocol: 'WMS' },
    source: new TileWMS({
      url,
      params: { LAYERS: layers, TILED: true },
      crossOrigin: 'anonymous',
      serverType: 'geoserver',
    }),
  });
}

// WFS：矢量要素服务，按视口 bbox 加载，可点击查询/编辑
// 可选 style（OL Style 或函数）与 onFeatures（每次加载完成回调）
export function createWfsLayer({ url, typeName, name, style, onFeatures }) {
  const source = new VectorSource({
    format: new WFS({ version: '2.0.0' }),
    loader: (extent, resolution, projection) => {
      const urlRequest = new URL(url);
      urlRequest.searchParams.set('service', 'WFS');
      urlRequest.searchParams.set('version', '2.0.0');
      urlRequest.searchParams.set('request', 'GetFeature');
      urlRequest.searchParams.set('typeNames', typeName);
      urlRequest.searchParams.set('outputFormat', 'application/json');
      urlRequest.searchParams.set('srsName', projection.getCode());
      urlRequest.searchParams.set('bbox', `${extent.join(',')},${projection.getCode()}`);
      fetch(urlRequest)
        .then((res) => res.json())
        .then((geojson) => {
          source.clear();
          const format = new GeoJSON({ extractGeometryName: true });
          const features = format.readFeatures(geojson);
          source.addFeatures(features);
          onFeatures?.(features);
        })
        .catch((err) => console.error('WFS 加载失败:', err));
    },
  });
  const baseStyle = new Style({
    fill: new Fill({ color: 'rgba(22, 119, 255, 0.2)' }),
    stroke: new Stroke({ color: '#1677ff', width: 2 }),
    image: new CircleStyle({ radius: 7, fill: new Fill({ color: '#ff4d4f' }), stroke: new Stroke({ color: '#fff', width: 2 }) }),
    text: new Text({ offsetY: -14, fill: new Fill({ color: '#222' }), stroke: new Stroke({ color: '#fff', width: 3 }) }),
  });
  return new VectorLayer({
    properties: { title: name, protocol: 'WFS' },
    source,
    style: style || ((feature) => {
      const s = baseStyle.clone();
      s.getText().setText(feature.get('name') || '');
      return s;
    }),
  });
}

// WMTS：读取 GetCapabilities 后按标准构建图层（异步返回）
export async function createWmtsLayer({ capabilitiesUrl, layerName, name }) {
  const res = await fetch(capabilitiesUrl);
  if (!res.ok) throw new Error(`WMTS GetCapabilities 请求失败: ${res.status}`);
  const caps = new WMTSCapabilities().read(await res.text());
  let options = optionsFromCapabilities(caps, { layer: layerName, matrixSet: 'EPSG:3857' });
  if (!options) options = optionsFromCapabilities(caps, { layer: layerName, matrixSet: 'EPSG:900913' });
  if (!options) options = optionsFromCapabilities(caps, { layer: layerName });
  if (!options) throw new Error(`未在 capabilities 中找到图层 ${layerName}`);
  return new TileLayer({
    properties: { title: name || layerName, protocol: 'WMTS' },
    source: new WMTS(options),
  });
}

// WFS-T 事务提交：inserts / updates / deletes 均为 OpenLayers Feature 数组
export async function commitWfsTransaction({
  url,
  featurePrefix = 'webgis',
  featureType = 'cities',
  featureNS = 'http://webgis',
  inserts = [],
  updates = [],
  deletes = [],
}) {
  const format = new WFS({ version: '2.0.0' });
  const node = format.writeTransaction(inserts, updates, deletes, {
    version: '2.0.0',
    featurePrefix,
    featureType,
    featureNS,
    srsName: 'EPSG:3857',
  });
  let xml = new XMLSerializer().serializeToString(node);
  if (!xml.includes(`xmlns:${featurePrefix}=`)) {
    xml = xml.replace(/<Transaction\b/, `<Transaction xmlns:${featurePrefix}="${featureNS}"`);
  }
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/xml' }, body: xml });
  const text = await res.text();
  if (!res.ok || text.includes('ExceptionReport')) {
    const msg = text.match(/<ows:ExceptionText>([^<]*)/)?.[1] || `WFS-T 失败 (${res.status})`;
    throw new Error(msg);
  }
  return text;
}

// 备用：GeoServer 未配置矩阵集时，可按固定分辨率表构造 WMTS
export function createWmtsLayerSimple({ url, layer, matrixSet = 'EPSG:3857', style = 'generic', name }) {
  const projection = getProjection('EPSG:3857');
  const extent = projection.getExtent();
  const size = getWidth(extent) / 256;
  return new TileLayer({
    properties: { title: name, protocol: 'WMTS' },
    source: new WMTS({
      url,
      layer,
      matrixSet,
      format: 'image/png',
      style,
      tileGrid: new WMTSTileGrid({
        origin: getTopLeft(extent),
        resolutions: Array.from({ length: 19 }, (_, i) => size / Math.pow(2, i)),
        matrixIds: Array.from({ length: 19 }, (_, i) => `${matrixSet}:${i}`),
      }),
      wrapX: true,
    }),
  });
}
