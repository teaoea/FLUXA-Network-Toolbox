# 小红书去广告

## 概述

基于 FLUXA Core 原生声明式复写能力，移除小红书开屏广告配置、首页发现流推广笔记、搜索结果广告及独立广告图片/视频素材请求，无需额外 JavaScript 脚本。

- **插件文件**：`plugin/Xiaohongshu/Xiaohongshu.plugin.yaml`
- **回归样例**：`plugin/Xiaohongshu/cases.yaml`
- **订阅地址**：`https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Xiaohongshu/Xiaohongshu.plugin.yaml`

## 受影响域名

仅申请以下三个接口与广告素材域名，不涉及登录、支付、私信或普通图片 CDN 域名：

- `edith.xiaohongshu.com`
- `ads-img-qc.xhscdn.com`
- `ads-video-qc.xhscdn.com`

## 启用条件与 HTTPS 解密需求

1. 主配置需开启 `mitm.enabled: true`，且未在主配置 `exclude_hosts` / `bypass` 中排除上述域名。
2. 客户端需已安装并信任由 FLUXA 生成的本地 MitM CA 证书。

## 处理范围与隐私说明

- **纯声明式规则**：不包含任何 JS 脚本，不读取、记录或外传用户凭据与账号数据。
- 仅过滤明确带有广告标识的条目，保留全部普通图文与视频笔记。

## 已知限制

- 首次启用前客户端本地已缓存的开屏广告需冷启动应用或等待过期。
- 若客户端启用了 QUIC/HTTP3 或证书锁定，部分接口可能不会进入 HTTPS 解密流程。

## 停用方式

- 在 FLUXA 策略页的「插件」列表中关闭「小红书去广告」，或仅关闭其中单条复写规则，重新连接后生效。

## 回归样例

离线回归用例维护于 [cases.yaml](cases.yaml)，覆盖开屏广告拦截、发现流广告过滤、搜索结果广告过滤、广告素材域名拒绝以及笔记详情接口负例保护。

```bash
python3 scripts/validate_plugins.py
```
