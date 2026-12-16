const { app, BrowserWindow, ipcMain, Menu, nativeImage } = require('electron');
const path = require('path');
const os = require('os');
const fs = require('fs');
const { pathToFileURL } = require('url');
const pkg = require('./package.json');

const APP_ICON_PATH = path.join(__dirname, 'src', 'shared', 'logo-ludo-link.png');
const BACKEND_ENTRY_FILE = path.join('src', 'server.js');

function getAppMode() {
    const modeArg = process.argv.find((arg) => arg.startsWith('--mode='));
    if (modeArg) return modeArg.split('=')[1];
    if (process.env.LUDO_MODE) return process.env.LUDO_MODE;
    if (pkg.ludoMode) return pkg.ludoMode;
    return 'client';
}

if (process.platform === 'win32') {
    const mode = getAppMode();
    app.setAppUserModelId(
        mode === 'server' ? 'com.ucab.ludolink.server' : 'com.ucab.ludolink.client'
    );
}

function getLocalIPv4Addresses() {
    const interfaces = os.networkInterfaces();
    const results = [];

    for (const [name, ifaceList] of Object.entries(interfaces)) {
        for (const iface of ifaceList || []) {
            if (iface.family === 'IPv4' && !iface.internal) {
                results.push({ adapter: name, address: iface.address });
            }
        }
    }
    // Prioriza la subred del laboratorio 192.168.10.x si existe
    return results.sort((a, b) =>
        a.address.startsWith('192.168.10.') ? -1 : b.address.startsWith('192.168.10.') ? 1 : 0
    );
}

let serverStatus = { running: false, port: 3000, error: null };

async function startEmbeddedBackend() {
    const backendDir = app.isPackaged
        ? path.join(process.resourcesPath, 'backend')
        : path.join(__dirname, '..', 'backend');

    const entryPath = path.join(backendDir, BACKEND_ENTRY_FILE);

    if (!fs.existsSync(entryPath)) {
        serverStatus = {
            running: false,
            port: 3000,
            error: `No se encontró el archivo del servidor en: ${entryPath}`
        };
        return;
    }

    try {
        process.chdir(backendDir);
        await import(pathToFileURL(entryPath).href);
        serverStatus = { running: true, port: 3000, error: null };
    } catch (err) {
        serverStatus = {
            running: false,
            port: 3000,
            error: err.code === 'EADDRINUSE'
                ? 'El puerto 3000 ya está en uso por otra instancia.'
                : err.message
        };
    }
}

async function createWindow() {
    const mode = getAppMode();
    const isServer = mode === 'server';

    if (isServer) {
        await startEmbeddedBackend();
    }

    Menu.setApplicationMenu(null);

    const appIcon = nativeImage.createFromPath(APP_ICON_PATH);

    const win = new BrowserWindow({
        width: isServer ? 1200 : 1150,
        height: isServer ? 800 : 780,
        minWidth: 960,
        minHeight: 680,
        icon: appIcon,
        title: isServer ? 'LUDO LINK — Servidor y Administración' : 'LUDO LINK — Cliente Jugador',
        backgroundColor: '#0d0f2b',
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false
        }
    });

    const viewPath = isServer
        ? path.join(__dirname, 'src', 'server', 'server.html')
        : path.join(__dirname, 'src', 'client', 'client.html');

    win.loadFile(viewPath);
}

ipcMain.handle('get-system-info', () => ({
    mode: getAppMode(),
    ips: getLocalIPv4Addresses(),
    serverStatus
}));

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});