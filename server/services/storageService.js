import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import { Readable } from 'stream';
import { createClient } from '@supabase/supabase-js';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import env from '../config/env.js';
import { AppError } from '../utils/errors.js';

let supabaseClient = null;
let s3Client = null;

function getSupabase() {
  if (!env.supabase.url || !env.supabase.serviceRoleKey || !env.supabase.bucket) {
    throw new AppError('Supabase storage credentials are not configured', 500, 'STORAGE_CONFIG_ERROR');
  }
  if (!supabaseClient) {
    supabaseClient = createClient(env.supabase.url, env.supabase.serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return supabaseClient;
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

export async function uploadPrivateObject(storageKey, buffer, contentType) {
  if (env.storageProvider === 'supabase') {
    const supabase = getSupabase();
    const { error } = await supabase.storage.from(env.supabase.bucket).upload(storageKey, buffer, {
      contentType,
      upsert: false,
    });
    if (error) {
      throw new AppError('Failed to store document securely', 500, 'STORAGE_UPLOAD_ERROR');
    }
    return;
  }

  if (env.storageProvider === 's3') {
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
  if (env.storageProvider === 'supabase') {
    const supabase = getSupabase();
    const { data, error } = await supabase.storage.from(env.supabase.bucket).download(storageKey);
    if (error || !data) {
      throw new AppError('Stored document unavailable', 404, 'STORAGE_NOT_FOUND');
    }
    const arrayBuffer = await data.arrayBuffer();
    return Readable.from(Buffer.from(arrayBuffer));
  }

  if (env.storageProvider === 's3') {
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
  if (env.storageProvider === 'supabase') {
    const supabase = getSupabase();
    const { error } = await supabase.storage.from(env.supabase.bucket).remove([storageKey]);
    if (error) {
      throw new AppError('Failed to remove document from storage', 500, 'STORAGE_DELETE_ERROR');
    }
    return;
  }

  if (env.storageProvider === 's3') {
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
