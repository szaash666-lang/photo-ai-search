import { NextResponse } from "next/server";

export function jsonError(error: unknown, status = 400) {
  const message = error instanceof Error ? error.message : "请求处理失败。";

  return NextResponse.json(
    {
      error: message,
    },
    { status },
  );
}
