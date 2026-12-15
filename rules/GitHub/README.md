# GitHub（GitHub 与开发者基础设施规则集）

覆盖 GitHub、GitHub Copilot、npm、PyPI、Docker Hub、Homebrew、Rust Crates、Go Proxy、Vercel 与 Netlify 等开发基础设施，方便统一绑定高速代理节点。

订阅地址：

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/GitHub/GitHub.yaml
```

测试样例：

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/GitHub/cases.yaml
```

## 用途与适用策略

- **覆盖服务**：GitHub 主站与 Raw/Assets/Copilot/GHCR、npm、PyPI、Docker Hub、Homebrew、Rust Crates、Go、Vercel 与 Netlify。
- **明确排除**：不包含国内镜像站（如清华/中科大/阿里云镜像），避免拖慢国内镜像源。
- **推荐策略**：`proxy`（可在主配置中替换为具体的节点或策略组名称）。
- **主文件与样例**：[GitHub.yaml](GitHub.yaml) · [cases.yaml](cases.yaml)

## 来源与编写原则

- **来源**：本项目自维护，基于 FLUXA Core 远程规则集规范与 304 项受支持后缀白名单整理。
- **规则选择**：开发者品牌专属域使用 `domain-keyword`；短域名（`ghcr.io`、`git.io`、`brew.sh`、`go.dev`、`crates.io`）使用 `domain-suffix` 精确限定。

## 主配置接入示例

将以下片段加入主配置的 `rule-providers`（如已有同名配置项，追加列表项即可）：

```yaml
rule-providers:
  - name: GitHub
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/GitHub/GitHub.yaml
    policy: proxy
```

## 校验样例说明

以下样例摘自 [cases.yaml](cases.yaml)：`raw.githubusercontent.com`、`ghcr.io` 与 `pkg.go.dev` 应命中；`mygithub.com`、`git.cn` 与 `go.cn` 不应命中。
