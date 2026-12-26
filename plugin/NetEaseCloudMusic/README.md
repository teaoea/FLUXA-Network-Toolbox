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

**配套脚本**（由插件自动引用）

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/NetEaseCloudMusic/netease_response.js
```

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/NetEaseCloudMusic/netease_media.js
```

[全部插件](../../README.md#插件)

## 使用方式

1. 复制上方「订阅文件」代码块中的完整 HTTPS 链接。
2. 打开 FLUXA，进入「策略 → 插件」，新增插件订阅并粘贴该链接，下载完成后打开「网易云音乐去广告」开关。
3. 确认主配置已开启 HTTPS 解密并信任本机 CA，然后重新连接代理并冷启动网易云音乐，使新建请求命中规则。
4. **可配置项**（插件详情页「设置」区域原生控件，设置保存并应用后，从下一次匹配的请求生效）：

| 控件名称 | 是否必填 | 默认值 | 用途与填写示例 |
| --- | --- | --- | --- |
| 移除发现页广告横幅 | 选填 | 开启（`true`） | 过滤首页发现页轮播横幅中的广告条目与广告区块 |
| 屏蔽关键词 | 选填 | 空（`[]`） | 隐藏发现页横幅中标题命中关键词的条目，例如添加 `直播`。支持中英文逗号、换行分隔，忽略英文大小写 |
5. **验证步骤**：冷启动网易云音乐，刷新「发现」页并播放任意一首歌曲。预期开屏与广告素材加载被拦截，歌曲播放与歌单浏览保持正常。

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

- 声明式规则处理匹配请求的拦截或预设响应。
- `netease_media.js` 在请求阶段将广告图片/视频 CDN 素材通过 `$fluxa.replace.image` / `$fluxa.replace.video` 替换为极简合法空壳媒体（无后缀图片默认 1×1 单帧透明 GIF），避免客户端解码失败或重复拉取。
- `netease_response.js` 在匹配的 JSON 响应上运行，仅根据接口结构移除明确的广告或推广条目。
- 脚本仅读取请求 URL 与响应正文，不读取凭据或请求头，无外部请求与持久化存储；解析失败或未命中广告项时返回空对象保留原响应。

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
