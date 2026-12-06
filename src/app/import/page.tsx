import { redirect } from "next/navigation";
import { ImportClient } from "@/components/import/ImportClient";
import { getSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "从文章提取风格 · Inkset",
  description: "粘贴公众号文章链接，自动识别它的字体、配色与间距，生成一套可编辑的排版主题。",
};

export default async function ImportPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/import");

  return <ImportClient role={session.user.role} />;
}
