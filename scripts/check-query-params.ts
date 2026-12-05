import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  buildPublishedThemeOrderBy,
  buildPublishedThemeWhere,
  parsePageParam,
  parsePageSizeParam,
} from "../src/lib/theme-query-params";

let failures = 0;

function check(name: string, ok: boolean) {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failures += 1;
}

check("page 缺省为 1", parsePageParam(null) === 1);
check("page 空串为 1", parsePageParam("") === 1);
check("page 0 回落到 1", parsePageParam("0") === 1);
check("page 负数回落到 1", parsePageParam("-3") === 1);
check("page 非数字回落到 1", parsePageParam("abc") === 1);
check("page 小数为 2", parsePageParam("2.9") === 2);
check("page 数字类型可用", parsePageParam(3) === 3);

check("pageSize 缺省", parsePageSizeParam(null) === DEFAULT_PAGE_SIZE);
check("pageSize 0 回落到默认", parsePageSizeParam("0") === DEFAULT_PAGE_SIZE);
check("pageSize 超过上限被 clamp", parsePageSizeParam("500") === MAX_PAGE_SIZE);
check("pageSize 正常值保留", parsePageSizeParam("10") === 10);

const where = buildPublishedThemeWhere({ q: "极简", tag: "长文" });
check("where 只查已发布", where.status === "published");
check("q 进入 OR 查询", JSON.stringify(where.OR).includes('"contains":"极简"'));
check("q 大小写不敏感", JSON.stringify(where.OR).includes('"mode":"insensitive"'));
check("tag 使用 has", JSON.stringify(where.tags) === '{"has":"长文"}');

const trimmed = buildPublishedThemeWhere({ q: "  极简  ", tag: "  " });
check("q 去空格", JSON.stringify(trimmed.OR).includes('"contains":"极简"'));
check("空白 tag 被忽略", trimmed.tags === undefined);
check(
  "空参数只保留 published",
  JSON.stringify(buildPublishedThemeWhere({})) === '{"status":"published"}',
);

const newOrder = JSON.stringify(buildPublishedThemeOrderBy("new"));
check("默认按创建时间倒序", newOrder === '[{"createdAt":"desc"},{"id":"desc"}]');
check(
  "下载排序带 id tiebreaker",
  JSON.stringify(buildPublishedThemeOrderBy("downloads")) ===
    '[{"downloads":"desc"},{"id":"desc"}]',
);
check(
  "收藏排序带 id tiebreaker",
  JSON.stringify(buildPublishedThemeOrderBy("favorites")) ===
    '[{"favorites":"desc"},{"id":"desc"}]',
);
check(
  "非法 sort 回落到最新",
  JSON.stringify(buildPublishedThemeOrderBy("evil")) === newOrder,
);

if (failures > 0) {
  console.error(`${failures} 项失败`);
  process.exit(1);
}
console.log("全部通过");
