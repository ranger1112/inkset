export type MarkdownModule = {
  id: string;
  name: string;
  markdown: string;
  createdAt: string;
  updatedAt: string;
};

const STORAGE_KEY = "inkset:markdown-modules";
const MODULE_LIMIT = 100;

function isModule(value: unknown): value is MarkdownModule {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<MarkdownModule>;
  return (
    typeof item.id === "string" &&
    typeof item.name === "string" &&
    typeof item.markdown === "string" &&
    typeof item.createdAt === "string" &&
    typeof item.updatedAt === "string"
  );
}

/** 模块暂存本机；后续账号同步再走服务端，不把 localStorage 结构当协议。 */
export function listMarkdownModules(): MarkdownModule[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(isModule)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, MODULE_LIMIT);
  } catch {
    return [];
  }
}

function writeModules(modules: MarkdownModule[]) {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(modules.slice(0, MODULE_LIMIT)),
    );
    return true;
  } catch {
    return false;
  }
}

export function moduleNameFromMarkdown(markdown: string) {
  const line = markdown.split(/\r?\n/).map((item) => item.trim()).find(Boolean) ?? "";
  const name = line
    .replace(/^#{1,6}\s*/, "")
    .replace(/[*_`~>]/g, "")
    .trim();
  return (name || "未命名模块").slice(0, 60);
}

export function saveMarkdownModule(name: string, markdown: string) {
  const content = markdown.trim();
  if (!content) return null;
  const now = new Date().toISOString();
  const entry: MarkdownModule = {
    id: crypto.randomUUID(),
    name: name.trim().slice(0, 60) || moduleNameFromMarkdown(content),
    markdown: content,
    createdAt: now,
    updatedAt: now,
  };
  const next = [entry, ...listMarkdownModules()];
  return writeModules(next) ? entry : null;
}

export function deleteMarkdownModule(id: string) {
  return writeModules(listMarkdownModules().filter((module) => module.id !== id));
}
