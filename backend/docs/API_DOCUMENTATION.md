# Documentación de la API y Sockets — Juego de Ludo en Red (TCP/IP)

Esta documentación describe todos los endpoints REST y eventos Socket.IO expuestos por el servidor backend en **Express.js + Socket.IO** para los desarrolladores de las aplicaciones cliente (jugadores y ventana de administrador).

---

## 1. Información General y Conexión en LAN

- **URL base local**: `http://localhost:3000`
- **URL base en red LAN**: `http://<IP_DEL_SERVIDOR>:3000` (el servidor imprime automáticamente su IP LAN en consola al iniciar).
- **Prefijo REST**: `/api`
- **Protocolo en tiempo real**: Socket.IO sobre el mismo puerto HTTP (`http://<IP_DEL_SERVIDOR>:3000`).
- **Formato de datos**: `application/json` (UTF-8).

### Credenciales del Administrador Inicial (Seed)
Al arrancar por primera vez, si no existe el usuario administrador en `data/users.json`, el servidor crea automáticamente:

| Campo | Valor por defecto (configurable en `.env`) |
|---|---|
| `login` | `admin` |
| `clave` | `admin123` |
| `rol` | `admin` |

---

## 2. Formato Estándar de Respuestas

Todas las respuestas REST siguen la misma estructura:

**Éxito:**
```json
{
  "ok": true,
  "data": { ... }
}
```

**Error:**
```json
{
  "ok": false,
  "error": {
    "code": "CODIGO_DE_ERROR",
    "message": "Descripción legible del error"
  }
}
```

---

## 3. Autenticación (JWT Bearer)

1. El cliente inicia sesión mediante `POST /api/auth/login` enviando `login` y `clave`.
2. El servidor devuelve un `token` JWT y los datos del `user` (incluyendo `rol`: `"admin"` o `"player"`).
3. Para todas las peticiones REST protegidas, enviar el encabezado:
   ```http
   Authorization: Bearer <token>
   ```
