# 高德地图去广告

## 概述

用于处理开屏广告、推广素材、首页横幅和浮窗通知，不处理导航算路。**需要 HTTPS 解密。** 仅过滤推广公告中带广告标记的条目。打车、酒店和本地生活页内的商业卡片不在处理范围。

**订阅文件**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/AMap/AMap.plugin.yaml
```

**测试样例**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/AMap/cases.yaml
```

**配套脚本**（由插件自动引用）

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/AMap/amap_response.js
```

[全部插件](../../README.md#插件)

## 使用方式

1. 复制上方「订阅文件」代码块中的完整 HTTPS 链接。
2. 打开 FLUXA，进入「策略 → 插件」，新增插件订阅并粘贴该链接，下载完成后打开「高德地图去广告」开关。
3. 确认主配置已开启 HTTPS 解密并信任本机 CA，然后重新连接代理（或在配置生效后完全关闭并重新打开高德地图，使新建连接命中规则）。
4. **可配置项**（插件详情页「设置」区域原生控件，修改后在下次重连或重新发布配置时生效）：

| 控件名称 | 是否必填 | 默认值 | 用途与填写示例 |
| --- | --- | --- | --- |
| 移除首页推广公告 | 选填 | 开启（`true`） | 过滤首页通知列表中的广告与营销公告 |
| 屏蔽关键词 | 选填 | 空（`[]`） | 隐藏首页通知列表中标题或内容命中关键词的公告，例如添加 `优惠券` |
5. **验证步骤**：完全退出高德地图后冷启动，观察开屏与首页顶部公告区域，再发起一次导航算路。预期开屏与推广横幅不再展示，导航算路正常返回路线。

## 受影响域名

下表列出申请解密的主机及对应规则。请求是否被处理还取决于路径、方法和响应条件。

| 主机 | 对应功能 |
| --- | --- |
| `m5.amap.com` | 开屏广告、推广素材接口拦截、首页推广公告过滤 |
| `oss.amap.com` | 首页运营横幅广告 |

## 启用条件与 HTTPS 解密需求

1. 在 FLUXA 的插件订阅入口添加上方地址，确认域名范围后启用插件和复写。
2. 主配置需开启 `mitm.enabled: true`。请确认设备已信任自己生成的 FLUXA 本地 CA，目标主机没有被 `exclude_hosts` 或 `bypass` 排除。

## 处理范围与隐私说明

- 声明式规则处理匹配请求的拦截或预设响应。
- `amap_response.js` 在匹配的 JSON 响应上运行，仅根据接口结构移除明确的广告或推广条目。
- 脚本仅读取请求 URL 与响应正文，不读取凭据或请求头，无外部请求与持久化存储；解析失败或未命中广告项时返回空对象保留原响应。

## 已知限制

本地已经缓存的开屏图片可能继续显示，需等待缓存过期或冷启动应用。 下方离线样例用于核对规则行为，客户端实际效果需在目标版本上确认。

## 停用方式

在 FLUXA「策略」的插件列表中关闭「高德地图去广告」，重新连接并刷新相关页面。若曾出现异常，重复原操作，检查相关页面及导航算路是否正常。

## 回归样例

上方测试样例可在仓库根目录用 `python3 scripts/validate_plugins.py` 校验。

| 脱敏请求 | 预期结果 |
| --- | --- |
| `POST https://m5.amap.com/ws/valueadded/alimama/splash_screen?diu=test` | 命中「开屏广告」，返回预设响应 |
| `POST https://m5.amap.com/ws/mapapi/navigation/auto/route` | 导航算路保持原样 |
