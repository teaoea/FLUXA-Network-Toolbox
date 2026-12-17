# Apple AI 模型替换（SiriLLM）

在 FLUXA 受控 MITM 环境下拦截国行 Apple AI / 第三方大模型问答与撰写接口，转发至用户自定义的 DeepSeek、OpenAI、Gemini 官方模型接口；未填写「API Key」时自动原样透传，不影响原有服务。

> [!IMPORTANT]
> 本插件需要开启 HTTPS 解密（MitM）并信任本机根证书，且会向用户显式授权的第三方大模型 API 发起 HTTPS 外发请求。请确认您了解目标模型服务商的数据处理策略。

**订阅文件**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/SiriLLM/SiriLLM.plugin.yaml
```

**测试样例**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/SiriLLM/cases.yaml
```

**配套脚本**（由插件自动引用）

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/SiriLLM/siri_llm.js
```

[全部插件](../../README.md#插件)

## 使用方式

1. 复制上方「订阅文件」代码块中的完整 HTTPS 链接。
2. 打开 FLUXA，进入「策略 → 插件」，新增插件订阅并粘贴该链接，下载完成后打开「Apple AI 模型替换（SiriLLM）」开关。
3. 进入该插件详情页的「设置」区域，按需配置以下控件（均为原生控件，无需手动修改 YAML；敏感项仅存本机 Keychain）：

| 控件名称 | 是否必填 | 默认值 | 用途与填写示例 |
| --- | --- | --- | --- |
| 模型协议 | 必填 | `DeepSeek / OpenAI 兼容` | 下拉选择 `DeepSeek / OpenAI 兼容` 或 `Google Gemini` |
| API 地址 | 选填 | `https://api.deepseek.com/chat/completions` | 目标模型完整接口地址（须在白名单内；切换协议后留空自动用对应官方默认地址） |
| API Key | 必填 | 空（原样透传） | 密文输入，示例占位符 `<YOUR_API_KEY>`；留空时不拦截、原样放行 |
| 模型名称 | 必填 | `DeepSeek Flash` | 下拉选择官方现役模型：`DeepSeek Flash`、`GPT-6.3 Astra`、`GPT-6.2 Astra`、`GPT-6.2 Sol`、`GPT-6.1 Sol`、`GPT-6 Astra`、`GPT-6 Sol`、`Gemini 4 Carbon`、`Gemini 4 Neon`、`Gemini 4 Hydrogen`（脚本内打表映射至官方模型 ID） |
| 推理级别 | 必填 | `中` | 下拉选择思考与推理深度：`关闭`、`低`、`中`、`高`、`极高`（脚本内打表映射至官方 API 参数） |
| 系统提示词 | 选填 | `你是运行在 Apple 设备上的智能助手，请用简洁准确的中文回答。` | 附加的系统角色提示；留空不注入 |

4. 确认主配置已开启 HTTPS 解密并信任本机 CA；若目标模型域名无法直连，确认已为其配置代理规则（如 [AI 规则集](../../rules/AI/README.md)）。控件修改保存后，在下次重连或重新发布配置时下发给 Core 生效。
5. **验证步骤**：开启插件并填好「API Key」重连后，向受支持的文本问答接口发起一次提问（或开启插件运行日志观察命中记录）。预期请求由所选模型按指定推理级别返回回答；清空「API Key」重连后，请求原样透传回原接口。

## 受影响域名

- `dashscope.aliyuncs.com`：仅匹配 `/api/v1/services/aigc/text-generation/generation` 与 `/compatible-mode/v1/chat/completions`；同域名下的任务查询、模型列表等接口原样通过。
- `qianwen.aliyun.com`：仅匹配 `/api/v1/chat/completions`。
- `aip.baidubce.com`：仅匹配 `/rpc/2.0/ai_custom/v1/wenxinworkshop/chat/**`。
- 外发白名单（`permissions.http.allow-hosts`）：仅允许脚本向 `api.deepseek.com`、`api.openai.com`、`generativelanguage.googleapis.com`、`api.x.ai`、`openrouter.ai` 发起 HTTPS 请求，默认禁止访问本地回环与内网地址（防 SSRF）。

## 启用条件与 HTTPS 解密需求

- 需要支持 FLUXA `fluxa:` 控件与受控 `$fluxa.http` 外发能力的 Core 及客户端版本，并在主配置开启 `mitm.enabled: true` 且安装信任本机 CA 证书。
- 在插件详情页的「设置」区域配置以下控件（均为原生控件，无需手动改 YAML）：
  - **模型协议**（下拉菜单）：`DeepSeek / OpenAI 兼容` 或 `Google Gemini`。
  - **API 地址**（单行输入）：完整接口地址（须位于白名单内；切换协议后留空将自动使用对应官方默认地址）。
  - **API Key**（密文输入，仅存本机 Keychain）：留空时插件原样透传，不拦截请求。
  - **模型名称**（下拉菜单）：默认 `DeepSeek Flash`，对齐 DeepSeek / OpenAI / Gemini 官方现役模型（脚本内打表映射为官方模型 ID）。
  - **推理级别**（下拉菜单）：默认 `中`，可选 `关闭` / `低` / `中` / `高` / `极高`（脚本内打表映射为 `none`/`low`/`medium`/`high`/`max`，DeepSeek / OpenAI 传 `reasoning_effort` 与 `thinking`，Gemini 传 `thinkingConfig.thinkingLevel`）。
  - **系统提示词**（单行输入）：可选，留空则不注入。
- 若目标 API 在国内无法直连，请确保对应域名在分流规则中走代理策略（例如订阅本仓库的 [AI 规则集](../../rules/AI/README.md)）。

## 处理范围与隐私说明

- **处理阶段**：仅处理请求阶段（`phase: request`），从请求体 JSON 提取对话消息文本，通过受控 `$fluxa.http.post` 请求用户指定的模型接口，并将结果封装为原接口 JSON 返回。
- **不读取与不外传**：不读取也不转发原始请求的 `Authorization`、Cookie、Apple ID 令牌或设备硬件标识；仅发送提取出的对话消息与用户自行填写的「API Key」至用户在「API 地址」中指定的目标服务商。
- **权限边界**：单次执行最多发起 4 次外发请求、单次超时上限 30 秒，且内核强制 `skip_rewrites: true` 防止 MITM 递归。

## 已知限制

- 系统级带强 SSL Pinning 或 Private Cloud Compute（PCC）端到端加密的原生通道无法通过常规 HTTPS MitM 解密，仅适用于走标准 HTTPS 文本/兼容接口的模型调用链路。
- 当前版本以非流式完整 JSON 响应封装为主，复杂多模态/图片生成接口尚未实测，后续按实测报文迭代。
- 若使用自建中继域名，需自行将该域名加入插件的 `permissions.http.allow-hosts` 白名单。

## 停用方式

- 在 FLUXA 插件页关闭「Apple AI 模型替换（SiriLLM）」开关（或清空「API Key」控件）即可立即恢复原有后端，无需重启设备。

## 回归样例

详见同目录 [cases.yaml](cases.yaml)：

- 预期命中：`POST https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions` 与 `POST https://aip.baidubce.com/rpc/2.0/ai_custom/v1/wenxinworkshop/chat/completions_pro` 均命中请求脚本；未配置「API Key」时脚本返回 `{}` 原样透传，配置后按所选协议、模型与推理级别封装返回兼容响应。
- 应保持原样：`GET https://dashscope.aliyuncs.com/api/v1/tasks/123456` 不命中任何改写规则。