4. Para conectar por Socket.IO, enviar el mismo token en el handshake:
   ```js
   const socket = io('http://<IP_DEL_SERVIDOR>:3000', {
     auth: { token: '<JWT_TOKEN>' }
   });
   ```
   *(También se acepta el encabezado `Authorization: Bearer <token>` en el handshake para clientes en Python, Java o C#).*

---

## 4. Endpoints REST

### 4.1 Salud del Servidor

#### `GET /api/health`
Verifica que el servidor está en línea. **No requiere autenticación.**

**Respuesta `200 OK`:**
```json
{
  "ok": true,
  "data": {
    "service": "ludo-redes-backend",
    "status": "online",
    "timestamp": "2026-11-30T23:40:00.000Z"
  }
}
```

---

### 4.2 Autenticación (`/api/auth`)

#### `POST /api/auth/login`
Valida las credenciales del usuario y devuelve un token JWT. **Público.**

**Body:**
```json
{
  "login": "anag",
  "clave": "password1"
}
```

**Respuesta `200 OK`:**
```json
{
  "ok": true,
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "user": {
      "id": "c7b8e8c0-...",
      "nombre": "Ana",
      "apellido": "Gómez",
      "login": "anag",
      "rol": "player",
      "createdAt": "2026-11-30T23:40:00.000Z"
    }
  }
}
```

**Errores comunes:**
- `400 VALIDATION_ERROR`: Faltan `login` o `clave`.
- `401 INVALID_CREDENTIALS`: Usuario o clave incorrectos.

---

#### `GET /api/auth/me`
Devuelve el perfil del usuario autenticado por el token actual. **Requiere JWT.**

**Respuesta `200 OK`:**
```json
{
  "ok": true,
  "data": {
    "user": {
      "id": "c7b8e8c0-...",
      "nombre": "Ana",
      "apellido": "Gómez",
      "login": "anag",
      "rol": "player",
      "createdAt": "2026-11-30T23:40:00.000Z"
    }
  }
}
```

---

### 4.3 Administración de Usuarios (`/api/users`)
> **Requiere JWT con `rol: "admin"`** en todos los endpoints de esta sección.

#### `GET /api/users`
Lista todos los usuarios registrados (sin exponer `clave`).

**Respuesta `200 OK`:**
```json
{
  "ok": true,
  "data": {
    "users": [
      {
        "id": "...",
        "nombre": "Administrador",
        "apellido": "Sistema",
        "login": "admin",
        "rol": "admin",
        "createdAt": "2026-11-30T23:40:00.000Z"
      }
    ]
  }
}
```

#### `GET /api/users/:id`
Obtiene un usuario específico por su `id`.

**Errores:** `404 USER_NOT_FOUND`.

#### `POST /api/users`
Registra un nuevo usuario (corresponde a "ingresar usuarios" en la ventana de administrador).

**Body:**
```json
{
  "nombre": "Ana",
  "apellido": "Gómez",
  "login": "anag",
  "clave": "password1",
  "rol": "player"
}
```
*(El campo `rol` es opcional; por defecto es `"player"`. Valores válidos: `"player"` | `"admin"`.)*

**Respuesta `201 Created`:**
```json
{
  "ok": true,
  "data": {
    "user": {
      "id": "c7b8e8c0-...",
      "nombre": "Ana",
      "apellido": "Gómez",
      "login": "anag",
      "rol": "player",
      "createdAt": "2026-11-30T23:40:00.000Z"
    }
  }
}
```

**Errores:**
- `400 VALIDATION_ERROR`: Campos obligatorios faltantes o longitud inválida (`login >= 3`, `clave >= 4`).
- `409 LOGIN_TAKEN`: El `login` ya existe.

#### `DELETE /api/users/:id`
Elimina un usuario por su `id` (corresponde a "borrar usuarios" en la ventana de administrador).

**Respuesta `200 OK`:**
```json
{
  "ok": true,
  "data": {
    "deleted": {
      "id": "c7b8e8c0-...",
      "nombre": "Ana",
      "apellido": "Gómez",
      "login": "anag",
      "rol": "player",
      "createdAt": "2026-11-30T23:40:00.000Z"
    }
  }
}
```

**Errores:**
- `400 CANNOT_DELETE_SELF`: El administrador no puede eliminar su propia cuenta activa.
- `404 USER_NOT_FOUND`: Usuario no encontrado.

---

### 4.4 Control de la Partida (`/api/game`)

#### `GET /api/game/state`
Devuelve el estado completo actual de la sala y del tablero. **Requiere JWT.**

#### `POST /api/game/join`
Alternativa HTTP a `game:join` por Socket.IO para unirse a la sala de espera. **Requiere JWT.**

**Body (opcional):**
```json
{
  "preferredColor": "red"
}
```
*(Colores válidos: `"red"`, `"blue"`, `"yellow"`, `"green"`. Si no se envía o ya está ocupado, el servidor asigna el siguiente libre).*

#### `POST /api/game/leave`
Alternativa HTTP a `game:leave` para salir de la sala de espera. **Requiere JWT.**

#### `POST /api/game/start` *(Solo Admin)*
Inicia la partida con los jugadores presentes en la sala de espera (mínimo **2**, máximo **4**). Emite automáticamente `game:started` y `game:state` a todos los sockets conectados.

**Respuesta `200 OK`:** `{ "ok": true, "data": { "state": { ... } } }`

**Errores:**
- `400 NOT_ENOUGH_PLAYERS`: Hay menos de 2 jugadores en sala.
- `409 INVALID_GAME_STATE`: La sala no está en estado `"waiting"` (debe ejecutarse `/api/game/reset` primero si la partida anterior ya terminó o fue detenida).

#### `POST /api/game/stop` *(Solo Admin)*
Detiene la partida en curso. Emite `game:stopped` y `game:state` a todos los clientes y guarda el registro de puntajes en `data/scores.json`.

**Body (opcional):**
```json
{
  "saveScore": true,
  "reason": "Detenida por el administrador"
}
```

**Respuesta `200 OK`:**
```json
{
  "ok": true,
  "data": {
    "state": { ... },
    "matchRecord": { ... }
  }
}
```

#### `POST /api/game/reset` *(Solo Admin)*
Reinicia la sala al estado `"waiting"` para preparar una nueva partida (solo cuando la partida no está en `"playing"`).

**Body (opcional):**
```json
{
  "keepPlayers": false
}
```
*(Si `keepPlayers: true`, conserva a los jugadores actuales en la sala de espera con sus fichas reiniciadas en base).*

---

### 4.5 Puntajes e Historial Persistente (`/api/scores`)
> Todos los endpoints de esta sección **requieren JWT** (accesibles tanto para jugadores como para el administrador). Los datos se persisten en `data/scores.json`.

#### `GET /api/scores/matches`
Devuelve el historial de partidas guardadas (de la más reciente a la más antigua).

**Query params opcionales:**
- `limit`: Entero positivo (ej. `?limit=10`).
- `status`: `"finished"` o `"stopped"`.

**Respuesta `200 OK`:**
```json
{
  "ok": true,
  "data": {
    "matches": [
      {
        "matchId": "7f3a...",
        "status": "finished",
        "startedAt": "2026-11-30T23:45:00.000Z",
        "endedAt": "2026-11-30T23:58:12.000Z",
        "totalTurns": 48,
        "winner": {
          "userId": "u1",
          "login": "anag",
          "nombre": "Ana",
          "apellido": "Gómez",
          "color": "red"
        },
        "players": [
          {
            "position": 1,
            "userId": "u1",
            "login": "anag",
            "nombre": "Ana",
            "apellido": "Gómez",
            "color": "red",
            "tokensFinished": 4,
            "captures": 2,
            "score": 874
          }
        ]
      }
    ]
  }
}
```

#### `GET /api/scores/matches/:matchId`
Obtiene el detalle completo de una partida específica.

#### `GET /api/scores/leaderboard`
Devuelve la tabla de posiciones global agregada de todas las partidas históricas (ordenada por victorias, puntaje total y fichas en meta).

**Respuesta `200 OK`:**
```json
{
  "ok": true,
  "data": {
    "leaderboard": [
      {
        "userId": "u1",
        "login": "anag",
        "nombre": "Ana",
        "apellido": "Gómez",
        "gamesPlayed": 3,
        "wins": 2,
        "totalScore": 2150,
        "totalCaptures": 5,
        "totalTokensFinished": 10
      }
    ]
  }
}
```

#### `GET /api/scores/players/:userId`
Devuelve las estadísticas acumuladas y el arreglo de partidas disputadas por un jugador específico.

---

## 5. Protocolo Socket.IO (Tiempo Real)

Al conectarse con un JWT válido, el servidor envía inmediatamente el evento `game:state` con el estado actual.

### 5.1 Eventos Cliente → Servidor
Todos los eventos aceptan un callback de confirmación opcional (`ack`) que responde con `{ ok: true, data }` o `{ ok: false, error: { code, message } }`.

| Evento | Payload | Descripción |
|---|---|---|
| `game:sync` | *(ninguno)* | Solicita el estado completo actual del juego. |
| `game:join` | `{ preferredColor?: "red"\|"blue"\|"yellow"\|"green" }` *(opcional)* | Une al usuario a la sala de espera (o lo reconecta si ya pertenece a la partida activa). |
| `game:leave` | *(ninguno)* | Sale de la sala de espera o marca desconexión si la partida ya está en curso. |
| `game:roll` | *(ninguno)* | Lanza el dado (solo si es tu turno y `currentTurn.phase === "roll"`). |
| `game:move` | `{ tokenId: 0 \| 1 \| 2 \| 3 }` | Mueve la ficha indicada (solo si es tu turno y `currentTurn.phase === "move"`). |

**Ejemplo de uso en cliente:**
```js
// Unirse a la sala
socket.emit('game:join', { preferredColor: 'red' }, (res) => {
  if (!res.ok) console.error(res.error.message);
});

// Lanzar el dado
socket.emit('game:roll', (res) => {
  if (res.ok) {
    console.log('Dado:', res.data.diceValue, 'Movimientos válidos:', res.data.validMoves);
  }
});

// Mover la ficha 0
socket.emit('game:move', { tokenId: 0 }, (res) => {
  if (!res.ok) console.error(res.error.message);
});
```

### 5.2 Eventos Servidor → Cliente (Broadcast)

| Evento | Payload | Cuándo se emite |
|---|---|---|
| `game:state` | Objeto `GameState` completo | Al conectarse y tras cualquier cambio de sala, turno o movimiento. |
| `game:started` | Objeto `GameState` | Cuando el administrador inicia la partida (`POST /api/game/start`). |
| `game:stopped` | `{ reason, matchRecord, state }` | Cuando el administrador detiene la partida (`POST /api/game/stop`). |
| `game:diceRolled` | `{ userId, login, color, diceValue, validMoves, autoPassed, reason, state }` | Cada vez que un jugador lanza el dado. Si `autoPassed: true`, `reason` será `"NO_VALID_MOVES"` o `"THREE_CONSECUTIVE_SIXES"`. |
| `game:tokenMoved` | `{ userId, login, color, diceValue, tokenId, from, to, captured, reachedFinish, extraTurn, hasWon, state }` | Cada vez que una ficha es movida. `captured` lista las fichas rivales devueltas a base. |
| `game:finished` | `{ winner, matchRecord, state }` | Cuando un jugador lleva sus 4 fichas a la meta y gana la partida. |
| `game:error` | `{ code, message }` | Solo al socket solicitante cuando ocurre un error en una acción. |

---

## 6. Modelo del Tablero de Ludo (Guía para el Frontend)

El servidor es la **única fuente de verdad** sobre posiciones, reglas y turnos. El frontend solo debe renderizar `state.players[].tokens` y habilitar los botones según `state.currentTurn` y `state.validMoves`.

### 6.1 Distribución de Colores (Sentido Horario)
Acorde al diagrama del enunciado:
1. **`red`** (esquina inferior izquierda) — Casilla de salida: `0`
2. **`blue`** (esquina superior izquierda) — Casilla de salida: `13`
3. **`yellow`** (esquina superior derecha) — Casilla de salida: `26`
4. **`green`** (esquina inferior derecha) — Casilla de salida: `39`

### 6.2 Estructura de cada Ficha (`token`)
Cada jugador tiene 4 fichas (`tokenId`: `0`, `1`, `2`, `3`) con los siguientes campos:

```json
{
  "tokenId": 0,
  "zone": "track",
  "progress": 14,
  "boardIndex": 14,
  "homeIndex": null
}
```

| `zone` | `progress` | `boardIndex` | `homeIndex` | Cómo dibujarla en el frontend |
|---|---|---|---|---|
| `"base"` | `-1` | `null` | `null` | En la base/casa del color del jugador (slot `tokenId`). |
| `"track"` | `0..50` | `0..51` | `null` | En la casilla `boardIndex` del circuito exterior de 52 casillas. |
| `"home_stretch"` | `51..55` | `null` | `0..4` | En la casilla `homeIndex` (0 = entrada, 4 = antes de meta) del pasillo privado del color. |
| `"finished"` | `56` | `null` | `null` | En el triángulo central de meta del color del jugador. |

### 6.3 Casillas Seguras (Sin Captura)
Índices absolutos `boardIndex` protegidos contra captura:
`[0, 8, 13, 21, 26, 34, 39, 47]` (también enviados en `state.boardConfig.safeSquares`).

### 6.4 Reglas Implementadas en el Motor
- **Mínimo 2, máximo 4 jugadores.**
- **Salir de la base**: Requiere sacar `6`.
- **Captura**: Si una ficha cae en una casilla `track` no segura ocupada por fichas rivales, estas vuelven a `"base"` y el jugador obtiene un turno extra.
- **Turno extra**: Al sacar `6`, capturar una ficha rival o llevar una ficha a la meta (`"finished"`).
- **Tres 6 consecutivos**: Al tercer `6` seguido se pierde el turno automáticamente (`reason: "THREE_CONSECUTIVE_SIXES"`).
- **Sin movimientos válidos**: El turno pasa automáticamente al siguiente jugador (`reason: "NO_VALID_MOVES"`).
- **Llegada exacta**: Para entrar a la meta (`progress === 56`) se requiere tirada exacta.
- **Fórmula de Puntaje** (persistida en `data/scores.json`):
  $$\text{Puntaje} = (\text{fichasEnMeta} \times 100) + (\text{capturas} \times 25) + (\text{esGanador} \ ? \ 200 : 0) + \sum \text{progresoPositivo}$$

---

## 7. Flujo Típico de Integración

### Flujo de la Aplicación de Administrador (Servidor)
1. `POST /api/auth/login` con credenciales de admin (`admin` / `admin123`).
2. Gestionar usuarios con `GET /api/users`, `POST /api/users`, `DELETE /api/users/:id`.
3. Opcionalmente conectar un socket de admin para observar en vivo `game:state` (jugadores conectados en sala).
4. Cuando haya entre 2 y 4 jugadores en sala, llamar `POST /api/game/start`.
5. Si desea interrumpir la partida, llamar `POST /api/game/stop`.
6. Para preparar una nueva partida, llamar `POST /api/game/reset`.

### Flujo de la Aplicación Cliente (Jugador)
1. Pantalla de Login → `POST /api/auth/login` → guardar `token` y `user`.
2. Conectar Socket.IO con `{ auth: { token } }`.
3. Escuchar `game:state`, `game:started`, `game:diceRolled`, `game:tokenMoved`, `game:finished`, `game:stopped`.
4. Emitir `game:join` para entrar a la sala de espera.
5. Cuando `state.status === "playing"` y `state.currentTurn.userId === user.id`:
   - Si `state.currentTurn.phase === "roll"`: habilitar botón **Lanzar Dado** → emitir `game:roll`.
   - Si `state.currentTurn.phase === "move"`: resaltar las fichas presentes en `state.validMoves` → al hacer clic en una ficha válida, emitir `game:move` con `{ tokenId }`.
6. Consultar historial y ranking en cualquier momento con `GET /api/scores/leaderboard` y `GET /api/scores/matches`.
