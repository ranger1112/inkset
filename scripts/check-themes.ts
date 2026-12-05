import { seedThemes } from "../src/lib/themes";
import { themeInputSchema } from "../src/lib/theme-schema";

let failures = 0;

for (const theme of seedThemes) {
  const result = themeInputSchema.safeParse(theme);
  if (result.success) {
    console.log(theme.slug, "OK");
  } else {
    failures += 1;
    console.log(theme.slug, "INVALID");
    for (const issue of result.error.issues) {
      console.log(" -", issue.path.join("."), issue.message);
    }
  }
}

if (failures > 0) {
  console.error(`${failures} 个主题校验失败`);
  process.exit(1);
}
