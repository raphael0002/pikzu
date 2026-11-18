import { createHmac } from 'node:crypto';
/**
 * Pure rules for the clip pipeline: what a valid proof clip is and how renditions are
 * encoded. Kept free of I/O so they are cheap to test exhaustively.
 */

export interface ClipProbe {
  durationSec: number;
  /** Display width/height after applying rotation metadata. */
  width: number;
  height: number;
  videoCodec: string;
  hasAudio: boolean;
  sizeBytes: number;
}

/**
 * Longest listing video, in seconds. One number for launch (30 s); raise it here (and in the
 * categories' max_video_sec) to allow longer videos later. Processing, upload limits and the
 * app's recorder all follow it.
 */
export const MAX_CLIP_SEC = 30;

export const CLIP_LIMITS = {
  minSec: 8,
  maxSec: MAX_CLIP_SEC,
  /** Containers round; allow tiny drift below min and a half-second over max. */
  minToleranceSec: 0.05,
  maxToleranceSec: 0.5,
  minShortSidePx: 540,
  maxBytes: 60 * 1024 * 1024,
  codecs: ['h264', 'hevc'] as string[],
  requirePortrait: true,
};

export type ClipLimits = typeof CLIP_LIMITS;

/** Uncut unboxing evidence for disputes: longer, any orientation, never transcoded for the feed. */
export const DISPUTE_CLIP_LIMITS: ClipLimits = {
  ...CLIP_LIMITS,
  minSec: 5,
  maxSec: 300,
  minShortSidePx: 360,
  maxBytes: 250 * 1024 * 1024,
  requirePortrait: false,
};

export type ClipRejectReason =
  'too_short' | 'too_long' | 'not_portrait' | 'unsupported_codec' | 'resolution_too_low' | 'file_too_large';

export type ClipVerdict = { ok: true } | { ok: false; reason: ClipRejectReason };

interface FfprobeStream {
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  duration?: string;
  tags?: { rotate?: string };
  side_data_list?: { rotation?: number }[];
}

/**
 * Input options for every ffmpeg/ffprobe run on an upload: local files only, read as MP4/MOV.
 * A crafted upload (an HLS playlist or concat list) could otherwise make the worker fetch
 * internal URLs.
 */
export function safeInput(path: string): string[] {
  return ['-protocol_whitelist', 'file', '-f', 'mov', '-i', path];
}

export function parseProbe(raw: unknown): ClipProbe {
  const { streams = [], format = {} } = raw as {
    streams?: FfprobeStream[];
    format?: { duration?: string; size?: string; format_name?: string };
  };
  // Only real MP4/MOV containers ("mov,mp4,m4a,3gp,3g2,mj2"); anything else is refused.
  if (!/(^|,)(mov|mp4)(,|$)/.test(format.format_name ?? ''))
    throw new Error('Clip is not an MP4 or MOV file');
  const video = streams.find((s) => s.codec_type === 'video');
  if (!video?.width || !video.height) throw new Error('Clip has no video stream');

  const rotation =
    video.side_data_list?.find((d) => typeof d.rotation === 'number')?.rotation ??
    Number(video.tags?.rotate ?? 0);
  const quarterTurn = Math.abs(rotation) % 180 === 90;

  return {
    durationSec: Number.parseFloat(format.duration ?? video.duration ?? '0'),
    width: quarterTurn ? video.height : video.width,
    height: quarterTurn ? video.width : video.height,
    videoCodec: video.codec_name ?? 'unknown',
    hasAudio: streams.some((s) => s.codec_type === 'audio'),
    sizeBytes: Number.parseInt(format.size ?? '0', 10),
  };
}

export function validateClip(clip: ClipProbe, limits: ClipLimits = CLIP_LIMITS): ClipVerdict {
  if (clip.sizeBytes > limits.maxBytes) return { ok: false, reason: 'file_too_large' };
  if (!limits.codecs.includes(clip.videoCodec)) {
    return { ok: false, reason: 'unsupported_codec' };
  }
  if (clip.durationSec < limits.minSec - limits.minToleranceSec) return { ok: false, reason: 'too_short' };
  if (clip.durationSec > limits.maxSec + limits.maxToleranceSec) return { ok: false, reason: 'too_long' };
  if (limits.requirePortrait && clip.height <= clip.width) return { ok: false, reason: 'not_portrait' };
  if (Math.min(clip.width, clip.height) < limits.minShortSidePx) {
    return { ok: false, reason: 'resolution_too_low' };
  }
  return { ok: true };
}

