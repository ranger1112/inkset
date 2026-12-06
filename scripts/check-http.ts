import { readStreamWithLimit } from "../src/lib/body-limit";

let failures = 0;

function check(name: string, ok: boolean) {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failures += 1;
}

const encoder = new TextEncoder();

function streamOf(...chunks: string[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

async function main() {
  const empty = await readStreamWithLimit(null, 10);
  check("没有 body 返回空数组", empty !== null && empty.byteLength === 0);

  const exact = await readStreamWithLimit(streamOf("1234567890"), 10);
  check("正好等于上限允许", exact !== null && exact.byteLength === 10);

  const over = await readStreamWithLimit(streamOf("123456", "789012"), 10);
  check("多字节跨 chunk 超限返回 null", over === null);

  let cancelled = false;
  const oversized = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode("123456"));
      controller.enqueue(encoder.encode("789012"));
    },
    cancel() {
      cancelled = true;
    },
  });

  const rejected = await readStreamWithLimit(oversized, 10);
  check("超限时返回 null", rejected === null);
  check("超限时取消底层流", cancelled);

  const unicode = await readStreamWithLimit(streamOf("你好"), 10);
  check(
    "UTF-8 字节计数正确",
    unicode !== null && new TextDecoder().decode(unicode) === "你好",
  );

  if (failures > 0) {
    console.error(`${failures} 项失败`);
    process.exit(1);
  }
  console.log("全部通过");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
