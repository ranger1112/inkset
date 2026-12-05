import { requireAdmin, type GuardResult } from "./auth/guard";
import { requireJsonContentType, sameOriginError } from "./auth/csrf";

export { requireAdmin };
export type { GuardResult };

/**
 * 后台鉴权入口。
 *
 * 旧版本用共享的 ADMIN_TOKEN 请求头，现已整体换成角色登录
 * （role === "admin"）。保留这个薄封装是为了让所有 admin 路由的
 * 调用形态保持一致，内部行为见 auth/guard.ts。
 *
 * 注意：布局里的守卫只是入口引导，Next 16 的布局在客户端导航时
 * 不会重渲染，所以每个 /api/admin/* 路由都必须自己调用它。
 */
export async function adminGuard(): Promise<GuardResult> {
  return requireAdmin();
}

/**
 * 后台写接口的统一前置检查：同源 + JSON Content-Type + 管理员身份。
 *
 * 顺序有意为之：
 * 1. 同源与类型检查先做——它们不查库，能在被刷时省掉一次数据库往返
 * 2. 再做身份校验
 *
 * SameSite=Lax 已经挡住浏览器跨站表单，同源校验是纵深防御；
 * import-article 还会触发对外抓取，更需要这层。
 */
export async function adminWriteGuard(req: Request): Promise<GuardResult> {
  const originError = sameOriginError(req.headers);
  if (originError) {
    return { ok: false, response: originError };
  }

  const contentTypeError = requireJsonContentType(req.headers);
  if (contentTypeError) {
    return { ok: false, response: contentTypeError };
  }

  return requireAdmin();
}
