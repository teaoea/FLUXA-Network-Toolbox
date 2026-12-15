# 哔哩哔哩去广告

## 概述

基于 FLUXA Core 原生声明式复写能力，移除哔哩哔哩移动端开屏广告与首页推荐流广告，不需要额外 JavaScript 脚本。规则实现对齐 FLUXA Core 原生插件模板。

- **插件文件**：`plugin/Bilibili/Bilibili.plugin.yaml`
- **回归样例**：`plugin/Bilibili/cases.yaml`
- **订阅地址**：`https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Bilibili/Bilibili.plugin.yaml`

## 受影响域名

仅申请以下两个接口主机的解密与复写权限，不涉及登录、支付、弹幕或视频流域名：

- `app.bilibili.com`
- `app.biliapi.net`

## 启用条件与 HTTPS 解密需求

1. 主配置需开启 `mitm.enabled: true`，且未在主配置 `exclude_hosts` / `bypass` 中排除上述域名。
2. 客户端需已安装并信任由 FLUXA 生成的本地 MitM CA 证书。
3. 规则「隐藏搜索发现页热搜与推荐」默认关闭（`enable: false`），可按需在插件详情页中单独开启。

## 处理范围与隐私说明

- **纯声明式规则**：不包含任何 JS 脚本，不读取、存储或外传 Cookie、登录令牌及业务正文。
- 开屏接口在请求阶段直接返回空 JSON；推荐流仅在响应为 `HTTP 200` 且 `code == 0` 的 JSON 时，过滤明确带广告标记的卡片与横幅子项，保留普通及未知卡片。

## 已知限制

- 不处理客户端本地已缓存的历史开屏素材，首次启用后需冷启动应用或等待缓存过期。
- 不处理 gRPC / Protobuf 二进制接口中的推广内容（如部分新版客户端的二进制推荐流或详情页接口）。
- 若客户端启用了证书锁定（Certificate Pinning）或绕过代理走 QUIC，解密规则可能不会命中。

## 停用方式

- 在 FLUXA 策略页的「插件」列表中关闭「哔哩哔哩去广告」，或仅关闭其中单条复写规则。
- 修改插件状态后重新连接代理即可生效。

## 回归样例

离线回归用例维护于 [cases.yaml](cases.yaml)，覆盖常规开屏、品牌开屏、首页推荐流广告、横幅嵌套广告、可选搜索热搜过滤以及账号/播放接口的负例保护。可通过以下命令在本地执行校验：

```bash
python3 scripts/validate_plugins.py
```
