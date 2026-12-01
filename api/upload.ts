import type { VercelRequest, VercelResponse } from '@vercel/node';
import { HttpError, methodNotAllowed, sendError } from './_lib/http.js';
import { requireRole } from './_lib/firebaseAdmin.js';

// Photo and video uploads. Vercel's default request limit is 4.5 MB; projects
// on the large-body beta can accept more. We keep the app limit below 20 MB so
// the multipart request to the CDN still fits.
const MAX_BYTES = 18 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/webp', 'image/png', 'image/jpeg', 'image/gif', 'image/avif']);
const VIDEO_TYPES = new Set([
  'video/mp4',
  'video/webm',
  'video/ogg',
  'video/quicktime',
  'video/x-m4v',
]);
const ALLOWED = new Set([...IMAGE_TYPES, ...VIDEO_TYPES]);

interface CdnUpload {
  id?: string;
  url?: string;
  filename?: string;
  size?: number;
  content_type?: string;
  error?: string;
  message?: string;
  code?: string;
}

function header(req: VercelRequest, name: string): string {
  const value = req.headers[name];
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

function readBody(req: VercelRequest): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function decodeFilename(raw: string, contentType: string): string {
  let name = raw;
  try {
    name = decodeURIComponent(raw);
  } catch {
    // Keep the header as-is if it was not URI encoded.
  }
  if (!name) name = VIDEO_TYPES.has(contentType) ? 'clip.mp4' : 'image.webp';
  // Keep it to a plain filename; the CDN only uses this for the URL.
  return name.replace(/[\\/]+/g, '-').slice(0, 160) || 'upload';
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);

  try {
    await requireRole(req, ['admin', 'studentArt']);

    const key = process.env.HACKCLUB_CDN_KEY;
    if (!key) {
      throw new HttpError(
        501,
        'Media uploads are not configured. Add HACKCLUB_CDN_KEY on the server.',
        'cdn_not_configured',
      );
    }

    const contentType = header(req, 'content-type').split(';')[0].trim().toLowerCase();
    if (!ALLOWED.has(contentType)) {
      throw new HttpError(415, 'That file type is not supported.', 'unsupported_type');
    }

    const bytes = await readBody(req);
    if (!bytes.length) throw new HttpError(400, 'No file data was sent.', 'missing_data');
    if (bytes.length > MAX_BYTES) {
      throw new HttpError(
        413,
        `That file is larger than ${Math.round(MAX_BYTES / (1024 * 1024))} MB.`,
        'too_large',
      );
    }

    const filename = decodeFilename(header(req, 'x-filename'), contentType);
    const form = new FormData();
    const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    form.append('file', new Blob([arrayBuffer], { type: contentType }), filename);

    const response = await fetch('https://cdn.hackclub.com/api/v4/upload', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}` },
      body: form,
    });

    const json = (await response.json().catch(() => ({}))) as CdnUpload;
    if (!response.ok || !json.url) {
      const message = json.message || json.error || `The CDN rejected that upload (${response.status}).`;
      throw new HttpError(response.status === 402 ? 402 : 502, message, json.code || 'cdn_error');
    }

    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({
      id: json.id ?? null,
      url: json.url,
      filename: json.filename ?? filename,
      size: json.size ?? bytes.length,
      contentType: json.content_type ?? contentType,
    });
  } catch (error) {
    return sendError(res, error);
  }
}

export const config = {
  api: {
    // Read the raw file ourselves. Base64 JSON would inflate videos by a third.
    bodyParser: false,
  },
};
