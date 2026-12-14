# ChinaBank（中国银行、支付与金融基础设施专属直连规则集）

## 用途与适用策略

- **用途**：覆盖中国六大国有银行、全国性股份制银行、主要城商行与互联网银行、银联/网联支付清算及常用金融行情服务，避免网银与手机银行走代理触发风控或连接异常。
- **适用策略**：`direct`
- **订阅文件**：`rules/ChinaBank/ChinaBank.yaml`
- **测试样例**：`rules/ChinaBank/cases.yaml`

## 来源与编写原则

- **来源**：本项目自维护，基于 FLUXA Core 远程规则集规范与 304 项受支持后缀白名单整理。
- **规则选择**：优先使用无歧义的完整银行品牌或客服号 `domain-keyword`（如 `icbc`、`abchina`、`bankofchina`、`cmbchina`、`unionpay`、`95516`）；对存在海外同名机构的短缩写（`boc.cn`、`ccb.com`、`ccb.cn`、`cib.com.cn`、`hxb.com.cn`、`bosc.cn`、`mybank.cn`、`nucc.com`）使用 `domain-suffix` 精确限定，防止误伤海外站点（如 `boc.com`、`cib.hu`、`mybank.com`、`nucc.org`）。

## 主配置接入示例

```yaml
rule-providers:
  - name: ChinaBank
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/ChinaBank/ChinaBank.yaml
    policy: direct
```
