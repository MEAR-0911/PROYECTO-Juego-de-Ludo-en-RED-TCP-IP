# Guía de Despliegue y Pruebas en Red LAN — Proyecto Juego de Ludo (TCP/IP)

Guía práctica para probar el backend con el frontend de pruebas sobre un switch (Cisco 2950-24) y preparar el despliegue final en el laboratorio de redes cumpliendo con los requisitos del enunciado.

---

## 1. Frontend de Pruebas (Testing Rápido en LAN)

Los archivos del frontend de pruebas están ubicados en `backend/public/` y se sirven automáticamente desde el backend sin depender de Internet ni CDNs externos:

- **Consola de Administrador (`Server0`)**: `http://localhost:3000/admin.html`
  - Login admin por defecto: `admin` / `admin123`
  - Gestión de usuarios (listar, crear, borrar)
  - Control de partida (`Iniciar`, `Detener`, `Reiniciar`)
  - Monitor en tiempo real de jugadores conectados, tablero 15×15 e historial de partidas
- **Cliente Jugador (`Cliente 1..4`)**: `http://<IP_DEL_SERVIDOR>:3000/client.html`
  - Campo editable de dirección del servidor (`http://<IP_DEL_SERVIDOR>:3000`) + botón **Probar Conexión (`/api/health`)** con latencia en ms
  - Login de usuario, estado del Socket.IO (con botón de desconectar/reconectar para pruebas), selección de color, tablero 15×15 interactivo, dado, ranking y log de eventos
- **Simulador Local (3 jugadores en una sola pestaña)**: `http://localhost:3000/index.html`

### Flujo Rápido de Prueba sobre el Switch
1. En **Server0**:
   ```bash
   cd backend
   npm start
   ```
   Anota la dirección IPv4 LAN que imprime el servidor en consola (ej. `http://192.168.10.10:3000`).
2. En **Server0**, abre `http://localhost:3000/admin.html`, inicia sesión como `admin` / `admin123` y crea entre 2 y 4 jugadores.
3. En cada laptop cliente (**Cliente 1..4**), abre `http://<IP_DEL_SERVIDOR>:3000/client.html`, haz clic en **Probar Conexión**, inicia sesión y pulsa **Unirse a Sala**.
4. En **Server0** (`admin.html`), pulsa **▶ Iniciar Partida** y prueba los turnos, lanzamientos de dado, capturas y desconexiones/reconexiones a través del switch.

---

## 2. Configuración de Red y Switch (Laboratorio)

Un switch **Cisco 2950-24** opera en **Capa 2** (no incluye servidor DHCP ni salida a Internet por defecto). Configura direcciones **IPv4 estáticas** en la misma subred `/24` en todos los equipos conectados por Ethernet:

| Equipo | Rol | IPv4 Estática | Máscara de Subred | Puerta de Enlace |
| :--- | :--- | :--- | :--- | :--- |
| **Server0** | Backend + Consola Admin | `192.168.10.10` | `255.255.255.0` | *(dejar vacío)* |
| **Cliente 1** | Jugador 1 (Rojo) | `192.168.10.11` | `255.255.255.0` | *(dejar vacío)* |
| **Cliente 2** | Jugador 2 (Azul) | `192.168.10.12` | `255.255.255.0` | *(dejar vacío)* |
| **Cliente 3** | Jugador 3 (Amarillo) | `192.168.10.13` | `255.255.255.0` | *(dejar vacío)* |
| **Cliente 4** | Jugador 4 (Verde) | `192.168.10.14` | `255.255.255.0` | *(dejar vacío)* |

### Configuración del Switch Cisco 2950-24
- Todos los puertos conectados deben estar en la misma VLAN (por defecto `VLAN 1`, modo acceso y activos).
- Un switch recién reiniciado funciona de fábrica tras ~30 segundos de convergencia STP (opcionalmente, se puede habilitar `spanning-tree portfast` en los puertos de acceso para conexión inmediata).

### Reglas de Firewall en `Server0`
El backend ya escucha en `0.0.0.0:3000` (`backend/src/config/env.js`), pero el firewall del sistema operativo suele bloquear el tráfico entrante por defecto. Abre el puerto **TCP 3000** en `Server0`:

