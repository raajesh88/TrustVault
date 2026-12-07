import multer from 'multer';
import env from '../config/env.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.maxFileSizeBytes,
    files: 1,
    fields: 5,
  },
});

export const uploadSingleDocument = upload.single('file');
