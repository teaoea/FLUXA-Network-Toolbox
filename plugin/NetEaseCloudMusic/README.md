# 网易云音乐去广告

## 概述

用于处理开屏、广告素材、曝光上报和发现页横幅，不处理歌曲播放地址查询。**需要 HTTPS 解密。** 三个广告素材主机的所有路径都会被拦截。对 `eapi` 广告拉取和上报在请求阶段处理。

**订阅文件**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/NetEaseCloudMusic/NetEaseCloudMusic.plugin.yaml
```

**测试样例**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/NetEaseCloudMusic/cases.yaml
```

[全部插件](../../README.md#插件)

## 受影响域名

下表列出申请解密的主机及对应规则。请求是否被处理还取决于路径、方法和响应条件。

| 主机 | 对应功能 |
| --- | --- |
| `interface.music.163.com` | 开屏与广告位拉取拦截、广告曝光上报拦截、首页发现页广告横幅 |
| `interface3.music.163.com` | 开屏与广告位拉取拦截、广告曝光上报拦截、首页发现页广告横幅 |
| `iadmat.nosdn.127.net` | 广告素材静态资源拦截 |
| `iadmusicmat.music.126.net` | 广告素材静态资源拦截 |
| `iadmusicmatvideo.music.126.net` | 广告素材静态资源拦截 |

## 启用条件与 HTTPS 解密需求

1. 在 FLUXA 的插件订阅入口添加上方地址，确认域名范围后启用插件和复写。
2. 主配置需开启 `mitm.enabled: true`。请确认设备已信任自己生成的 FLUXA 本地 CA，目标主机没有被 `exclude_hosts` 或 `bypass` 排除。

## 处理范围与隐私说明

插件使用声明式规则，根据 URL 和匹配条件处理请求或响应。没有 JavaScript、额外的数据上报或持久化操作。

## 已知限制

应用层加密的 `eapi` 正文无法用明文 JSON 规则清理。发现页过滤只处理匹配的明文响应，已缓存素材可能继续显示。 下方离线样例用于核对规则行为，客户端实际效果需在目标版本上确认。

## 停用方式

在 FLUXA「策略」的插件列表中关闭「网易云音乐去广告」，重新连接并刷新相关页面。若曾出现异常，重复原操作，检查相关页面及歌曲播放地址查询是否正常。

## 回归样例

上方测试样例可在仓库根目录用 `python3 scripts/validate_plugins.py` 校验。

| 脱敏请求 | 预期结果 |
| --- | --- |
| `POST https://interface.music.163.com/eapi/ad/get` | 命中「开屏与广告位拉取拦截」，返回预设响应 |
| `POST https://interface.music.163.com/eapi/song/enhance/player/url/v1` | 歌曲播放地址查询保持原样 |

[图标](icon.png)用于识别对应应用，详见[图标来源与商标说明](../../licence/THIRD_PARTY_NOTICES.md)。
