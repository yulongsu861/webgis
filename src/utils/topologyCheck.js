import lineIntersect from '@turf/line-intersect';
import nearestPointOnLine from '@turf/nearest-point-on-line';
import pointToLineDistance from '@turf/point-to-line-distance';
import { lineString, point } from '@turf/helpers';

// 米级容差：端点落入 10m 视为已拓扑连接；10~120m 判为疑似断头
export const SNAP_TOLERANCE = 10;
export const DANGLING_MAX = 120;
const OVERLAP_TOLERANCE = 6;
const OVERLAP_MIN_RATIO = 0.75;

export const ISSUE_TYPES = {
  dangling: { label: '断头未搭接', color: '#fa8c16', desc: '端点与邻近路段存在缝隙，未形成拓扑连接' },
  overlap: { label: '重叠路段', color: '#eb2f96', desc: '两条路段长距离重合，疑似重复采集' },
  self_intersection: { label: '自相交', color: '#f5222d', desc: '同一条路段自身交叉且未打断' },
  unmatched_crossing: { label: '交叉未打节点', color: '#722ed1', desc: '两条路段相交，但交点未打断为共享节点' },
};

// Haversine 两点球面距离（米）
function metersBetween(a, b) {
  const r = Math.PI / 180;
  const dLat = (b[1] - a[1]) * r;
  const dLon = (b[0] - a[0]) * r;
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function segmentsOf(coords) {
  const out = [];
  for (let i = 0; i < coords.length - 1; i++) out.push([coords[i], coords[i + 1]]);
  return out;
}

function intersectionsOf(segA, segB) {
  try {
    return lineIntersect(lineString(segA), lineString(segB)).features.map((f) => f.geometry.coordinates);
  } catch {
    return [];
  }
}

function isNearAnyEndpoint(coord, coords, tolerance = SNAP_TOLERANCE) {
  return coords.some((c) => metersBetween(coord, c) <= tolerance);
}

function hasDuplicate(list, coord, tolerance = 20) {
  return list.some((c) => metersBetween(c, coord) < tolerance);
}

/**
 * 路网拓扑检查：断头未搭接、重叠路段、自相交、交叉未打节点
 * @param {Object} geojson FeatureCollection<LineString>
 */
export function checkTopology(geojson) {
  const roads = geojson.features || [];
  const issues = [];
  let seq = 0;
  const push = (type, roadIdx, otherIdx, geometry, message, extra = {}) => {
    const meta = ISSUE_TYPES[type];
    const names = [roads[roadIdx]?.properties?.name, roads[otherIdx]?.properties?.name].filter(Boolean);
    issues.push({
      id: `issue-${++seq}`,
      type,
      label: meta.label,
      color: meta.color,
      desc: meta.desc,
      message,
      roadIds: [roads[roadIdx]?.properties?.id, roads[otherIdx]?.properties?.id].filter((x) => x != null),
      roadNames: [...new Set(names)],
      geometry,
      ...extra,
    });
  };

  // 1. 单条路段：自相交 + 两端点拓扑连接检查
  roads.forEach((road, i) => {
    const coords = road.geometry?.coordinates || [];
    if (coords.length < 2) return;

    const segs = segmentsOf(coords);
    const selfPts = [];
    for (let a = 0; a < segs.length; a++) {
      for (let b = a + 2; b < segs.length; b++) {
        intersectionsOf(segs[a], segs[b]).forEach((p) => {
          // 排除相邻线段共享端点造成的假阳性
          if (isNearAnyEndpoint(p, segs[a]) || isNearAnyEndpoint(p, segs[b])) return;
          if (!hasDuplicate(selfPts, p)) {
            selfPts.push(p);
            push('self_intersection', i, null, { type: 'Point', coordinates: p },
              `「${road.properties?.name || i + 1}」存在自相交且未打断`);
          }
        });
      }
    }

    [coords[0], coords[coords.length - 1]].forEach((endpoint, idx) => {
      let best = Infinity;
      let snapTarget = null;
      let targetName = '';
      roads.forEach((other, j) => {
        if (j === i || !other.geometry?.coordinates) return;
        const d = pointToLineDistance(point(endpoint), lineString(other.geometry.coordinates), { units: 'meters' });
        if (d < best) {
          best = d;
          snapTarget = nearestPointOnLine(lineString(other.geometry.coordinates), point(endpoint), { units: 'meters' }).geometry.coordinates;
          targetName = other.properties?.name || `路段${j + 1}`;
        }
      });
      if (best > SNAP_TOLERANCE && best <= DANGLING_MAX) {
        push('dangling', i, null, { type: 'Point', coordinates: endpoint },
          `「${road.properties?.name || i + 1}」${idx === 0 ? '起点' : '终点'}距「${targetName}」${best.toFixed(1)}m，未搭接`,
          { endpointIndex: idx === 0 ? 0 : coords.length - 1, snapTarget, distance: Number(best.toFixed(1)) });
      }
    });
  });

  // 2. 路段两两之间：重叠路段、交叉未打节点
  for (let i = 0; i < roads.length; i++) {
    for (let j = i + 1; j < roads.length; j++) {
      const a = roads[i]?.geometry?.coordinates;
      const b = roads[j]?.geometry?.coordinates;
      if (!a || !b || a.length < 2 || b.length < 2) continue;
      const nameA = roads[i].properties?.name || `路段${i + 1}`;
      const nameB = roads[j].properties?.name || `路段${j + 1}`;

      // 重叠判定：采样点中足够高的比例落在另一条线的容差内
      const ratio = (src, dst) => {
        const samples = [];
        for (let k = 0; k <= 8; k++) {
          const t = k / 8;
          samples.push([
            src[0][0] + (src[src.length - 1][0] - src[0][0]) * t,
            src[0][1] + (src[src.length - 1][1] - src[0][1]) * t,
          ]);
        }
        return samples.filter((p) => pointToLineDistance(point(p), lineString(dst), { units: 'meters' }) <= OVERLAP_TOLERANCE).length / samples.length;
      };
      if (Math.max(ratio(a, b), ratio(b, a)) >= OVERLAP_MIN_RATIO) {
        push('overlap', i, j, { type: 'LineString', coordinates: a },
          `「${nameA}」与「${nameB}」大量重合，疑似重复采集`);
        continue; // 已判重叠，不再重复报交叉
      }

      // 交叉未打节点：非端点处的线段相交
      const crossPts = [];
      segmentsOf(a).forEach((sa) => segmentsOf(b).forEach((sb) => {
        intersectionsOf(sa, sb).forEach((p) => {
          if (isNearAnyEndpoint(p, a) || isNearAnyEndpoint(p, b)) return; // 路口端点已共享
          if (!hasDuplicate(crossPts, p)) {
            crossPts.push(p);
            push('unmatched_crossing', i, j, { type: 'Point', coordinates: p },
              `「${nameA}」与「${nameB}」在交叉处未打断为共享节点`);
          }
        });
      }));
    }
  }

  const byType = Object.fromEntries(Object.keys(ISSUE_TYPES).map((t) => [t, issues.filter((x) => x.type === t).length]));
  const badRoadIds = [...new Set(issues.flatMap((x) => x.roadIds))];
  return { issues, stats: { total: roads.length, issueCount: issues.length, byType, badRoadIds } };
}

/**
 * 标定吸附修复：把断头端点吸到最近路段上的投影点，返回修复后的 GeoJSON
 */
export function snapRoadNetwork(geojson, issues) {
  const fixes = issues.filter((x) => x.type === 'dangling' && x.snapTarget);
  if (!fixes.length) return { geojson, snappedCount: 0 };
  const byFeature = new Map();
  fixes.forEach((f) => {
    const key = `${f.roadIds[0]}:${f.endpointIndex}`;
    byFeature.set(key, f.snapTarget);
  });
  const features = geojson.features.map((f) => {
    const coords = f.geometry?.coordinates;
    if (!coords) return f;
    const next = coords.map((c) => [...c]);
    [0, next.length - 1].forEach((idx) => {
      const target = byFeature.get(`${f.properties?.id}:${idx}`);
      if (target) next[idx] = [...target];
    });
    return { ...f, geometry: { ...f.geometry, coordinates: next } };
  });
  return { geojson: { ...geojson, features }, snappedCount: fixes.length };
}
