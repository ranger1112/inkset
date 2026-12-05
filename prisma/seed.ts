import { PrismaClient, Prisma } from "@prisma/client";
import { hashPassword } from "../src/lib/auth/password";
import { seedThemes } from "../src/lib/themes";
import { themeInputSchema } from "../src/lib/theme-schema";

const prisma = new PrismaClient();

/** Zod 4 的 z.email() 不接受无点域名，所以不能再用 admin@local */
const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? "admin@inkset.local";

async function resolveAdminPassword(): Promise<string | null> {
  const configured = process.env.ADMIN_PASSWORD?.trim();
  if (configured) return configured;

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "生产环境必须设置 ADMIN_PASSWORD（.env 或 CI secrets），否则种子管理员无法登录。",
    );
  }

  console.warn(
    "[seed] 未设置 ADMIN_PASSWORD：管理员会创建为无密码账号，无法登录后台。",
  );
  return null;
}

async function main() {
  const password = await resolveAdminPassword();
  const passwordHash = password ? await hashPassword(password) : null;

  const admin = await prisma.user.upsert({
    where: { email: ADMIN_EMAIL },
    update: {
      name: "官方",
      role: "admin",
      emailVerifiedAt: new Date(),
      handle: "official",
      // 重新 seed 会重置管理员密码，这是开发/CI 的预期行为
      ...(passwordHash ? { passwordHash } : {}),
    },
    create: {
      email: ADMIN_EMAIL,
      name: "官方",
      role: "admin",
      emailVerifiedAt: new Date(),
      handle: "official",
      passwordHash,
    },
  });

  if (password) {
    console.log(`管理员账号：${ADMIN_EMAIL}（密码来自 ADMIN_PASSWORD）`);
  }

  for (const raw of seedThemes) {
    const theme = themeInputSchema.parse(raw);

    const record = await prisma.theme.upsert({
      where: { slug: theme.slug },
      update: {
        name: theme.name,
        description: theme.description,
        platform: theme.platform,
        category: theme.category,
        tags: theme.tags,
        license: theme.license,
        price: theme.price,
        currency: theme.currency,
        version: theme.version,
        schemaVersion: theme.schemaVersion,
        tokens: theme.tokens as Prisma.InputJsonValue,
        ownerId: admin.id,
        ownerType: "official",
        status: "published",
        featured: true,
      },
      create: {
        slug: theme.slug,
        name: theme.name,
        description: theme.description,
        platform: theme.platform,
        category: theme.category,
        tags: theme.tags,
        license: theme.license,
        price: theme.price,
        currency: theme.currency,
        version: theme.version,
        schemaVersion: theme.schemaVersion,
        tokens: theme.tokens as Prisma.InputJsonValue,
        ownerId: admin.id,
        ownerType: "official",
        status: "published",
        featured: true,
      },
    });

    await prisma.themeVersion.upsert({
      where: { themeId_version: { themeId: record.id, version: theme.version } },
      update: { tokens: theme.tokens as Prisma.InputJsonValue },
      create: {
        themeId: record.id,
        version: theme.version,
        tokens: theme.tokens as Prisma.InputJsonValue,
        changelog: "Initial release",
      },
    });

    console.log(`seeded ${theme.slug}`);
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
