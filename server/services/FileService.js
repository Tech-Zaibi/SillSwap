import fs from 'node:fs';
import path from 'node:path';
import { NotFoundError, UnauthorizedError } from '../../src/domain/errors.js';

export class FileService {
  constructor(taskRepo, uploadsDir) {
    this.taskRepo = taskRepo;
    this.uploadsDir = path.resolve(uploadsDir);
  }

  async getAuthorizedFile(fileId, actor) {
    const file = await this.taskRepo.findFileById(fileId);
    if (!file) throw new NotFoundError('File not found.');

    const allowed =
      actor &&
      (actor.role === 'admin' || actor.id === file.requester_id || actor.id === file.provider_id);
    if (!allowed) {
      throw new UnauthorizedError('You do not have permission to access this file.');
    }

    const resolved = path.resolve(file.storage_path);
    if (!resolved.startsWith(this.uploadsDir + path.sep) && resolved !== this.uploadsDir) {
      throw new UnauthorizedError('Invalid file path.');
    }
    if (!fs.existsSync(resolved)) {
      throw new NotFoundError('File is missing from storage.');
    }

    return {
      filePath: resolved,
      name: file.name,
      mimeType: file.mime_type,
      size: Number(file.size),
    };
  }

  getAvatarFile(filename) {
    const safeName = path.basename(String(filename || ''));
    const avatarDir = path.join(this.uploadsDir, 'avatars');
    const resolved = path.resolve(avatarDir, safeName);
    if (!resolved.startsWith(avatarDir + path.sep) || !fs.existsSync(resolved)) {
      throw new NotFoundError('Avatar not found.');
    }
    return resolved;
  }
}