export interface Rendition {
  name: '1080' | '720' | '480' | '240';
  width: number;
  height: number;
  /** Quality target: simple clips (a jacket on a wall) come out small, busy ones get more bits. */
  crf: number;
  /** Bitrate ceiling so a busy clip can't stall playback on a slow connection. */
  maxKbps: number;
  audioKbps: number;
}

/**
 * Capped-CRF ladder (blueprint "Video › per-title encoding"): 1080p for Wi-Fi/HD, 720p default on
 * mobile data, 480p for data-saver. Same visual quality as a fixed-bitrate ladder at roughly
 * 30–50% less storage and egress on typical product clips.
 */
export const RENDITIONS: readonly Rendition[] = [
  { name: '1080', width: 1080, height: 1920, crf: 23, maxKbps: 3500, audioKbps: 128 },
  { name: '720', width: 720, height: 1280, crf: 24, maxKbps: 1800, audioKbps: 96 },
  { name: '480', width: 480, height: 854, crf: 26, maxKbps: 800, audioKbps: 64 },
  // Data saver on slow, expensive mobile data (blueprint: Nepal's low rung).
  { name: '240', width: 240, height: 426, crf: 28, maxKbps: 300, audioKbps: 48 },
];

export type RenditionPlan =
  | { name: Rendition['name']; encode: true }
  | { name: Rendition['name']; encode: false; sameAs: Rendition['name'] };

/**
 * Which rungs to encode for a source whose short side is [shortSidePx]: upscaling only spends
 * storage, so a rung wider than the source points at the best rung that really exists.
 * (The smallest rung is always encoded; clips are validated to be at least 540 px.)
 */
export function planRenditions(shortSidePx: number): RenditionPlan[] {
  const smallest = RENDITIONS.at(-1)!;
  const best = RENDITIONS.find((r) => r.width <= shortSidePx) ?? smallest;
  return RENDITIONS.map((r) =>
    r.width <= shortSidePx || r === smallest
      ? { name: r.name, encode: true }
      : { name: r.name, encode: false, sameAs: best.name },
  );
}

/**
 * Watermark inputs are files inside the job's working directory (ffmpeg runs with that
 * cwd). Seller-controlled text is therefore never parsed as filtergraph syntax, and
 * `expansion=none` disables %{...} expansion.
 */
export const WATERMARK_TEXT_FILE = 'watermark.txt';
export const WATERMARK_FONT_FILE = 'font.ttf';

const QUIET = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y'];

export function renditionArgs(opts: {
  input: string;
  output: string;
  rendition: Rendition;
  hasAudio: boolean;
  /**
   * Hidden watermark: WATERMARK_TEXT_FILE drawn at ~3% opacity (invisible when watching, brought
   * out by raising contrast) and [tag] stored in the file's metadata.
   */
  watermark: boolean;
  /** Signed ownership tag written to the container's comment metadata (see watermarkTag). */
  tag?: string;
}): string[] {
  const { width: w, height: h, crf, maxKbps: v, audioKbps: a } = opts.rendition;
  const filters = [
    // Fill the frame, cropping any overflow (a 3:4 phone clip loses a little top and bottom):
    // the feed plays full screen, so no letterbox bars.
    `scale=${w}:${h}:force_original_aspect_ratio=increase`,
    `crop=${w}:${h}`,
    'setsar=1',
  ];
  if (opts.watermark) {
    filters.push(
      `drawtext=fontfile=${WATERMARK_FONT_FILE}:textfile=${WATERMARK_TEXT_FILE}:expansion=none` +
        // Near-invisible: tiled down the frame centre so crops can't remove it.
        ':fontcolor=white@0.035:fontsize=h*0.03:x=(w-tw)/2:y=h*0.5',
    );
  }
  return [
    ...QUIET,
    ...[...safeInput(opts.input), '-vf', filters.join(',')],
    // slow preset: ~15% smaller than veryfast at equal quality; clips are ≤20 s so CPU cost is small.
    ...['-c:v', 'libx264', '-preset', 'slow', '-profile:v', 'high', '-pix_fmt', 'yuv420p'],
    ...['-crf', String(crf), '-maxrate', `${v}k`, '-bufsize', `${v * 2}k`],
    // 2 s closed GOPs: fast seeks on the scrubber and clean segment boundaries.
    ...['-r', '30', '-g', '60', '-sc_threshold', '0'],
    // -14 LUFS like the big feeds, so swiping between clips never jumps in volume.
    ...(opts.hasAudio
      ? ['-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-c:a', 'aac', '-b:a', `${a}k`, '-ac', '2', '-ar', '48000']
      : ['-an']),
    ...(opts.tag ? ['-metadata', `comment=${opts.tag}`] : []),
    ...['-movflags', '+faststart', opts.output],
  ];
}

