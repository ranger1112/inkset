import { NextResponse } from "next/server";

export function adminGuard(req: Request) {
  const configured = process.env.ADMIN_TOKEN;
  if (!configured) {
    return NextResponse.json(
      { error: "ADMIN_TOKEN 未配置，写接口已关闭" },
      { status: 503 },
    );
  }
  if (req.headers.get("x-admin-token") !== configured) {
    return NextResponse.json({ error: "未授权" }, { status: 401 });
  }
  return null;
}
