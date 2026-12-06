-- 共享限流状态：多实例部署时所有实例读写同一份计数
CREATE TABLE "RateLimitEntry" (
    "namespace" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "windowStart" BIGINT NOT NULL,
    "lockedUntil" BIGINT NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RateLimitEntry_pkey" PRIMARY KEY ("namespace", "key")
);

-- 定期清理过期行时按 updatedAt 扫描
CREATE INDEX "RateLimitEntry_updatedAt_idx" ON "RateLimitEntry"("updatedAt");

-- 画廊按「状态 + 收藏数」排序
CREATE INDEX "Theme_status_favorites_idx" ON "Theme"("status", "favorites" DESC);

-- 标签筛选（tags @> ARRAY[...]）走 GIN
CREATE INDEX "Theme_tags_gin_idx" ON "Theme" USING GIN ("tags");

-- 搜索是 ILIKE '%q%'，B-tree 帮不上忙；pg_trgm 的 GIN 索引可以
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX "Theme_name_trgm_idx" ON "Theme" USING GIN ("name" gin_trgm_ops);
CREATE INDEX "Theme_description_trgm_idx" ON "Theme" USING GIN ("description" gin_trgm_ops);

-- 下载功能已下线，索引不再需要（列保留，避免破坏历史数据）
DROP INDEX IF EXISTS "Theme_downloads_idx";
