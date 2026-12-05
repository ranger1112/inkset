import { ThemeEditor } from "@/components/ThemeEditor";

export default async function EditThemePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ThemeEditor mode="edit" themeId={id} />;
}
