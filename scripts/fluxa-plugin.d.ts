/**
 * FLUXA Core QuickJS 插件脚本严格类型声明。
 *
 * 与 FLUXA Core 源码保持 1:1 对齐：
 * - Core/src/traffic/script/message.rs（输入/输出消息结构）
 * - Core/src/outbound/script/http.rs（$fluxa.args / 控件 / protobuf / replace / http）
 * - Core/src/outbound/script/mod.rs（$fluxa.log / $fluxa.storage / HTTP 错误分类 / QuickJS ES2023+ 环境）
 * - Core/src/configuration/models/script_declarations.rs（权限、参数与 fluxa 控件声明）
 */

declare global {
  /** QuickJS 与 Node 26 内置的字节数组 Base64 转换。 */
  interface Uint8ArrayConstructor {
    fromBase64(source: string): Uint8Array;
  }

  interface Uint8Array {
    toBase64(): string;
  }

  /** ES2025 JSON.parse 源文本上下文与 JSON.rawJSON（QuickJS 与 Node 22+ 原生支持）。 */
  interface JSONParseReviverContext {
    source?: string;
  }

  interface RawJSON {
    readonly rawJSON: string;
  }

  interface JSON {
    parse(
      text: string,
      reviver?: (this: unknown, key: string, value: unknown, context: JSONParseReviverContext) => unknown,
    ): unknown;
    rawJSON(text: string): RawJSON;
    isRawJSON(value: unknown): value is RawJSON;
  }

  /** HTTP 首部条目（与 Core `http::Header` 一致）。 */
  interface FluxaHeader {
    name: string;
    value: string;
  }

  /** 允许的媒体替换类型（与 Core `imageFormats` / `videoFormats` 一致）。 */
  type FluxaImageFormat =
    | "png"
    | "image/png"
    | "jpg"
    | "jpeg"
    | "image/jpeg"
    | "image/jpg"
    | "gif"
    | "image/gif"
    | "webp"
    | "image/webp"
    | "svg"
    | "image/svg+xml"
    | "bmp"
    | "image/bmp"
    | "image/x-ms-bmp"
    | "ico"
    | "image/x-icon"
    | "image/vnd.microsoft.icon";

  type FluxaVideoFormat =
    | "mp4"
    | "video/mp4"
    | "mov"
    | "video/quicktime"
    | "webm"
    | "video/webm"
    | "m3u8"
    | "application/vnd.apple.mpegurl"
    | "application/x-mpegurl"
    | "audio/mpegurl";

  type FluxaMediaSpec =
    | "image"
    | "video"
    | "image/png"
    | "image/jpeg"
    | "image/jpg"
    | "image/gif"
    | "image/webp"
    | "image/svg+xml"
    | "image/bmp"
    | "image/x-ms-bmp"
    | "image/x-icon"
    | "image/vnd.microsoft.icon"
    | "video/mp4"
    | "video/quicktime"
    | "video/webm"
    | "application/vnd.apple.mpegurl"
    | "application/x-mpegurl"
    | "audio/mpegurl";

  /** 请求阶段脚本入参（`phase: request`）。 */
  interface FluxaRequestInput {
    readonly method: string;
    readonly url: string;
    readonly headers: readonly FluxaHeader[];
    readonly body?: string;
    readonly bodyBase64?: string;
  }

  /** 响应阶段脚本入参（`phase: response`）。 */
  interface FluxaResponseInput {
    readonly status: number;
    readonly headers: readonly FluxaHeader[];
    readonly body?: string;
    readonly bodyBase64?: string;
    readonly request: FluxaRequestInput;
  }

  /** 请求阶段脚本可返回的本地构造响应（`response` 字段）。 */
  interface FluxaLocalResponse {
    status?: number;
    headers?: FluxaHeader[];
    body?: string;
    bodyBase64?: string;
    media?: FluxaMediaSpec;
  }

  /** 请求阶段脚本返回值（禁止在顶层直接返回 `media` 或 `status`）。 */
  interface FluxaRequestOutput {
    method?: string;
    url?: string;
    headers?: FluxaHeader[];
    body?: string;
    bodyBase64?: string;
    response?: FluxaLocalResponse;
    status?: never;
    media?: never;
  }

  /** 响应阶段脚本返回值（禁止返回请求专属字段 `method`、`url`、`response`）。 */
  interface FluxaResponseOutput {
    status?: number;
    headers?: FluxaHeader[];
    body?: string;
    bodyBase64?: string;
    media?: FluxaMediaSpec;
    method?: never;
    url?: never;
    response?: never;
  }

  type FluxaRequestHandler = (input: FluxaRequestInput) => FluxaRequestOutput;
  type FluxaResponseHandler = (input: FluxaResponseInput) => FluxaResponseOutput;

  /** `$fluxa.http` 外发请求统一按主配置路由，脚本不能指定出口。 */
  interface FluxaHttpRequestOptions {
    url: string;
    method?: "GET" | "POST" | "PUT" | "DELETE" | "PATCH" | "HEAD" | "OPTIONS" | string;
    headers?: Record<string, string> | readonly FluxaHeader[];
    body?: string;
    bodyBase64?: string;
    timeoutMs?: number;
    timeout?: number;
  }

  interface FluxaHttpShorthandOptions {
    headers?: Record<string, string> | readonly FluxaHeader[];
    body?: string;
    bodyBase64?: string;
    timeoutMs?: number;
    timeout?: number;
  }

  interface FluxaHttpResponse {
    readonly ok: boolean;
    readonly status: number;
    readonly headers: readonly FluxaHeader[];
    readonly body: string;
    readonly bodyBase64?: string;
    readonly error: string | null;
    readonly errorCode?: number;
  }

  interface FluxaHttpClient {
    request(options: FluxaHttpRequestOptions): FluxaHttpResponse;
    get(url: string | FluxaHttpRequestOptions, options?: FluxaHttpShorthandOptions): FluxaHttpResponse;
    post(url: string | FluxaHttpRequestOptions, options?: FluxaHttpShorthandOptions): FluxaHttpResponse;
    put(url: string | FluxaHttpRequestOptions, options?: FluxaHttpShorthandOptions): FluxaHttpResponse;
    delete(url: string | FluxaHttpRequestOptions, options?: FluxaHttpShorthandOptions): FluxaHttpResponse;
    patch(url: string | FluxaHttpRequestOptions, options?: FluxaHttpShorthandOptions): FluxaHttpResponse;
  }

  /** `$fluxa.storage` 带类型键的受控持久化存储。 */
  type FluxaStorageScalarKey =
    | { readonly type: "string"; readonly value: string }
    | { readonly type: "integer"; readonly value: number }
    | { readonly type: "float"; readonly value: number }
    | { readonly type: "boolean"; readonly value: boolean };

  type FluxaStorageKey =
    | FluxaStorageScalarKey
    | { readonly type: "array"; readonly value: readonly FluxaStorageScalarKey[] };

  interface FluxaStorageTable {
    read(key: FluxaStorageKey): string | null;
    write?(value: string, key: FluxaStorageKey): boolean;
    remove?(key: FluxaStorageKey): boolean;
    delete?(key: FluxaStorageKey): boolean;
    clear?(): boolean;
  }

  interface FluxaStorage extends FluxaStorageTable {
    table?(name: string): FluxaStorageTable;
  }

  /** `$fluxa.protobuf` 裸消息与 gRPC 帧编辑能力（与 Core `traffic/rewrite/protobuf.rs` 对齐）。 */
  type FluxaProtobufScalar =
    | { readonly varint: number }
    | { readonly fixed32: number }
    | { readonly fixed64: number }
    | { readonly text: string };

  type FluxaProtobufFilterMode = "remove-matching" | "keep-matching";

  interface FluxaProtobufEditOptions {
    readonly format: "message" | "grpc" | "grpc-stream";
    readonly encoding?: string;
    readonly "remove-fields"?: readonly number[];
    readonly "remove-paths"?: readonly (readonly number[])[];
    readonly "set-fields"?: readonly {
      readonly path: readonly number[];
      readonly value: FluxaProtobufScalar;
    }[];
    readonly "filter-messages"?: readonly {
      readonly path: readonly number[];
      readonly field: number;
      readonly equals: FluxaProtobufScalar;
      readonly mode: FluxaProtobufFilterMode;
    }[];
  }

  interface FluxaProtobufApi {
    edit(bytes: Uint8Array, options: FluxaProtobufEditOptions): Uint8Array;
    editBase64(bodyBase64: string, options: FluxaProtobufEditOptions): string;
  }

  interface FluxaReplaceApi {
    image(format?: FluxaImageFormat | "" | null): { readonly media: FluxaMediaSpec };
    video(format?: FluxaVideoFormat | "" | null): { readonly media: FluxaMediaSpec };
  }

  interface FluxaLogger {
    log(...args: unknown[]): void;
    debug(...args: unknown[]): void;
    info(...args: unknown[]): void;
    warn(...args: unknown[]): void;
    error(...args: unknown[]): void;
  }

  interface FluxaControlReader<T> {
    name(key: string): T | undefined;
  }

  interface FluxaGlobal {
    readonly args: Readonly<Record<string, string | boolean | readonly string[]>>;
    readonly input: FluxaControlReader<readonly string[]>;
    readonly select: FluxaControlReader<string>;
    readonly switch: FluxaControlReader<boolean>;
    readonly number: FluxaControlReader<number>;
    readonly multiselect: FluxaControlReader<readonly string[]>;
    readonly http: FluxaHttpClient;
    readonly protobuf: FluxaProtobufApi;
    readonly replace: FluxaReplaceApi;
    readonly log?: FluxaLogger;
    readonly storage?: FluxaStorage;
  }

  /** FLUXA Core 注入的只读全局对象。 */
  const $fluxa: FluxaGlobal;
}

export {};
