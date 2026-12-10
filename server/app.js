import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { env } from './config/env.js';
import { createDatabase } from './db/database.js';
import { seedIfEmpty } from './db/seed.js';
import { UserRepository } from './repositories/UserRepository.js';
import { TaskRepository } from './repositories/TaskRepository.js';
import { MessageRepository } from './repositories/MessageRepository.js';
import { TransactionRepository } from './repositories/TransactionRepository.js';
import { ReviewRepository } from './repositories/ReviewRepository.js';
import { NotificationRepository } from './repositories/NotificationRepository.js';
import { QueryRepository } from './repositories/QueryRepository.js';
import { NotificationHub } from './notifications/NotificationHub.js';
import { NotificationService } from './services/NotificationService.js';
import { WalletService } from './services/WalletService.js';
import { AuthService } from './services/AuthService.js';
import { TaskService } from './services/TaskService.js';
import { EscrowService } from './services/EscrowService.js';
import { ReviewService } from './services/ReviewService.js';
import { AdminService } from './services/AdminService.js';
import { FileService } from './services/FileService.js';
import { QueryService } from './services/QueryService.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createAvatarUploadMiddleware, createUploadMiddleware } from './middleware/upload.js';
import { errorHandler } from './middleware/errorHandler.js';
import { createAuthRoutes } from './routes/authRoutes.js';
import { createUserRoutes } from './routes/userRoutes.js';
import { createTaskRoutes } from './routes/taskRoutes.js';
import { createWalletRoutes } from './routes/walletRoutes.js';
import { createNotificationRoutes } from './routes/notificationRoutes.js';
import { createAdminRoutes } from './routes/adminRoutes.js';
import { createFileRoutes } from './routes/fileRoutes.js';
import { createQueryRoutes } from './routes/queryRoutes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');

export async function createApp(options = {}) {
  const db = options.db || (await createDatabase(options));
  if (options.migrate !== false) {
    await db.migrate();
  }
  if (options.seed !== false) {
    await seedIfEmpty(db);
  }

  const uploadsDir = options.uploadsDir || env.uploadsDir;

  const userRepo = new UserRepository(db);
  const taskRepo = new TaskRepository(db);
  const messageRepo = new MessageRepository(db);
  const transactionRepo = new TransactionRepository(db);
  const reviewRepo = new ReviewRepository(db);
  const notificationRepo = new NotificationRepository(db);
  const queryRepo = new QueryRepository(db);

  const hub = new NotificationHub();
  const notificationService = new NotificationService(notificationRepo, hub);
  const walletService = new WalletService(transactionRepo);
  const authService = new AuthService(db, userRepo, walletService, notificationService);
  const taskService = new TaskService(db, taskRepo, userRepo, messageRepo, notificationService, hub, walletService);
  const escrowService = new EscrowService(db, taskRepo, userRepo, walletService, notificationService);
  const reviewService = new ReviewService(db, reviewRepo, taskRepo, notificationService);
  const adminService = new AdminService(userRepo, taskRepo, transactionRepo, notificationService, queryRepo);
  const fileService = new FileService(taskRepo, uploadsDir);
  const queryService = new QueryService(db, queryRepo, userRepo, notificationService);

  const auth = createAuthMiddleware({ authService, userRepo });
  const upload = createUploadMiddleware(uploadsDir);
  const avatarUpload = createAvatarUploadMiddleware(uploadsDir);

  const app = express();
  app.use(cors({ origin: env.clientOrigin, credentials: true }));
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, dialect: db.dialect, studentOnly: env.studentOnly });
  });

  app.use('/api/auth', createAuthRoutes({ authService, auth }));
  app.use('/api/users', createUserRoutes({ authService, reviewService, auth, avatarUpload, uploadsDir }));
  app.use('/api/tasks', createTaskRoutes({ taskService, escrowService, reviewService, auth, upload }));
  app.use('/api/wallet', createWalletRoutes({ walletService, auth }));
  app.use('/api/notifications', createNotificationRoutes({ notificationService, hub, auth }));
  app.use('/api/queries', createQueryRoutes({ queryService, auth }));
  app.use('/api/admin', createAdminRoutes({ adminService, escrowService, taskService, queryService, auth }));
  app.use('/api/files', createFileRoutes({ fileService, auth }));

  if (env.nodeEnv === 'production' && fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/')) return next();
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.', code: 'NotFoundError' });
  });

  app.use(errorHandler);

  return {
    app,
    db,
    hub,
    services: {
      authService,
      taskService,
      escrowService,
      walletService,
      reviewService,
      notificationService,
      adminService,
      fileService,
      queryService,
    },
  };
}
