import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { Server as SocketIOServer } from 'socket.io';
import { env } from './config/env.js';
import { UserRepository } from './repositories/userRepository.js';
import { ScoreRepository } from './repositories/scoreRepository.js';
import { UserService } from './services/userService.js';
import { AuthService } from './services/authService.js';
import { ScoreService } from './services/scoreService.js';
import { GameService } from './services/gameService.js';
import { createAuthMiddlewares } from './middlewares/authMiddleware.js';
import { errorMiddleware, notFoundMiddleware } from './middlewares/errorMiddleware.js';
import { createAuthController } from './controllers/authController.js';
import { createUserController } from './controllers/userController.js';
import { createGameController } from './controllers/gameController.js';
import { createScoreController } from './controllers/scoreController.js';
import { createApiRouter } from './routes/index.js';
import { registerSocketHandlers } from './sockets/socketHandler.js';

/**
 * Ensambla todas las capas de la aplicación (repositorios -> servicios -> controladores -> rutas + sockets).
 * Acepta opciones opcionales para facilitar pruebas de integración aisladas.
 *
 * @param {{
 *   dataDir?: string,
 *   jwtSecret?: string,
 *   jwtExpiresIn?: string,
 *   corsOrigin?: string,
 *   defaultAdmin?: { nombre: string, apellido: string, login: string, clave: string },
 *   diceRoller?: () => number
 * }} [options]
 */
export async function createServerContext(options = {}) {
  const dataDir = options.dataDir || env.dataDir;
  const jwtSecret = options.jwtSecret || env.jwtSecret;
  const jwtExpiresIn = options.jwtExpiresIn || env.jwtExpiresIn;
  const corsOrigin = options.corsOrigin || env.corsOrigin;
  const defaultAdmin = options.defaultAdmin || env.defaultAdmin;

  // 1. Capa de Acceso a Datos (Repositorios JSON)
  const userRepository = new UserRepository(dataDir);
  const scoreRepository = new ScoreRepository(dataDir);

  // 2. Capa de Lógica de Negocio (Servicios)
  const userService = new UserService(userRepository, defaultAdmin);
  const authService = new AuthService(userRepository, userService, { jwtSecret, jwtExpiresIn });
  const scoreService = new ScoreService(scoreRepository);
  const gameService = new GameService(scoreService, options.diceRoller);

  // Asegura la existencia del usuario administrador inicial
  await userService.ensureDefaultAdmin();

  // 3. Middlewares y Controladores
  const authMiddlewares = createAuthMiddlewares(authService);
  const controllers = {
    auth: createAuthController(authService),
    user: createUserController(userService),
    game: createGameController(gameService),
    score: createScoreController(scoreService)
  };

  // 4. Aplicación Express y Rutas
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  const publicDir = path.resolve(__dirname, '..', 'public');

  const app = express();
  app.use(cors({ origin: corsOrigin }));
  app.use(express.json());

  app.use('/api', createApiRouter({ controllers, authMiddlewares }));
  app.use(express.static(publicDir));
  app.use(notFoundMiddleware);
  app.use(errorMiddleware);

  // 5. Servidor HTTP + Socket.IO
  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: corsOrigin,
      methods: ['GET', 'POST', 'DELETE']
    }
  });

  registerSocketHandlers(io, { authService, gameService });

  return {
    app,
    httpServer,
    io,
    services: {
      userService,
      authService,
      scoreService,
      gameService
    }
  };
}
