import { describe, expect, it } from "vitest";
import { assertEmbedding, cosineSimilarity } from "@/lib/vector";

describe("vector utilities", () => {
  it("sorts exact matches above unrelated vectors", () => {
    const query = [1, 0, 0];
    const exact = [1, 0, 0];
    const unrelated = [0, 1, 0];

    expect(cosineSimilarity(query, exact)).toBeCloseTo(1);
    expect(cosineSimilarity(query, unrelated)).toBeCloseTo(0);
  });

  it("rejects embedding dimension mismatches", () => {
    expect(() => assertEmbedding([1, 2, 3], 1024)).toThrow("dimension mismatch");
  });
});
