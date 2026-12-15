# 微博去广告

## 概述

基于 FLUXA Core 原生声明式复写能力，移除微博移动端开屏广告、首页关注/推荐信息流推广、发现/搜索页广告卡片与评论区推广内容，无需额外 JavaScript 脚本。

- **插件文件**：`plugin/Weibo/Weibo.plugin.yaml`
- **回归样例**：`plugin/Weibo/cases.yaml`
- **订阅地址**：`https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Weibo/Weibo.plugin.yaml`

## 受影响域名

仅申请以下三个接口域名，不涉及账号登录、支付或私信接口域名：

- `sdkapp.uve.weibo.com`
- `wbapp.uve.weibo.com`
- `api.weibo.cn`

## 启用条件与 HTTPS 解密需求

1. 主配置需开启 `mitm.enabled: true`，且未在主配置 `exclude_hosts` / `bypass` 中排除上述域名。
2. 客户端需已安装并信任由 FLUXA 生成的本地 MitM CA 证书。

## 处理范围与隐私说明

- **纯声明式规则**：不包含任何 JS 脚本，不读取、记录或外传用户凭据与私人内容。
- 仅在匹配特定广告与信息流路径且响应为 `HTTP 200` JSON 时执行字段清理，保留所有普通博文与正常评论。

## 已知限制

- 首次启用前已缓存的本地开屏素材需冷启动或等待过期后消失。
- 微博新版客户端部分接口可能启用 QUIC/HTTP3 或自定义加密负载，若未走标准 HTTPS JSON 响应则不会命中。

## 停用方式

- 在 FLUXA 策略页的「插件」列表中关闭「微博去广告」，或单独关闭其中某一条复写规则，重新连接后生效。

## 回归样例

离线回归用例维护于 [cases.yaml](cases.yaml)，覆盖开屏广告拦截、首页信息流推广过滤、发现页广告卡片过滤、评论区推广过滤以及账号接口负例保护。

```bash
python3 scripts/validate_plugins.py
```
