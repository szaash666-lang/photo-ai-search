import type { GeneratedPhotoTags } from "../types";
import { BAILIAN_EMBEDDING_MODEL, BAILIAN_VISION_MODEL, EMBEDDING_DIMENSION } from "./config";
import { assertEmbedding } from "../vector";

type BailianContent = {
  text?: string;
  image?: string;
};

type BailianEmbedResponse = {
  output?: {
    embeddings?: Array<{
      embedding?: unknown;
    }>;
  };
  code?: string;
  message?: string;
};

type BailianChatResponse = {
  choices?: Array<{
    message?: {
      content?: string | Array<{ type?: string; text?: string }>;
    };
  }>;
  error?: {
    message?: string;
  };
};

const BAILIAN_EMBED_URL =
  "https://dashscope.aliyuncs.com/api/v1/services/embeddings/multimodal-embedding/multimodal-embedding";
const BAILIAN_CHAT_URL =
  "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions";

export async function embedText(text: string): Promise<number[]> {
  const trimmed = text.trim();

  if (!trimmed) {
    throw new Error("请输入检索文字。");
  }

  return requestEmbedding([{ text: trimmed }]);
}

export async function embedImageDataUrl(dataUrl: string): Promise<number[]> {
  return requestEmbedding([{ image: dataUrl }]);
}

export async function embedImageDocumentDataUrl(dataUrl: string): Promise<number[]> {
  return embedImageDataUrl(dataUrl);
}

export async function generatePhotoTagsFromImage(dataUrl: string): Promise<GeneratedPhotoTags> {
  const json = await requestVisionJson(dataUrl, [
    "请根据图片内容生成适合照片管理的中文标签。",
    "要求输出严格 JSON，不要输出 markdown。",
    'JSON 结构为 {"tags":["标签1"],"titleSuggestion":"建议标题","descriptionSuggestion":"一句话描述"}。',
    "tags 返回 5 到 12 个短标签，避免空泛词，避免重复。",
    "titleSuggestion 不超过 24 个字，descriptionSuggestion 不超过 60 个字。",
  ].join(""));

  const tags = sanitizeTags(json.tags);
  return {
    tags,
    titleSuggestion:
      typeof json.titleSuggestion === "string" ? json.titleSuggestion.trim().slice(0, 24) : undefined,
    descriptionSuggestion:
      typeof json.descriptionSuggestion === "string"
        ? json.descriptionSuggestion.trim().slice(0, 60)
        : undefined,
  };
}

async function requestEmbedding(contents: BailianContent[]): Promise<number[]> {
  const apiKey = process.env.DASHSCOPE_API_KEY;

  if (!apiKey) {
    throw new Error("缺少 DASHSCOPE_API_KEY，请先在 .env.local 中配置阿里百炼 API key。");
  }

  const response = await fetch(BAILIAN_EMBED_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: BAILIAN_EMBEDDING_MODEL,
      input: {
        contents,
      },
      parameters: {
        dimension: EMBEDDING_DIMENSION,
      },
    }),
  });

  const bodyText = await response.text();
  const json = parseJson(bodyText);

  if (!response.ok) {
    const code = json && typeof json.code === "string" ? `${json.code}: ` : "";
    const message =
      json && typeof json.message === "string"
        ? json.message
        : bodyText || `DashScope API returned ${response.status}.`;
    throw new Error(`阿里百炼向量化失败：${code}${message}`);
  }

  if (!json) {
    throw new Error("阿里百炼 API 返回了空响应。");
  }

  return extractFirstEmbedding(json);
}

export function extractFirstEmbedding(json: BailianEmbedResponse): number[] {
  const first = json.output?.embeddings?.[0]?.embedding;

  if (!first) {
    throw new Error("阿里百炼 API 响应中没有 embedding。");
  }

  return assertEmbedding(first, EMBEDDING_DIMENSION);
}

function parseJson(text: string): BailianEmbedResponse | undefined {
  if (!text) {
    return undefined;
  }

  try {
    return JSON.parse(text) as BailianEmbedResponse;
  } catch {
    return undefined;
  }
}

async function requestVisionJson(
  dataUrl: string,
  prompt: string,
): Promise<Record<string, unknown>> {
  const apiKey = process.env.DASHSCOPE_API_KEY;

  if (!apiKey) {
    throw new Error("缺少 DASHSCOPE_API_KEY，请先在 .env.local 中配置阿里百炼 API key。");
  }

  const response = await fetch(BAILIAN_CHAT_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: BAILIAN_VISION_MODEL,
      messages: [
        {
          role: "system",
          content: "你是照片管理助手，只返回严格 JSON。",
        },
        {
          role: "user",
          content: [
            {
              type: "image_url",
              image_url: {
                url: dataUrl,
              },
            },
            {
              type: "text",
              text: prompt,
            },
          ],
        },
      ],
      temperature: 0.2,
    }),
  });

  const bodyText = await response.text();
  const json = parseChatJson(bodyText);

  if (!response.ok) {
    const message =
      json?.error?.message ||
      bodyText ||
      `DashScope chat API returned ${response.status}.`;
    throw new Error(`阿里百炼自动标签失败：${message}`);
  }

  const content = extractChatContent(json);
  const parsed = parseLooseJson(content);

  if (!parsed || Array.isArray(parsed)) {
    throw new Error("自动标签响应格式无效。");
  }

  return parsed;
}

function parseChatJson(text: string): BailianChatResponse | undefined {
  if (!text) {
    return undefined;
  }

  try {
    return JSON.parse(text) as BailianChatResponse;
  } catch {
    return undefined;
  }
}

function extractChatContent(json: BailianChatResponse | undefined): string {
  const content = json?.choices?.[0]?.message?.content;

  if (typeof content === "string") {
    return content;
  }

  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part.text === "string" ? part.text : ""))
      .join("")
      .trim();
  }

  throw new Error("自动标签响应为空。");
}

function parseLooseJson(text: string): Record<string, unknown> | undefined {
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) {
      return undefined;
    }
    try {
      return JSON.parse(match[0]) as Record<string, unknown>;
    } catch {
      return undefined;
    }
  }
}

function sanitizeTags(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return Array.from(
    new Set(
      value
        .map((item) => (typeof item === "string" ? item.trim() : ""))
        .filter((item) => item.length > 0 && item.length <= 20),
    ),
  ).slice(0, 12);
}
