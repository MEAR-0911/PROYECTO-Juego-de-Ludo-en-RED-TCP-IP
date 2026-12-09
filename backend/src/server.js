import os from 'node:os';
import { env } from './config/env.js';
import { createServerContext } from './app.js';

/**
 * Obtiene las direcciones IPv4 locales (LAN) para mostrarlas al arrancar el servidor.
 * Útil en el laboratorio de redes para que los clientes se conecten a la IP del servidor.
 */
function getLocalLanAddresses() {
  const interfaces = os.networkInterfaces();
  const addresses = [];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        addresses.push({ interface: name, address: iface.address });
      }
    }
  }
  return addresses;
}

async function bootstrap() {
  const { httpServer } = await createServerContext();

  httpServer.listen(env.port, env.host, () => {
    console.log('======================================================');
    console.log('  Servidor de Ludo en Red (TCP/IP) - Express + Socket.IO');
    console.log('======================================================');
    console.log(`  Local : http://localhost:${env.port}`);
    for (const lan of getLocalLanAddresses()) {
      console.log(`  LAN   : http://${lan.address}:${env.port} (${lan.interface})`);
    }
    console.log(`  Admin : login="${env.defaultAdmin.login}"`);
    console.log(`  Datos : ${env.dataDir}`);
    console.log('======================================================');
  });
}

bootstrap().catch((err) => {
  console.error('Error fatal al iniciar el servidor:', err);
  process.exit(1);
});
