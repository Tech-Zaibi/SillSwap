import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { FILE_LIMITS } from '../../src/utils/validators.js';
import { ValidationError } from '../../src/domain/errors.js';

const BLOCKED_EXTENSIONS = new Set([
  '.exe', '.bat', '.cmd', '.msi', '.com', '.scr', '.vbs', '.vbe', '.ps1', '.dll', '.pif', '.hta',
]);

const AVATAR_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

export function createUploadMiddleware(uploadsDir) {
  fs.mkdirSync(uploadsDir, { recursive: true });

  const storage = multer.diskStorage({
    destination(_req, _file, cb) {
      cb(null, uploadsDir);
    },
    filename(_req, file, cb) {
      const safeExt = path.extname(file.originalname || '').replace(/[^a-zA-Z0-9.]/g, '').slice(0, 12);
      cb(null, `f_${crypto.randomBytes(8).toString('hex')}${safeExt}`);
    },
  });

  return multer({
    storage,
    limits: {
      files: FILE_LIMITS.maxFiles,
      fileSize: FILE_LIMITS.maxFileMB * 1024 * 1024,
    },
    fileFilter(_req, file, cb) {
      const ext = path.extname(file.originalname || '').toLowerCase();
      if (BLOCKED_EXTENSIONS.has(ext)) {
        return cb(new ValidationError(undefined, { files: `Files of type "${ext}" are not allowed for security reasons.` }));
      }
      return cb(null, true);
    },
  });
}

export function createAvatarUploadMiddleware(uploadsDir) {
  const avatarDir = path.join(uploadsDir, 'avatars');
  fs.mkdirSync(avatarDir, { recursive: true });

  const storage = multer.diskStorage({
    destination(_req, _file, cb) {
      cb(null, avatarDir);
    },
    filename(_req, file, cb) {
      const ext = path.extname(file.originalname || '.png').replace(/[^a-zA-Z0-9.]/g, '').slice(0, 8) || '.png';
      cb(null, `av_${crypto.randomBytes(8).toString('hex')}${ext}`);
    },
  });

  return multer({
    storage,
    limits: { files: 1, fileSize: 5 * 1024 * 1024 },
    fileFilter(_req, file, cb) {
      if (!AVATAR_MIMES.has(file.mimetype)) {
        return cb(new ValidationError(undefined, { avatar: 'Choose a JPG, PNG, WebP, or GIF image.' }));
      }
      return cb(null, true);
    },
  });
}
