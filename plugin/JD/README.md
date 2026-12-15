# 京东去广告

## 概述

基于 FLUXA Core 原生声明式复写能力，移除京东移动端开屏广告、独立广告与推广追踪请求、首页推荐流广告商品及搜索结果推广商品，不触碰下单、支付、购物车及账号登录接口，无需额外 JavaScript 脚本。

- **插件文件**：`plugin/JD/JD.plugin.yaml`
- **回归样例**：`plugin/JD/cases.yaml`
- **订阅地址**：`https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/JD/JD.plugin.yaml`

## 受影响域名

仅申请以下四个接口与广告域名，不涉及登录认证、支付结算或订单域名：

- `api.m.jd.com`
- `dsp-x.jd.com`
- `xlog.jd.com`
- `janapi.jd.com`

## 启用条件与 HTTPS 解密需求

1. 主配置需开启 `mitm.enabled: true`，且未在主配置 `exclude_hosts` / `bypass` 中排除上述域名。
2. 客户端需已安装并信任由 FLUXA 生成的本地 MitM CA 证书。

## 处理范围与隐私说明

- **纯声明式规则**：不包含任何 JS 脚本，不读取、存储或外传账号凭据、地址或订单数据。
- `api.m.jd.com/client.action` 通过 `when.query.equals.functionId` 精确限定仅处理 `start`、`uniformRecommend` 与 `search`，其余业务功能原样放行。

## 已知限制

- 首次启用前本地已缓存的开屏图片需冷启动应用或等待缓存过期。
- 京东客户端部分接口走自定义二进制协议或 HTTP/3（QUIC），若未走标准 HTTPS JSON 响应则不会命中。

## 停用方式

- 在 FLUXA 策略页的「插件」列表中关闭「京东去广告」，或仅关闭其中单条复写规则，重新连接后生效。

## 回归样例

离线回归用例维护于 [cases.yaml](cases.yaml)，覆盖开屏广告拦截、广告追踪拒绝、首页推荐流与搜索推广商品过滤，以及购物车/订单等非广告 `functionId` 负例保护。

```bash
python3 scripts/validate_plugins.py
```
