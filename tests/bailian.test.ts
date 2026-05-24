import { describe, expect, it } from "vitest";
import { extractFirstEmbedding } from "@/lib/server/bailian";

describe("bailian response parsing", () => {
  it("extracts the first embedding from the DashScope response", () => {
    const vector = Array.from({ length: 1024 }, (_, index) => index / 1024);

    expect(extractFirstEmbedding({ output: { embeddings: [{ embedding: vector }] } })).toEqual(
      vector,
    );
  });

  it("rejects responses without embeddings", () => {
    expect(() => extractFirstEmbedding({ output: { embeddings: [] } })).toThrow(
      "阿里百炼 API 响应中没有 embedding。",
    );
  });
});
