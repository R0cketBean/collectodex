import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
mkdirSync('models', { recursive: true });
await Promise.all(['PP-OCRv6_tiny_det', 'PP-OCRv6_small_det', 'PP-OCRv6_tiny_rec', 'PP-OCRv6_small_rec', 'PP-OCRv5_mobile_det', 'PP-OCRv5_mobile_rec', 'latin_PP-OCRv5_mobile_rec'].flatMap((m) => ['onnx', 'yml'].map(async (f) => {
  if (existsSync(`models/${m}.${f}`)) return; const r = await fetch(`https://huggingface.co/PaddlePaddle/${m}_onnx/resolve/main/inference.${f}`); if (!r.ok) throw new Error(m + r.status); writeFileSync(`models/${m}.${f}`, Buffer.from(await r.arrayBuffer())); })));
