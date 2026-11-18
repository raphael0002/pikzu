// Pikzu ML sidecar. Local models only (downloaded once to ./models): no listing data leaves
// the machine.
//   POST /embed/text   { texts: string[] }          -> { vectors: number[][] }   MiniLM sentences, 384-d
//   POST /embed/image  { url } | { base64 }         -> { vector: number[] }      CLIP image, 512-d
//   POST /transcribe   { url }  (video or audio)    -> { text }                  Whisper (multilingual)
//   POST /ocr          { url }  (image)             -> { text }                  Tesseract (English)
// Text search uses a sentence model (meaning of words); photo search compares CLIP image vectors
// (what things look like).
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import {
  AutoProcessor,
  CLIPVisionModelWithProjection,
  RawImage,
  env,
  pipeline,
} from '@huggingface/transformers';
import { createWorker } from 'tesseract.js';

env.cacheDir = fileURLToPath(new URL('./models/', import.meta.url));

const CLIP = 'Xenova/clip-vit-base-patch32';
const SENTENCES = 'Xenova/all-MiniLM-L6-v2';
const WHISPER = 'Xenova/whisper-tiny';
const FFMPEG = process.env.FFMPEG_PATH ?? 'ffmpeg';
const MAX_BODY = 12 * 1024 * 1024;

// Models load lazily, once.
const once = (f) => {
  let p;
  return () => (p ??= f());
};
const sentences = once(() => pipeline('feature-extraction', SENTENCES, { dtype: 'fp32' }));
const clipVision = once(async () => ({
  processor: await AutoProcessor.from_pretrained(CLIP),
  model: await CLIPVisionModelWithProjection.from_pretrained(CLIP, { dtype: 'fp32' }),
}));
const whisper = once(() => pipeline('automatic-speech-recognition', WHISPER, { dtype: 'q8' }));
const ocr = once(() => createWorker('eng'));

/** L2-normalised plain array (cosine similarity = dot product, what pgvector's <=> expects). */
function normalise(data) {
  let sum = 0;
  for (const v of data) sum += v * v;
  const n = Math.sqrt(sum) || 1;
  return Array.from(data, (v) => v / n);
}

export async function embedTexts(texts) {
  const extract = await sentences();
  const out = await extract(texts, { pooling: 'mean', normalize: true });
  const dim = out.dims[1];
  return texts.map((_, i) => Array.from(out.data.slice(i * dim, (i + 1) * dim)));
}

export async function embedImage(image) {
  const { processor, model } = await clipVision();
  const { image_embeds } = await model(await processor(image));
  return normalise(image_embeds.data);
}

/** Decodes any audio/video URL to 16 kHz mono float32 PCM with ffmpeg (what Whisper takes). */
function decodeAudio(url) {
  return new Promise((resolve, reject) => {
    const ff = spawn(FFMPEG, [
      '-v',
      'error',
      '-i',
      url,
      '-t',
      '300',
      '-vn',
      '-ac',
      '1',
      '-ar',
      '16000',
      '-f',
      'f32le',
      'pipe:1',
    ]);
    const chunks = [];
    ff.stdout.on('data', (c) => chunks.push(c));
    ff.on('error', reject);
    ff.on('close', (code) => {
      if (code !== 0) return reject(new Error(`ffmpeg exited ${code}`));
      const buf = Buffer.concat(chunks);
      const copy = new Uint8Array(buf.length - (buf.length % 4));
      copy.set(buf.subarray(0, copy.length));
      resolve(new Float32Array(copy.buffer));
    });
  });
}

export async function transcribe(url) {
  const audio = await decodeAudio(url);
  if (audio.length < 16_000) return '';
  const asr = await whisper();
  const out = await asr(audio, { chunk_length_s: 30, stride_length_s: 5 });
  // Whisper writes tags like "(music)" or "[speaks foreign language]" for non-speech: drop them.
  return String(out.text ?? '')
    .replace(/[([][^)\]]*[)\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function readText(url) {
  const worker = await ocr();
  const { data } = await worker.recognize(url);
  // Keep words of 2+ letters or digits read with decent confidence: labels, brands, model numbers.
  return (data.words ?? [])
    .filter((w) => w.confidence >= 70 && /[\p{L}\p{N}]{2,}/u.test(w.text))
    .map((w) => w.text)
    .join(' ');
}

const routes = {
  '/embed/text': async (b) => ({ vectors: await embedTexts(b.texts) }),
  '/embed/image': async (b) => ({
    vector: await embedImage(
      b.base64
        ? await RawImage.fromBlob(new Blob([Buffer.from(b.base64, 'base64')]))
        : await RawImage.read(b.url),
    ),
  }),
  '/transcribe': async (b) => ({ text: await transcribe(b.url) }),
  '/ocr': async (b) => ({ text: await readText(b.url) }),
};

export function start(port = Number(process.env.PORT ?? 4100)) {
  const server = createServer((req, res) => {
    const reply = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.method === 'GET' && req.url === '/health') return reply(200, { ok: true });
    const route = routes[req.url ?? ''];
    if (req.method !== 'POST' || !route) return reply(404, { error: 'not found' });
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) req.destroy();
      else chunks.push(c);
    });
    req.on('end', async () => {
      try {
        reply(200, await route(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')));
      } catch (e) {
        reply(500, { error: String(e?.message ?? e) });
      }
    });
  });
  // Loopback by default: the API calls it on the same machine or private network.
  return server.listen(port, process.env.HOST ?? '127.0.0.1');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  start();
  console.log(`pikzu-ml on :${process.env.PORT ?? 4100}`);
}
