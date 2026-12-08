import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import mongoose from 'mongoose';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import env from '../config/env.js';
import { AppError } from '../utils/errors.js';

let s3Client = null;

function getGridFSBucket() {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    throw new AppError('Database storage connection is unavailable', 500, 'STORAGE_CONFIG_ERROR');
  }
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
    bucketName: 'private_vault_files',
  });
}

function getS3() {
  if (!env.s3.accessKeyId || !env.s3.secretAccessKey || !env.s3.bucket) {
    throw new AppError('S3 storage credentials are not configured', 500, 'STORAGE_CONFIG_ERROR');
  }
  if (!s3Client) {
    s3Client = new S3Client({
      region: env.s3.region,
      endpoint: env.s3.endpoint || undefined,
      credentials: {
        accessKeyId: env.s3.accessKeyId,
        secretAccessKey: env.s3.secretAccessKey,
      },
      forcePathStyle: Boolean(env.s3.endpoint),
    });
  }
  return s3Client;
}

function resolveSafeLocalPath(storageKey) {
  if (!storageKey || typeof storageKey !== 'string' || storageKey.includes('..')) {
    throw new AppError('Invalid storage key', 400, 'INVALID_STORAGE_KEY');
  }
  const baseDir = path.resolve(env.localStoragePath);
  const targetPath = path.resolve(baseDir, storageKey);
  if (!targetPath.startsWith(baseDir + path.sep)) {
    throw new AppError('Path traversal attempt blocked', 403, 'PATH_TRAVERSAL_BLOCKED');
  }
  return targetPath;
}

function getActiveProvider() {
  return (process.env.STORAGE_PROVIDER || env.storageProvider || 'local').toLowerCase();
}

export async function uploadPrivateObject(storageKey, buffer, contentType) {
  const provider = getActiveProvider();

  if (provider === 'gridfs') {
    const bucket = getGridFSBucket();
    await new Promise((resolve, reject) => {
      const uploadStream = bucket.openUploadStream(storageKey, {
        metadata: { contentType },
      });
      uploadStream.on('error', () =>
        reject(new AppError('Failed to store document securely', 500, 'STORAGE_UPLOAD_ERROR'))
      );
      uploadStream.on('finish', resolve);
      uploadStream.end(buffer);
    });
    return;
  }

  if (provider === 's3') {
    const s3 = getS3();
    await s3.send(
      new PutObjectCommand({
        Bucket: env.s3.bucket,
        Key: storageKey,
        Body: buffer,
        ContentType: contentType,
      })
    );
    return;
  }

  // Private local object store (never exposed via static routes)
  const targetPath = resolveSafeLocalPath(storageKey);
  await fsp.mkdir(path.dirname(targetPath), { recursive: true });
  await fsp.writeFile(targetPath, buffer, { flag: 'wx' });
}

export async function getPrivateObjectStream(storageKey) {
  const provider = getActiveProvider();

  if (provider === 'gridfs') {
    const bucket = getGridFSBucket();
    const files = await bucket.find({ filename: storageKey }).limit(1).toArray();
    if (!files || files.length === 0) {
      throw new AppError('Stored document unavailable', 404, 'STORAGE_NOT_FOUND');
    }
    return bucket.openDownloadStream(files[0]._id);
  }

  if (provider === 's3') {
    const s3 = getS3();
    const response = await s3.send(
      new GetObjectCommand({
        Bucket: env.s3.bucket,
        Key: storageKey,
      })
    );
    return response.Body;
  }

  const targetPath = resolveSafeLocalPath(storageKey);
  await fsp.access(targetPath, fs.constants.R_OK).catch(() => {
    throw new AppError('Stored document unavailable', 404, 'STORAGE_NOT_FOUND');
  });
  return fs.createReadStream(targetPath);
}

export async function deletePrivateObject(storageKey) {
  const provider = getActiveProvider();

  if (provider === 'gridfs') {
    const bucket = getGridFSBucket();
    const files = await bucket.find({ filename: storageKey }).toArray();
    for (const file of files) {
      await bucket.delete(file._id);
    }
    return;
  }

  if (provider === 's3') {
    const s3 = getS3();
    await s3.send(
      new DeleteObjectCommand({
        Bucket: env.s3.bucket,
        Key: storageKey,
      })
    );
    return;
  }

  const targetPath = resolveSafeLocalPath(storageKey);
  await fsp.unlink(targetPath).catch((err) => {
    if (err.code !== 'ENOENT') {
      throw new AppError('Failed to remove document from storage', 500, 'STORAGE_DELETE_ERROR');
    }
  });
}
