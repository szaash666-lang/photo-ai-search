import { describe, expect, it } from "vitest";
import { hashBuffer, validateImageFile } from "@/lib/server/files";

describe("file helpers", () => {
  it("creates stable sha256 hashes for duplicate detection", () => {
    const first = hashBuffer(Buffer.from("same-photo"));
    const second = hashBuffer(Buffer.from("same-photo"));

    expect(first).toEqual(second);
    expect(first).toHaveLength(64);
  });

  it("rejects unsupported file types", () => {
    const file = new File(["hello"], "note.txt", { type: "text/plain" });

    expect(() => validateImageFile(file)).toThrow("仅支持");
  });
});
