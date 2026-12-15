# 淘宝去广告

## 概述

基于 FLUXA Core 原生声明式复写能力，移除淘宝移动端开屏广告、行为埋点追踪、首页开屏与弹窗配置及搜索结果直通车（P4P）推广商品，不涉及交易下单（`trade-acs`）、登录认证与支付宝支付接口，无需额外 JavaScript 脚本。

- **插件文件**：`plugin/Taobao/Taobao.plugin.yaml`
- **回归样例**：`plugin/Taobao/cases.yaml`
- **订阅地址**：`https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Taobao/Taobao.plugin.yaml`

## 受影响域名

仅申请以下四个内容网关与埋点域名，明确排除交易、登录及支付域名：

- `guide-acs.m.taobao.com`
- `acs.m.taobao.com`
- `adashxgc.ut.taobao.com`
- `adashx.m.taobao.com`

## 启用条件与 HTTPS 解密需求

1. 主配置需开启 `mitm.enabled: true`，且未在主配置 `exclude_hosts` / `bypass` 中排除上述域名。
2. 客户端需已安装并信任由 FLUXA 生成的本地 MitM CA 证书。

## 处理范围与隐私说明

- **纯声明式规则**：不包含任何 JS 脚本，不读取、记录或外传用户凭据、收货地址或交易数据。
- 仅针对开屏、首页容器配置与搜索接口路径执行 JSON 清理，其余 MTOP 接口原样透传。

## 已知限制

- 淘宝客户端默认启用自研 ACCS/QUIC 长连接通道；若流量未回退至标准 HTTPS，MitM 规则可能不会命中。
- 首次启用前本地已缓存的开屏广告素材需冷启动或等待缓存过期。

## 停用方式

- 在 FLUXA 策略页的「插件」列表中关闭「淘宝去广告」，或仅关闭其中单条复写规则，重新连接后生效。

## 回归样例

离线回归用例维护于 [cases.yaml](cases.yaml)，覆盖开屏广告拦截、埋点拒绝、首页开屏/弹窗容器清理、搜索结果 P4P 推广过滤以及交易/订单接口负例保护。

```bash
python3 scripts/validate_plugins.py
```
