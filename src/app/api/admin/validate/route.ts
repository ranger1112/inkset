import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/admin";
import { MAX_THEME_JSON_BYTES, readJsonObjectBody } from "@/lib/http";
import { formatZodError, themeInputSchema } from "@/lib/theme-schema";

export async function POST(req: Request) {
  const guard = await adminGuard();
  if (guard) return guard;

  const bodyResult = await readJsonObjectBody(req, MAX_THEME_JSON_BYTES);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = themeInputSchema.safeParse(bodyResult.value);
  if (!parsed.success) {
    return NextResponse.json({
      ok: false,
      error: "主题数据不合法",
      details: formatZodError(parsed.error),
    });
  }

  return NextResponse.json({ ok: true });
}
