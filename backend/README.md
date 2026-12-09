# Backend — Proyecto de Ludo en Red (TCP/IP)

Servidor backend en arquitectura en capas desarrollado con **Node.js (ESM)**, **Express.js** y **Socket.IO**, con persistencia local en archivos JSON (`data/users.json` y `data/scores.json`).

## Arquitectura en Capas

```text
src/
├── config/         # Variables de entorno y configuración
├── repositories/   # Capa de acceso a datos (archivos JSON con escritura atómica)
├── engine/         # Motor puro de reglas del juego de Ludo
├── services/       # Capa de lógica de negocio (auth, usuarios, juego, puntajes)
├── middlewares/    # Autenticación JWT, autorización admin y manejo de errores
├── controllers/    # Capa de controladores HTTP
├── routes/         # Capa de enrutamiento REST (/api/*)
├── sockets/        # Capa de comunicación en tiempo real (Socket.IO)
├── utils/          # Utilidades (ApiError, JsonStore, hash de contraseñas)
├── app.js          # Ensamblaje de capas (Express + Socket.IO)
└── server.js       # Punto de entrada del servidor
```

## Requisitos

- Node.js v18+ (probado con v22)

## Instalación y Ejecución

```bash
cd backend
cp .env.example .env   # opcional: ajustar puerto o secreto JWT
npm install
npm start
```

Para desarrollo con recarga automática:

```bash
npm run dev
```

Al iniciar, el servidor mostrará en consola su dirección local y sus direcciones IPv4 en la red LAN para que los clientes puedan conectarse en el laboratorio de redes.

## Pruebas Automatizadas

```bash
npm test
```

## Documentación para el Equipo Frontend

Consulta la referencia completa de endpoints REST, eventos Socket.IO y modelo del tablero en:
- [`docs/API_DOCUMENTATION.md`](./docs/API_DOCUMENTATION.md)