- **Windows (PowerShell como Administrador):**
  ```powershell
  netsh advfirewall firewall add rule name="Ludo Server TCP 3000" dir=in action=allow protocol=TCP localport=3000
  ```
- **Linux (Ubuntu/Debian con `ufw`):**
  ```bash
  sudo ufw allow 3000/tcp
  ```
- **Linux (Fedora/RHEL con `firewalld`):**
  ```bash
  sudo firewall-cmd --add-port=3000/tcp
  ```

### Verificación de Conectividad Básica
Antes de abrir la aplicación, verifica desde cada cliente:
```bash
ping 192.168.10.10
```
Una vez que el `ping` responda, verifica el puerto 3000 usando el botón **Probar Conexión (`/api/health`)** o `curl http://192.168.10.10:3000/api/health`.

---

## 3. Estrategia de Empaquetado para la Entrega Final (16 de diciembre de 2026)

> **Recordatorio de la Regla #2 del enunciado:**
> *"El proyecto **no deberá ser Web**, debe entregar los archivos de las aplicaciones cliente servidor **tanto ejecutables como códigos**."*
>
> El frontend HTML en `backend/public/` sirve para **probar el backend y los switches**, pero la entrega final debe ejecutarse como **aplicaciones de escritorio nativas (ejecutables + código fuente)**, no en un navegador web.

Dado que el backend ya usa persistencia local en archivos JSON (`backend/data/users.json` y `backend/data/scores.json`) sin requerir base de datos externa, existen dos opciones óptimas:

### Opción A: Electron (`electron-builder`) — Recomendada si el frontend usa JS/HTML/React o como plan de respaldo
- **Ejecutable Servidor (`LudoServer.exe` / `.AppImage`)**: Ventana de escritorio Electron que inicia el servidor Node.js automáticamente en el proceso principal (`0.0.0.0:3000`), muestra la IP LAN del servidor y presenta la ventana de Administrador.
- **Ejecutable Cliente (`LudoClient.exe` / `.AppImage`)**: Ventana de escritorio Electron con la pantalla de conexión/login, tablero de Ludo y controles de juego vía `socket.io-client`.
- **Ventajas**: Cumple el requisito de no ser Web, genera ejecutables independientes offline (no requiere instalar Node.js en las PCs del laboratorio) y reutiliza todo el protocolo REST + Socket.IO actual.

### Opción B: Cliente Nativo (Python / Java / C#) + Servidor Node.js
- **Frontend (Cliente + Admin)**: Compilar a ejecutables independientes:
  - **Python (Tkinter / PyQt)**: `PyInstaller --onefile`
  - **Java (JavaFX / Swing)**: `jpackage` o `.jar` ejecutable
  - **C# (WPF / WinForms)**: `dotnet publish --self-contained`
- **Backend en `Server0`**: Ejecutar en laptop propia con Node.js instalado (`npm start`), o empacar con Node.js portable + script `start-server.bat` / `start-server.sh` (o binario único con `@yao-pkg/pkg`) para correr offline en cualquier PC del laboratorio.

---

## 4. Checklist para el Día de la Prueba en el Laboratorio

- [ ] **Traer laptops propias** si es posible (evita bloqueos de permisos de administrador al cambiar IP estática o firewall en las PCs del laboratorio).
- [ ] **Desactivar el Wi-Fi** en todas las máquinas durante la prueba para que el tráfico LAN salga únicamente por la interfaz Ethernet conectada al switch.
- [ ] **Verificar `ping`** entre todos los clientes y `Server0` (`192.168.10.10`).
- [ ] **Verificar firewall** (puerto TCP `3000` abierto en `Server0`).
- [ ] **Llevar respaldo en pendrive (USB)** con:
  - Ejecutables listos para correr offline (`LudoServer` y `LudoClient`).
  - Código fuente completo y comentado (backend + frontend).
  - Informe impreso/digital con diagramas de flujo y capturas explicadas.
- [ ] **Limpiar datos de prueba previos** (`backend/data/scores.json`) antes de la evaluación si se desea iniciar con historial limpio.
- [ ] **Probar una partida completa** (login, creación/borrado de usuario, inicio, turnos, capturas, desconexión/reconexión y fin/detención) antes de la presentación.
