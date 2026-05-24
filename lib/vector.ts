export function assertEmbedding(vector: unknown, expectedDimension = 1024): number[] {
  if (!Array.isArray(vector)) {
    throw new Error("Embedding response is not an array.");
  }

  const numbers = vector.map((value) => {
    if (typeof value !== "number" || Number.isNaN(value)) {
      throw new Error("Embedding response contains a non-numeric value.");
    }
    return value;
  });

  if (numbers.length !== expectedDimension) {
    throw new Error(
      `Embedding dimension mismatch: expected ${expectedDimension}, received ${numbers.length}.`,
    );
  }

  return numbers;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) {
    return 0;
  }

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  if (normA === 0 || normB === 0) {
    return 0;
  }

  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}
