import path from 'path';
import { AppError } from './errors.js';

const ALLOWED_TYPES = {
  pdf: {
    ext: '.pdf',
    mime: 'application/pdf',
    acceptedMimes: new Set(['application/pdf']),
  },
  png: {
    ext: '.png',
    mime: 'image/png',
    acceptedMimes: new Set(['image/png']),
  },
  jpg: {
    ext: '.jpg',
    mime: 'image/jpeg',
    acceptedMimes: new Set(['image/jpeg', 'image/jpg']),
  },
  jpeg: {
    ext: '.jpeg',
    mime: 'image/jpeg',
    acceptedMimes: new Set(['image/jpeg', 'image/jpg']),
  },
  gif: {
    ext: '.gif',
    mime: 'image/gif',
    acceptedMimes: new Set(['image/gif']),
  },
  webp: {
    ext: '.webp',
    mime: 'image/webp',
    acceptedMimes: new Set(['image/webp']),
  },
  docx: {
    ext: '.docx',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    acceptedMimes: new Set([
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/octet-stream',
    ]),
  },
  txt: {
    ext: '.txt',
    mime: 'text/plain',
    acceptedMimes: new Set(['text/plain']),
  },
};

function startsWithBytes(buffer, bytes) {
  if (buffer.length < bytes.length) return false;
  for (let i = 0; i < bytes.length; i += 1) {
    if (buffer[i] !== bytes[i]) return false;
  }
  return true;
}

function isValidUtf8Text(buffer) {
  if (buffer.length === 0) return false;
  // Reject NUL bytes and typical binary control chars (keep \t, \n, \r)
  for (let i = 0; i < buffer.length; i += 1) {
    const byte = buffer[i];
    if (byte === 0x00) return false;
    if (byte < 0x20 && byte !== 0x09 && byte !== 0x0a && byte !== 0x0d) {
      return false;
    }
  }
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    decoder.decode(buffer);
    return true;
  } catch {
    return false;
  }
}

function detectFileSignature(buffer, extKey) {
  // PDF: "%PDF-"
  if (startsWithBytes(buffer, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    return 'pdf';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (startsWithBytes(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return 'png';
  }

  // JPEG: FF D8 FF
  if (startsWithBytes(buffer, [0xff, 0xd8, 0xff])) {
    return extKey === 'jpg' ? 'jpg' : 'jpeg';
  }

  // GIF: "GIF87a" or "GIF89a"
  if (
    startsWithBytes(buffer, [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) ||
    startsWithBytes(buffer, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61])
  ) {
    return 'gif';
  }

  // WEBP: "RIFF" + 4 bytes + "WEBP"
  if (
    buffer.length >= 12 &&
    startsWithBytes(buffer, [0x52, 0x49, 0x46, 0x46]) &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }

  // DOCX (OOXML Zip container): PK\x03\x04 and contains [Content_Types].xml & word/
  if (startsWithBytes(buffer, [0x50, 0x4b, 0x03, 0x04])) {
    const textSlice = buffer.toString('latin1');
    if (textSlice.includes('[Content_Types].xml') && textSlice.includes('word/')) {
      return 'docx';
    }
    return null;
  }

  // Plain text only if extension is .txt and valid UTF-8 without binary/NUL bytes
  if (extKey === 'txt' && isValidUtf8Text(buffer)) {
    return 'txt';
  }

  return null;
}

/**
 * Sanitizes client-provided filename against path traversal, header injection, and control chars.
 */
export function sanitizeOriginalFilename(rawName, fallbackExt = '') {
  const base = path.basename(String(rawName || '').replace(/\\/g, '/'));
  const cleaned = base
    .replace(/[\x00-\x1f\x7f<>:"/\\|?*]/g, '_')
    .replace(/\.\.+/g, '.')
    .trim();

  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return `document${fallbackExt}`;
  }

  return cleaned.slice(0, 200);
}

/**
 * Validates extension, browser MIME consistency, and binary magic bytes.
 * Returns canonical server-verified MIME type, extension, and sanitized filename.
 */
export function validateUploadedFile(file) {
  if (!file || !file.buffer || file.buffer.length === 0) {
    throw new AppError('Uploaded file is empty or missing', 400, 'EMPTY_FILE');
  }

  const rawExt = path.extname(file.originalname || '').toLowerCase().replace(/^\./, '');
  const expectedType = ALLOWED_TYPES[rawExt];

  if (!expectedType) {
    throw new AppError(
      'Unsupported file format. Allowed formats: PDF, DOCX, TXT, PNG, JPG, JPEG, GIF, WEBP',
      400,
      'UNSUPPORTED_FILE_TYPE'
    );
  }

  const detectedKey = detectFileSignature(file.buffer, rawExt);
  if (!detectedKey) {
    throw new AppError(
      'File signature does not match an allowed document format',
      400,
      'INVALID_FILE_SIGNATURE'
    );
  }

  const normalizedExpected = rawExt === 'jpg' ? 'jpeg' : rawExt;
  const normalizedDetected = detectedKey === 'jpg' ? 'jpeg' : detectedKey;
  if (normalizedExpected !== normalizedDetected) {
    throw new AppError(
      'File extension does not match actual file content',
      400,
      'FILE_EXTENSION_MISMATCH'
    );
  }

  // Reject blatantly mismatched browser MIME claims (e.g., text/html)
  if (file.mimetype && !expectedType.acceptedMimes.has(file.mimetype.toLowerCase())) {
    throw new AppError(
      'Provided MIME type is not permitted for this file format',
      400,
      'INVALID_MIME_TYPE'
    );
  }

  return {
    canonicalMimeType: expectedType.mime,
    canonicalExt: expectedType.ext,
    sanitizedName: sanitizeOriginalFilename(file.originalname, expectedType.ext),
  };
}
