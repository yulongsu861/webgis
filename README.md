# 城市便民服务网点管理平台（WebGIS Demo）

基于 **Vue 3 + OpenLayers 2D + Cesium 3D + GeoServer** 的完整 WebGIS 业务示例：以北京 20 个便民服务网点为数据，打通「查询筛选 → 地图点选 → WFS-T 增删改 → 服务半径覆盖分析 → 3D 柱高统计」闭环。

## 技术栈

| 层次 | 技术 | 职责 |
| --- | --- | --- |
| 界面 | Vue 3 + Vite | 统计面板、搜索筛选、属性弹窗、2D/3D 切换 |
| 2D 引擎 | OpenLayers 10 | 地图渲染、图层管理、Select/Draw/Modify、bbox 按需加载 |
| 3D 引擎 | Cesium 1.148 | 三维地球、高度柱专题展示、相机飞行定位 |
| 空间分析 | Turf.js | 缓冲区生成与点落面相交统计 |
| 地图服务 | GeoServer 2.25（本地，可选） | 发布 Shapefile，提供 WMS / WFS / WMTS 及 WFS-T 事务 |
| 底图 | 天地图 WMTS | 国内合规矢量/影像底图，需自备 key |

数据链路：`Shapefile / facilities.json → GeoServer(OGC) → OpenLayers / Cesium → Vue 界面`

## 快速开始

```bash
npm install
cp .env.example .env.local   # 填入自己的天地图 tk
npm run dev
```

打开终端显示的本地地址（默认 `http://localhost:5173`）。

**无需 GeoServer 也能直接运行**：数据来源默认是「本地假数据」（`src/data/facilities.json`），查询、筛选、服务圈、2D/3D 展示全部可用；增删改只在前端内存生效。右上角切到「GeoServer」即走真实 OGC 服务与事务写回。

### 配置天地图 key

1. 在 [天地图开放平台](https://console.tianditu.gov.cn/) 注册并创建应用，配置 Referer 域名白名单，获取 `tk`
2. 写入 `.env.local`：`VITE_TIANDITU_KEY=你的key`，重启 dev 服务
3. `.env.local` 已加入 `.gitignore`；前端明文 key 仅适合个人开发，商用需后端代理并配域名白名单

### 可选：启动本地 GeoServer

```bash
# 需 JDK 21；GeoServer 本体与 data_dir 不随仓库分发
cd tools && JAVA_HOME=$(brew --prefix openjdk@21) ./bin/startup.sh
# 管理界面 http://localhost:8080/geoserver/web/  admin / geoserver
```

在 GeoServer 中将 `facilities.shp` 发布为 `webgis:facilities`（EPSG:4326，UTF-8），并开启 Jetty CORS 与 WFS 事务权限。默认地址在 `src/config/mapConfig.js` 的 `GEOSERVER_BASE_URL`。

## 主要功能

- **2D 地图**：天地图矢量/影像切换、网点按类型着色、点选高亮、属性弹窗
- **业务查询**：按名称/地址搜索、按网点类型筛选、点击列表飞行定位
- **数据编辑**：新增网点（地图选点）、修改属性与位置（拖拽）、删除；GeoServer 模式下通过 WFS-T 写回 Shapefile
- **服务半径分析**：选 500m / 1km / 3km / 5km 生成 Turf 缓冲区，统计圈内网点数与覆盖人数
- **3D 视图**：Cesium 加载同一份数据，柱高映射服务人数、按类型着色、点击弹窗与 `flyTo` 定位
- **路网拓扑检查**（左上角切「路网质检」）：对模拟路网自动检出断头未搭接、重叠路段、自相交、交叉未打节点四类问题，地图高亮、清单定位；支持「一键标定吸附」把断头端点吸附到最近路段投影点上，复查问题数下降
- **OGC 服务调试**：`src/utils/geoServer.js` 提供 WMS / WFS / WMTS 三类图层工厂

## 目录结构

```text
src/
  App.vue                    # 业务编排、数据源切换、事务提交
  config/
    mapConfig.js             # 天地图 key、GeoServer 地址、初始视图
    facilityConfig.js        # 网点类型配色、服务圈档位、矢量样式
  components/
    MapView.vue              # OpenLayers 地图、图层、Select/Draw/Modify、缓冲区
    CesiumView.vue           # Cesium 三维视图
    FacilityPanel.vue        # 统计、搜索筛选、网点列表
    FacilityDetail.vue       # 属性表单、增删改、覆盖分析
    RoadTopologyView.vue     # 路网质检地图、问题清单、标定吸附
    LayerPanel.vue           # 通用 OGC 图层调试面板
  utils/geoServer.js         # 天地图 WMTS、WMS/WFS/WMTS 工厂、WFS-T 事务
  utils/topologyCheck.js     # 拓扑检查与端点吸附算法
  data/facilities.json       # 20 个网点的本地假数据（WGS84 GeoJSON）
  data/roadNetwork.json      # 21 条路段的模拟路网（含 4 类典型拓扑错误）
```

## 核心知识点

- **坐标系**：源数据 WGS84（EPSG:4326，度），OpenLayers 内部与天地图瓦片用 Web 墨卡托（EPSG:3857，米），通过 `fromLonLat` / `toLonLat` 和 GeoJSON 的 `dataProjection`/`featureProjection` 转换；Cesium 直接消费 4326 经纬度。WGS84/CGCS2000 与 GCJ-02（腾讯/高德加密偏移）属不同体系，本项目用天地图无需纠偏。
- **bbox 按需加载**：`createWfsLayer` 的 `VectorSource.loader` 取当前视野 `extent` 拼成 `bbox` 请求 GeoServer，缩放拖动时清空旧要素并加载新一屏，避免全量拉取。
- **WMS / WFS / WMTS**：WMS 返回服务端现渲染的图片；WFS 返回要素 GeoJSON，可查属性、可 WFS-T 编辑；WMTS 返回预切缓存瓦片，铺图最快但不能查属性。
- **WFS-T**：`ol/format/WFS.writeTransaction` 生成 Insert/Update/Delete XML，POST 到 `/wfs`；GeoJSON 解析需 `extractGeometryName: true` 拿到 `the_geom`，`Feature.clone()` 不复制 fid，Update 前须 `setId()`。
- **缓冲分析**：Turf 在 4326 下生成公里缓冲面，转 3857 后用 `intersectsCoordinate` 筛选点要素。
- **拓扑核查与标定**：用 `pointToLineDistance` 判断端点是否落在 10m 容差内（超出且在 120m 内判断头），用采样点比例判重叠路段，用 `lineIntersect` 检出自相交与交叉未打节点；「标定吸附」用 `nearestPointOnLine` 把断头端点吸附到最近路段投影点，对应交通基础数据质检流程。

## 踩坑记录

1. 天地图 WMTS 的 `w` 矩阵编号与 OpenLayers zoom 一一对应（1~18），写成 `z + 1` 会导致瓦片整体错位、底图空白。
2. GeoServer 的 Properties 存储只读，要做 WFS-T 需换 Shapefile 或 PostGIS。
3. `import Map from 'ol/Map'` 会覆盖 JS 原生 `Map`，存放 layer 缓存时改用 `OLMap` 别名。
4. OpenLayers `Geometry` 没有 `intersects()`：点用 `intersectsCoordinate`，线面用 `intersectsExtent`。
5. Cesium 柱体的半径/高度与相机高度要同量级，否则缩太小会看不见、放太大又糊成一片。

## 常用命令

```bash
npm run dev      # 开发
npm run build    # 构建（Cesium 静态资源自动复制到 dist/cesium）
npm run preview  # 预览构建产物
```
