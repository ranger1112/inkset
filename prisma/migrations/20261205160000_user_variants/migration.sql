-- CreateTable
CREATE TABLE "UserVariant" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "baseSlug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tokens" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserVariant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UserVariant_userId_updatedAt_idx" ON "UserVariant"("userId", "updatedAt");

-- AddForeignKey
ALTER TABLE "UserVariant" ADD CONSTRAINT "UserVariant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

