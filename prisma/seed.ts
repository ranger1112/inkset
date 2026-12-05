import { PrismaClient, Prisma } from "@prisma/client";
import { seedThemes } from "../src/lib/themes";
import { themeInputSchema } from "../src/lib/theme-schema";

const prisma = new PrismaClient();

async function main() {
  const admin = await prisma.user.upsert({
    where: { email: "admin@local" },
    update: { name: "官方", role: "admin" },
    create: { email: "admin@local", name: "官方", role: "admin" },
  });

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
