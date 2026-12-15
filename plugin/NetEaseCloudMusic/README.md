# 网易云音乐去广告

## 概述

基于 FLUXA Core 原生声明式复写能力，移除网易云音乐开屏广告拉取、广告素材资源加载、广告曝光上报与首页发现页广告横幅，无需额外 JavaScript 脚本。

- **插件文件**：`plugin/NetEaseCloudMusic/NetEaseCloudMusic.plugin.yaml`
- **回归样例**：`plugin/NetEaseCloudMusic/cases.yaml`
- **订阅地址**：`https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/NetEaseCloudMusic/NetEaseCloudMusic.plugin.yaml`

## 受影响域名

仅申请广告与发现页所需的五个域名，不涉及登录、支付或音乐音频流域名：

- `interface.music.163.com`
- `interface3.music.163.com`
- `iadmat.nosdn.127.net`
- `iadmusicmat.music.126.net`
- `iadmusicmatvideo.music.126.net`

## 启用条件与 HTTPS 解密需求

1. 主配置需开启 `mitm.enabled: true`，且未在主配置 `exclude_hosts` / `bypass` 中排除上述域名。
2. 客户端需已安装并信任由 FLUXA 生成的本地 MitM CA 证书。

## 处理范围与隐私说明

- **纯声明式规则**：不包含任何 JS 脚本，不读取、记录或外传用户账号、歌单或播放记录。
- 仅在广告接口、广告素材域名和首页发现页明文 JSON 响应上执行动作，不影响音频播放与歌单接口。

## 已知限制

- 网易云音乐客户端的 `/eapi/` 响应体通常经过应用层加密，纯声明式 JSON 规则仅能清理明文 `/api/` 响应；对于 `/eapi/ad/get` 与 `/eapi/ad/report` 采用请求阶段拦截。
- 首次启用前已缓存的本地开屏广告素材需冷启动或等待缓存过期。

## 停用方式

- 在 FLUXA 策略页的「插件」列表中关闭「网易云音乐去广告」，或仅关闭其中单条复写规则，重新连接后生效。

## 回归样例

离线回归用例维护于 [cases.yaml](cases.yaml)，覆盖广告拉取拦截、素材域名拒绝、上报拦截、首页广告横幅清理以及歌曲播放接口负例保护。

```bash
python3 scripts/validate_plugins.py
```
