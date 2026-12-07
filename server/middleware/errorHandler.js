import multer from 'multer';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors.js';

export function notFoundHandler(_req, res) {
  res.status(404).json({
    error: 'Resource not found',
    code: 'NOT_FOUND',
  });
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
    });
  }

  if (err instanceof ZodError) {
    const firstIssue = err.issues?.[0]?.message || 'Validation failed';
    return res.status(400).json({
      error: firstIssue,
      code: 'VALIDATION_ERROR',
      details: err.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({
        error: 'Uploaded file exceeds the maximum allowed size',
        code: 'FILE_TOO_LARGE',
      });
    }
    return res.status(400).json({
      error: 'Invalid file upload payload',
      code: 'UPLOAD_ERROR',
    });
  }

  if (err?.code === 11000) {
    return res.status(409).json({
      error: 'A conflicting record already exists',
      code: 'DUPLICATE_RESOURCE',
    });
  }

  if (err?.name === 'CastError' || err?.name === 'ValidationError') {
    return res.status(400).json({
      error: 'Invalid request parameters',
      code: 'BAD_REQUEST',
    });
  }

  if (err?.message === 'Origin not allowed by CORS policy') {
    return res.status(403).json({
      error: 'Cross-origin request denied',
      code: 'CORS_DENIED',
    });
  }

  // Never leak stack traces, database details, or storage paths
  return res.status(500).json({
    error: 'An unexpected internal error occurred',
    code: 'INTERNAL_ERROR',
  });
}
