-- CreateTable
CREATE TABLE "WeChatDraftSync" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "draftId" TEXT NOT NULL,
    "appId" TEXT NOT NULL,
    "accountName" TEXT NOT NULL,
    "mediaId" TEXT,
    "coverMediaId" TEXT,
    "title" TEXT NOT NULL DEFAULT '',
    "author" TEXT NOT NULL DEFAULT '',
    "digest" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'idle',
    "submittedDigest" TEXT,
    "remoteDigest" TEXT,
    "error" TEXT,
    "lastSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WeChatDraftSync_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeChatAsset" (
    "id" TEXT NOT NULL,
    "appId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "remoteId" TEXT NOT NULL,
    "url" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WeChatAsset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WeChatDraftSync_userId_updatedAt_idx" ON "WeChatDraftSync"("userId", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "WeChatDraftSync_draftId_appId_key" ON "WeChatDraftSync"("draftId", "appId");

-- CreateIndex
CREATE UNIQUE INDEX "WeChatAsset_appId_kind_digest_key" ON "WeChatAsset"("appId", "kind", "digest");

-- AddForeignKey
ALTER TABLE "WeChatDraftSync" ADD CONSTRAINT "WeChatDraftSync_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeChatDraftSync" ADD CONSTRAINT "WeChatDraftSync_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "ArticleDraft"("id") ON DELETE CASCADE ON UPDATE CASCADE;
