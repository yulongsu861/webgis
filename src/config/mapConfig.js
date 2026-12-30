// 从本地 .env.local 的 VITE_TIANDITU_KEY 读取，避免 key 明文进入源码与版本库
// 申请入口：https://console.tianditu.gov.cn/
const envKey = (import.meta.env.VITE_TIANDITU_KEY || '').trim();
export const TIANDITU_KEY = envKey || 'Please apply for your own key at the Tianditu Open Platform and replace this placeholder';

// 本地 GeoServer 地址；若端口不同请修改
export const GEOSERVER_BASE_URL = 'http://localhost:8080/geoserver';

// 初始视图：[经度, 纬度]（WGS84）
export const INITIAL_VIEW = {
  center: [116.4074, 39.9042],
  zoom: 10,
};

export const BASE_MAPS = [
  { id: 'tdt-vector', name: '天地图·矢量' },
  { id: 'tdt-image', name: '天地图·影像' },
  { id: 'blank', name: '空白底图（仅调试）' },
];
