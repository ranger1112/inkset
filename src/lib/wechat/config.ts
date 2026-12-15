export type WeChatConfig = {
  mock: boolean;
  configured: boolean;
  appId: string;
  appSecret: string;
  accountName: string;
  authorizedUserId: string;
  enabled: boolean;
  reason: string;
};

/**
 * 公众号凭证只在服务端读取。浏览器只能看到账号名、是否可用和脱敏原因。
 * 首版按「一个自有公众号 + 一个授权 Inkset 账号」设计；多账号走后续开放平台授权。
 */
export function getWeChatConfig(): WeChatConfig {
  const mock = process.env.WECHAT_MOCK === "1";
  const appId = process.env.WECHAT_APP_ID?.trim() ?? "";
  const appSecret = process.env.WECHAT_APP_SECRET?.trim() ?? "";
  const accountName = process.env.WECHAT_ACCOUNT_NAME?.trim() || "微信公众号";
  const authorizedUserId = process.env.WECHAT_USER_ID?.trim() ?? "";
  const configured = mock || Boolean(appId && appSecret);
  const enabled = configured && (mock || Boolean(authorizedUserId));
  const reason = !configured
    ? "部署端未配置公众号 AppID / AppSecret"
    : !mock && !authorizedUserId
      ? "部署端未指定获授权的 Inkset 账号"
      : "";
  return { mock, configured, appId: mock ? "wx-mock-app" : appId, appSecret, accountName, authorizedUserId, enabled, reason };
}

export function canUseWeChat(config: WeChatConfig, userId: string) {
  return config.enabled && (config.mock || config.authorizedUserId === userId);
}

export function publicWeChatConfig(config: WeChatConfig, userId: string) {
  const allowed = canUseWeChat(config, userId);
  return {
    enabled: allowed,
    mock: config.mock,
    accountName: allowed ? config.accountName : "",
    reason: allowed
      ? ""
      : !config.configured
        ? config.reason
        : "当前账号没有这个公众号的同步权限",
  };
}
