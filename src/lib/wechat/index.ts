import type { WeChatConfig } from "./config";
import { mockWeChatProvider } from "./mock";
import { createRealWeChatProvider } from "./real";
import type { WeChatProvider } from "./types";

export function getWeChatProvider(config: WeChatConfig): WeChatProvider {
  return config.mock
    ? mockWeChatProvider
    : createRealWeChatProvider(config.appId, config.appSecret);
}
