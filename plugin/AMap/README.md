# 高德地图去广告

## 概述

基于 FLUXA Core 原生声明式复写能力，移除高德地图开屏广告、阿里妈妈推广素材、首页运营横幅及推广浮窗通知，不触碰路径规划、实时路况、定位及打车支付接口，无需额外 JavaScript 脚本。

- **插件文件**：`plugin/AMap/AMap.plugin.yaml`
- **回归样例**：`plugin/AMap/cases.yaml`
- **订阅地址**：`https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/AMap/AMap.plugin.yaml`

## 受影响域名

仅申请以下两个广告与横幅相关接口域名，不包含导航算路与账号支付域名：

- `m5.amap.com`
- `oss.amap.com`

## 启用条件与 HTTPS 解密需求

1. 主配置需开启 `mitm.enabled: true`，且未在主配置 `exclude_hosts` / `bypass` 中排除上述域名。
2. 客户端需已安装并信任由 FLUXA 生成的本地 MitM CA 证书。

## 处理范围与隐私说明

- **纯声明式规则**：不包含任何 JS 脚本，不读取、记录或外传定位坐标、行程轨迹及账号信息。
- 仅拦截明确的开屏与运营横幅路径，并仅在推广公告接口中过滤明确带广告标记的条目，保留系统交通预警等正常通知。

## 已知限制

- 首次启用前客户端本地已缓存的开屏素材需冷启动应用或等待缓存过期。
- 不修改打车、酒店或本地生活业务页内部的商业卡片。

## 停用方式

- 在 FLUXA 策略页的「插件」列表中关闭「高德地图去广告」，或仅关闭其中单条复写规则，重新连接后生效。

## 回归样例

离线回归用例维护于 [cases.yaml](cases.yaml)，覆盖开屏广告拦截、推广素材拦截、运营横幅清理、推广公告过滤以及导航规划接口负例保护。

```bash
python3 scripts/validate_plugins.py
```
