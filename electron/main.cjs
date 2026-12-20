const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const { randomUUID } = require('node:crypto');

async function writeProjectFile(file, content) {
  const temporaryFile = `${file}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(temporaryFile, content, 'utf8');
    await fs.rename(temporaryFile, file);
  } catch (error) {
    await fs.rm(temporaryFile, { force: true }).catch((cleanupError) => {
      console.error('Could not remove incomplete autosave file:', cleanupError);
    });
    throw error;
  }
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1050,
    minHeight: 700,
    backgroundColor: '#090b10',
    title: 'OLED LOCAL',
    icon: path.join(__dirname, 'app.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  if (!app.isPackaged) {
    window.loadURL(process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:5173');
  } else {
    window.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

app.whenReady().then(() => {
  let autosaveQueue = Promise.resolve();
  ipcMain.handle('project:autosave', async (_event, project) => {
    const serialized = JSON.stringify(project);
    autosaveQueue = autosaveQueue.catch(() => undefined).then(async () => {
      const userData = app.getPath('userData');
      const projectsDirectory = path.join(userData, 'projects');
      await fs.mkdir(projectsDirectory, { recursive: true });
      await writeProjectFile(path.join(projectsDirectory, `${project.id}.oledlocal`), serialized);
      await writeProjectFile(path.join(userData, 'autosave.oledlocal'), serialized);
    });
    await autosaveQueue;
    return true;
  });
  ipcMain.handle('project:load-autosave', async () => {
    const file = path.join(app.getPath('userData'), 'autosave.oledlocal');
    try {
      return JSON.parse(await fs.readFile(file, 'utf8'));
    } catch (error) {
      if (error && error.code === 'ENOENT') return null;
      throw error;
    }
  });
  ipcMain.handle('project:list', async () => {
    const directory = path.join(app.getPath('userData'), 'projects');
    try {
      const files = await fs.readdir(directory);
      return await Promise.all(files.filter((file) => file.endsWith('.oledlocal')).map(async (file) => {
        return JSON.parse(await fs.readFile(path.join(directory, file), 'utf8'));
      }));
    } catch (error) {
      if (error && error.code === 'ENOENT') return [];
      throw error;
    }
  });
  ipcMain.handle('project:save-as', async (_event, project) => {
    const result = await dialog.showSaveDialog({
      defaultPath: `${project.name || 'untitled'}.oledlocal`,
      filters: [{ name: 'OLED LOCAL Project', extensions: ['oledlocal'] }]
    });
    if (result.canceled || !result.filePath) return null;
    await fs.writeFile(result.filePath, JSON.stringify(project), 'utf8');
    return result.filePath;
  });
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
