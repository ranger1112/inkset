"use client";

import { useEffect, useMemo, useState } from "react";
import { loadLocalImage, type LocalImage } from "@/lib/local-images";

type PreviewImage = LocalImage & { url: string };

// 只识别 renderMarkdown 输出的图片元素，代码示例里的 Markdown 不会触发本机读取。
const imageTag = /<img data-inkset-image="([a-f0-9-]+)"/g;

export function useArticleImages(html: string) {
  const key = useMemo(() => {
    const ids = Array.from(html.matchAll(imageTag), (match) => match[1]);
    return [...new Set(ids)].join(",");
  }, [html]);
  const [loaded, setLoaded] = useState({ key: "", images: [] as PreviewImage[] });

  useEffect(() => {
    let cancelled = false;
    const ids = key ? key.split(",") : [];
    const images: PreviewImage[] = [];
    Promise.all(ids.map((id) => loadLocalImage(id).catch(() => null))).then((results) => {
      if (cancelled) return;
      for (const image of results) {
        if (image) images.push({ ...image, url: URL.createObjectURL(image.blob) });
      }
      setLoaded({ key, images });
    });
    return () => {
      cancelled = true;
      for (const image of images) URL.revokeObjectURL(image.url);
    };
  }, [key]);

  return useMemo(() => {
    const loading = Boolean(key && loaded.key !== key);
    const images = loaded.key === key ? loaded.images : [];
    const urls = new Map(images.map((image) => [image.id, image.url]));
    const missing = key && !loading ? key.split(",").length - images.length : 0;
    const preview = html.replace(imageTag, (tag, id: string) => {
      const url = urls.get(id);
      return url ? `${tag} src="${url}"` : tag;
    });
    return { preview, images, loading, missing };
  }, [html, key, loaded]);
}
