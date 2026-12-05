import { redirect } from "next/navigation";
import { SLUG_REGEX } from "@/lib/theme-schema";

export const dynamic = "force-dynamic";

/**
 * 旧的通用排版页已被「从主题出发」的 /typeset/[slug] 取代。
 *
 * 保留这个路由只为了不让旧链接 404：
 * - 带 `?theme=<slug>`（或 `?slug=`）→ 跳到对应主题的排版页
 * - 否则回画廊让用户先选主题
 *
 * 本地草稿的 key（inkset:studio-markdown）不变，新版继续沿用。
 */
export default async function StudioRedirectPage({
  searchParams,
}: {
  searchParams: Promise<{ theme?: string; slug?: string }>;
}) {
  const params = await searchParams;
  const slug = (params.theme ?? params.slug ?? "").trim();

  if (slug && SLUG_REGEX.test(slug) && slug.length >= 2) {
    redirect(`/typeset/${slug}`);
  }

  redirect("/");
}
