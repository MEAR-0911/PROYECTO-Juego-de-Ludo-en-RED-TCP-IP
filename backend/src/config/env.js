import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendRoot = path.resolve(__dirname, '..', '..');

/**
 * Configuración centralizada del servidor cargada desde variables de entorno.
 */
export const env = {
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || '0.0.0.0',
  jwtSecret: process.env.JWT_SECRET || 'ludo_redes_ucab_2026_secret_key',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  corsOrigin: process.env.CORS_ORIGIN || '*',
  dataDir: process.env.DATA_DIR
    ? path.resolve(backendRoot, process.env.DATA_DIR)
    : path.join(backendRoot, 'data'),
  defaultAdmin: {
    nombre: process.env.DEFAULT_ADMIN_NOMBRE || 'Administrador',
    apellido: process.env.DEFAULT_ADMIN_APELLIDO || 'Sistema',
    login: process.env.DEFAULT_ADMIN_LOGIN || 'admin',
    clave: process.env.DEFAULT_ADMIN_CLAVE || 'admin123'
  }
};
