# YouTube 去广告

## 概述

用于处理广告上报、插播接口、播放器广告位和信息流推广，不处理谷歌账号登录。**需要 HTTPS 解密。** 两个第三方广告主机的所有路径都会被拦截，可能影响其他使用这两个主机的应用。播放器规则还会修改后台播放和画中画相关字段。

**订阅文件**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/YouTube/YouTube.plugin.yaml
```

**测试样例**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/YouTube/cases.yaml
```

**配套脚本**（由插件自动引用）

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/YouTube/youtube_response.js
```

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/YouTube/youtube_protobuf.js
```

[全部插件](../../README.md#插件)

## 使用方式

1. 复制上方「订阅文件」代码块中的完整 HTTPS 链接。
2. 打开 FLUXA，进入「策略 → 插件」，新增插件订阅并粘贴该链接，下载完成后打开「YouTube 去广告」开关。
3. 确认主配置已开启 HTTPS 解密、信任本机 CA 且开启脚本执行，同时确保 YouTube 相关域名通过代理可达；完成后重新连接代理并冷启动 YouTube 客户端。
4. **可配置项**（插件详情页「设置」区域原生控件，设置保存并应用后，从下一次匹配的请求生效）：

| 控件名称 | 是否必填 | 默认值 | 用途与填写示例 |
| --- | --- | --- | --- |
| 启用后台播放与画中画 | 选填 | 开启（`true`） | 在 JSON 播放器响应中补齐后台播放、小窗与画中画字段 |
| 移除 Shorts 短视频推荐 | 选填 | 关闭（`false`） | 开启后过滤首页与搜索流中的 Shorts 货架卡片 |
| 屏蔽关键词 | 选填 | 空（`[]`） | 按视频标题或频道名屏蔽推荐内容，例如添加 `直播回放`。支持中英文逗号、换行分隔，忽略英文大小写 |
5. **验证步骤**：冷启动 YouTube，刷新首页信息流并播放一段视频，再尝试切到后台观察播放状态。预期贴片广告请求与信息流推广减少，谷歌账号登录及正常视频播放不受影响。

## 受影响域名

下表列出申请解密的主机及对应规则。请求是否被处理还取决于路径、方法和响应条件。

| 主机 | 对应功能 |
| --- | --- |
| `www.youtube.com` | 广告统计与第三方广告请求拦截、插播广告接口拦截、播放器视频流广告位清理与后台播放（Protobuf）、播放器与信息流去广告及后台播放（JSON 脚本） |
| `m.youtube.com` | 广告统计与第三方广告请求拦截、插播广告接口拦截、播放器视频流广告位清理与后台播放（Protobuf）、播放器与信息流去广告及后台播放（JSON 脚本） |
| `youtubei.googleapis.com` | 插播广告接口拦截、播放器视频流广告位清理与后台播放（Protobuf）、播放器与信息流去广告及后台播放（JSON 脚本） |
| `googleads.g.doubleclick.net` | 广告统计与第三方广告请求拦截 |
| `pagead2.googlesyndication.com` | 广告统计与第三方广告请求拦截 |

## 启用条件与 HTTPS 解密需求

1. 在 FLUXA 的插件订阅入口添加上方地址，确认域名范围后启用插件和复写。
2. 主配置需开启 `mitm.enabled: true`。请确认设备已信任自己生成的 FLUXA 本地 CA，目标主机没有被 `exclude_hosts` 或 `bypass` 排除。
3. JSON 处理还需启用脚本。若请求通过 QUIC 发送，可检查 `mitm.quic-fallback` 设置。

## 处理范围与隐私说明

- 原生规则处理广告统计与 `ad_break` 请求拦截。
- `youtube_protobuf.js` 在播放器 `application/x-protobuf` 响应上运行，通过 `$fluxa.protobuf.editBase64` 清理广告字段并按开关补齐后台播放与小窗字段，异常自动回退保留原响应。
- `youtube_response.js` 在 `player`、`browse`、`search` 和 `next` 的匹配 JSON 响应上运行。它删除播放器广告位、补齐后台播放与画中画字段，并递归过滤嵌套推广卡片。
- 脚本仅读取请求 URL 与响应正文，不读取凭据头、不持久化数据、不发起外部请求。JSON 解析失败或内容没有变化时保留原响应。

## 已知限制

无法移除已经拼入正片的广告。Protobuf 字段、客户端版本及服务端限制都会影响结果，修改字段不保证开启后台播放或画中画。 下方离线样例用于核对规则行为，客户端实际效果需在目标版本上确认。

## 停用方式

在 FLUXA「策略」的插件列表中关闭「YouTube 去广告」，重新连接并刷新相关页面。若曾出现异常，重复原操作，检查相关页面及谷歌账号登录是否正常。

## 回归样例

上方测试样例可在仓库根目录用 `python3 scripts/validate_plugins.py` 校验。

| 脱敏请求 | 预期结果 |
| --- | --- |
| `GET https://googleads.g.doubleclick.net/pagead/id` | 命中「广告统计与第三方广告请求拦截」，拦截请求 |
| `GET https://accounts.google.com/ServiceLogin` | 谷歌账号登录保持原样 |
