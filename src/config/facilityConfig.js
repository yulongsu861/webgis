import Style from 'ol/style/Style';
import CircleStyle from 'ol/style/Circle';
import Fill from 'ol/style/Fill';
import Stroke from 'ol/style/Stroke';
import Text from 'ol/style/Text';

export const FACILITY_LAYER = 'webgis:facilities';
export const FACILITY_FEATURE_TYPE = 'facilities';
export const FACILITY_FEATURE_NS = 'http://webgis';

export const FACILITY_TYPES = {
  便民服务站: '#1677ff',
  社区医疗点: '#52c41a',
  政务服务点: '#fa8c16',
  警务站: '#722ed1',
};

export const BUFFER_OPTIONS = [
  { label: '500 m', km: 0.5 },
  { label: '1 km', km: 1 },
  { label: '3 km', km: 3 },
  { label: '5 km', km: 5 },
];

export function facilityStyle(feature) {
  const color = FACILITY_TYPES[feature.get('type')] || '#1677ff';
  const isDraft = feature.get('status') === '筹建中';
  return new Style({
    image: new CircleStyle({
      radius: 8,
      fill: new Fill({ color }),
      stroke: new Stroke({ color: '#fff', width: 2, lineDash: isDraft ? [2, 2] : undefined }),
    }),
    text: new Text({
      offsetY: -15,
      fill: new Fill({ color: '#222' }),
      stroke: new Stroke({ color: '#fff', width: 3 }),
      text: feature.get('name') || '',
    }),
  });
}
