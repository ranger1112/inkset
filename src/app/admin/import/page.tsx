import { redirect } from "next/navigation";

/** 文章导入已对所有登录用户开放，路径从 /admin/import 挪到 /import */
export default function AdminImportRedirect() {
  redirect("/import");
}
