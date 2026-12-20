import type { OledProject } from './types';

const DATABASE = 'oled-local';
const STORE = 'projects';
const ACTIVE_KEY = 'autosave';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open local project storage.'));
  });
}

export async function saveProject(project: OledProject) {
  if (window.oledDesktop) {
    await window.oledDesktop.autosave(project);
    return;
  }
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE, 'readwrite');
      const store = transaction.objectStore(STORE);
      store.put(project, ACTIVE_KEY);
      store.put(project, `project:${project.id}`);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('Could not save the project locally.'));
      transaction.onabort = () => reject(transaction.error ?? new Error('Project save was aborted.'));
    });
  } finally { database.close(); }
}

export async function loadProject(): Promise<OledProject | null> {
  if (window.oledDesktop) return window.oledDesktop.loadAutosave();
  const database = await openDatabase();
  try {
    return await new Promise<OledProject | null>((resolve, reject) => {
      const request = database.transaction(STORE, 'readonly').objectStore(STORE).get(ACTIVE_KEY);
      request.onsuccess = () => resolve((request.result as OledProject | undefined) ?? null);
      request.onerror = () => reject(request.error ?? new Error('Could not load the saved project.'));
    });
  } finally { database.close(); }
}

export async function listProjects(): Promise<OledProject[]> {
  if (window.oledDesktop) return (await window.oledDesktop.listProjects()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const database = await openDatabase();
  const projects = await new Promise<OledProject[]>((resolve, reject) => {
    const request = database.transaction(STORE, 'readonly').objectStore(STORE).getAll();
    request.onsuccess = () => {
      const unique = new Map<string, OledProject>();
      (request.result as OledProject[]).filter((value) => value?.format === 'oledlocal').forEach((value) => unique.set(value.id, value));
      resolve([...unique.values()]);
    };
    request.onerror = () => reject(request.error ?? new Error('Could not list locally saved projects.'));
  });
  database.close();
  return projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function downloadFile(name: string, content: string, type = 'application/json') {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}
