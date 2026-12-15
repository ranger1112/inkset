export type LocalImage = { id: string; name: string; blob: Blob };

export const IMAGE_ACCEPT = "image/png,image/jpeg,image/gif,image/webp";
const MB = 1024 * 1024;
const STORE = "images";

async function withImageStore(
  mode: "readonly" | "readwrite",
  run: (store: IDBObjectStore) => void,
) {
  try {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("inkset:local-images", 1);
      open.onupgradeneeded = () => open.result.createObjectStore(STORE, { keyPath: "id" });
      open.onerror = () => reject(open.error);
      open.onsuccess = () => resolve(open.result);
    });
    try {
      const transaction = db.transaction(STORE, mode);
      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error);
        try {
          run(transaction.objectStore(STORE));
        } catch {
          // 同步异常也要回滚已排队的写入。
          transaction.abort();
        }
      });
    } finally {
      db.close();
    }
  } catch {
    throw new Error(mode === "readwrite"
      ? "图片保存失败，请检查浏览器的存储权限和剩余空间。"
      : "无法读取本机图片，请检查浏览器的存储权限。");
  }
}

function imageType(header: string) {
  if (header.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
  if (header.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (header.startsWith("GIF87a") || header.startsWith("GIF89a")) return "image/gif";
  if (header.startsWith("RIFF") && header.slice(8) === "WEBP") return "image/webp";
  return null;
}

async function readImage(file: File): Promise<LocalImage> {
  const name = file.name || "图片";
  if (file.size > 10 * MB) throw new Error(`「${name}」超过 10 MB，请压缩后重试。`);
  const header = await file.slice(0, 12).arrayBuffer().catch(() => null);
  if (!header) throw new Error(`无法读取「${name}」，请重新选择图片。`);
  const type = imageType(String.fromCharCode(...new Uint8Array(header)));
  if (!type) throw new Error(`「${name}」格式不支持，请选择 PNG、JPEG、GIF 或 WebP 图片。`);

  const blob = file.slice(0, file.size, type);
  const bitmap = await createImageBitmap(blob).catch(() => null);
  if (!bitmap) throw new Error(`无法解码「${name}」，请检查图片是否完整。`);
  const pixels = bitmap.width * bitmap.height;
  bitmap.close();
  if (pixels > 24_000_000) throw new Error(`「${name}」超过 2400 万像素，请缩小后重试。`);
  return { id: crypto.randomUUID(), name, blob };
}

export async function saveLocalImages(files: File[]): Promise<LocalImage[]> {
  if (!files.length) return [];
  const total = files.reduce((sum, file) => sum + file.size, 0);
  if (total > 30 * MB) throw new Error("单次插入图片总量超过 30 MB，请分批插入。");
  const images: LocalImage[] = [];
  // 逐张解码，避免同时持有多张大图的像素数据。
  for (const file of files) images.push(await readImage(file));
  await withImageStore("readwrite", (store) => {
    for (const image of images) store.add(image);
  });
  return images;
}

export async function loadLocalImage(id: string): Promise<LocalImage | null> {
  let image: LocalImage | null = null;
  await withImageStore("readonly", (store) => {
    const request = store.get(id);
    request.onsuccess = () => { image = request.result ?? null; };
  });
  return image;
}

export function imageDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reader.onabort = () => reject(new Error("图片读取失败，请重新插入。"));
    reader.readAsDataURL(blob);
  });
}

async function toPng(blob: Blob) {
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  try {
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("无法转换图片。");
    context.drawImage(bitmap, 0, 0);
  } finally {
    bitmap.close();
  }
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((png) => png ? resolve(png) : reject(new Error("无法转换图片。")), "image/png");
  });
}

/**
 * 公众号正文图要求单张小于 1 MB。PNG/JPEG 小图直接传；
 * 其他情况用 canvas 缩到 1600px 内并转 JPEG，保持可读且不依赖新包。
 */
export async function compressForWeChat(blob: Blob): Promise<{ dataUrl: string; name: string }> {
  if (blob.size <= MB && (blob.type === "image/png" || blob.type === "image/jpeg")) {
    return { dataUrl: await imageDataUrl(blob), name: "image" };
  }
  if (blob.type === "image/gif" && blob.size > MB) {
    throw new Error("GIF 动图超过 1 MB，请先换成静态图再同步。");
  }
  const bitmap = await createImageBitmap(blob).catch(() => null);
  if (!bitmap) throw new Error("图片无法解码，请换一张图片。");
  let scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  let quality = 0.88;
  try {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("图片压缩失败。");
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const out = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", quality),
      );
      if (out && out.size <= MB) return { dataUrl: await imageDataUrl(out), name: "image" };
      scale *= 0.82;
      quality = Math.max(0.5, quality - 0.08);
    }
  } finally {
    bitmap.close();
  }
  throw new Error("图片压缩后仍超过 1 MB，请先手动缩小。");
}

export async function copyLocalImage(blob: Blob): Promise<void> {
  try {
    // 把转换交给 ClipboardItem 等待，在用户点击的同一轮事件中调用 write。
    await navigator.clipboard.write([new ClipboardItem({
      "image/png": blob.type === "image/png" ? blob : toPng(blob),
    })]);
  } catch {
    throw new Error("复制图片失败，请下载原图后在公众号后台插入。");
  }
}