/**
 * Signed ownership tag for a clip: "pikzu:<assetId>:<owner>:<mac>" where mac is an HMAC of the
 * rest, so staff can prove where a re-uploaded video came from (ffprobe -show_format).
 */
export function watermarkTag(assetId: string, ownerUserId: string, secret: string): string {
  const body = `pikzu:${assetId}:${ownerUserId}`;
  return `${body}:${createHmac('sha256', secret).update(body).digest('base64url').slice(0, 22)}`;
}

export function verifyWatermarkTag(
  tag: string,
  secret: string,
): { assetId: string; ownerUserId: string } | null {
  const [p, assetId, ownerUserId, mac] = tag.split(':');
  if (p !== 'pikzu' || !assetId || !ownerUserId || !mac) return null;
  return watermarkTag(assetId, ownerUserId, secret) === tag ? { assetId, ownerUserId } : null;
}

export function posterArgs(input: string, output: string): string[] {
  return [
    ...QUIET,
    ...['-ss', '1', ...safeInput(input), '-frames:v', '1', '-vf', 'scale=540:-2'],
    ...['-c:v', 'libwebp', '-quality', '80', output],
  ];
}

export const BLURHASH_FRAME = { width: 32, height: 57 } as const;

export function blurhashFrameArgs(input: string): string[] {
  const { width, height } = BLURHASH_FRAME;
  return [
    ...QUIET,
    ...['-ss', '1', ...safeInput(input), '-frames:v', '1', '-vf', `scale=${width}:${height}`],
    ...['-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1'],
  ];
}

/** A clip earns the HEVC quality track after this many full watches (blueprint "quality track"). */
export const QUALITY_TRACK_COMPLETES = 20;

/**
 * HEVC 720p for popular clips: about 40% smaller than the H.264 720p at the same look, so phones
 * with a hardware HEVC decoder load faster and use less data. Tagged hvc1 for broad player support.
 */
export function hevcArgs(opts: { input: string; output: string; hasAudio: boolean }): string[] {
  const { width: w, height: h } = RENDITIONS.find((r) => r.name === '720')!;
  return [
    ...QUIET,
    ...[
      ...safeInput(opts.input),
      '-vf',
      `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1`,
    ],
    ...[
      '-c:v',
      'libx265',
      '-preset',
      'medium',
      '-crf',
      '27',
      '-maxrate',
      '1100k',
      '-bufsize',
      '2200k',
      '-pix_fmt',
      'yuv420p',
    ],
    ...['-tag:v', 'hvc1', '-x265-params', 'log-level=error:keyint=60:min-keyint=60:scenecut=0', '-r', '30'],
    ...(opts.hasAudio
      ? ['-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-c:a', 'aac', '-b:a', '96k', '-ac', '2', '-ar', '48000']
      : ['-an']),
    ...['-movflags', '+faststart', opts.output],
  ];
}

/** Clips at least this long also get adaptive HLS (the player switches quality mid-clip). */
export const HLS_MIN_SEC = 20;

/** Remux one finished rendition into CMAF HLS: 2 s fMP4 segments (its GOPs are 2 s), no re-encode. */
export function hlsVariantArgs(input: string, name: string): string[] {
  return [
    ...QUIET,
    ...[...safeInput(input), '-c', 'copy', '-f', 'hls', '-hls_time', '2', '-hls_playlist_type', 'vod'],
    ...['-hls_segment_type', 'fmp4', '-hls_fmp4_init_filename', `${name}-init.mp4`],
    ...['-hls_segment_filename', `${name}-%03d.m4s`, `${name}.m3u8`],
  ];
}

/** Master playlist over the variants, highest first, with bandwidth from each rung's cap. */
export function hlsMaster(variants: { name: Rendition['name']; playlist: string }[]): string {
  const lines = ['#EXTM3U', '#EXT-X-VERSION:7', '#EXT-X-INDEPENDENT-SEGMENTS'];
  for (const v of variants) {
    const r = RENDITIONS.find((x) => x.name === v.name)!;
    lines.push(
      `#EXT-X-STREAM-INF:BANDWIDTH=${(r.maxKbps + r.audioKbps) * 1000},RESOLUTION=${r.width}x${r.height},CODECS="avc1.640028,mp4a.40.2"`,
      v.playlist,
    );
  }
  return lines.join('\n') + '\n';
}
