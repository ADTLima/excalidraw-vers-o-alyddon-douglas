import Dexie, { Table } from "dexie";
import type { AppState, BinaryFiles } from "@excalidraw/excalidraw/types";
import type { NonDeletedExcalidrawElement } from "@excalidraw/element/types";

export interface User {
  id?: number;
  email: string;
  password?: string; // Em um app local real, poderíamos omitir ou usar hash
  username: string;
  createdAt: number;
}

export interface DBProject {
  id: string;
  userId: number;
  name: string;
  updatedAt: number;
}

export interface DBDrawing {
  id: string;
  projectId: string;
  userId: number;
  name: string;
  elements: readonly NonDeletedExcalidrawElement[];
  appState: Partial<AppState>;
  files: BinaryFiles;
  updatedAt: number;
}

export class ExcalidrawDB extends Dexie {
  users!: Table<User>;
  projects!: Table<DBProject>;
  drawings!: Table<DBDrawing>;

  constructor() {
    super("ExcalidrawDatabase");
    this.version(1).stores({
      users: "++id, email",
      projects: "id, userId, updatedAt, [userId+id]",
      drawings: "id, projectId, userId, updatedAt, [userId+projectId]",
    });
  }
}

export const db = new ExcalidrawDB();

db.on("ready", () => {
  console.log("Banco de Dados IndexedDB pronto.");
});

// Função para garantir usuário admin padrão
export const seedAdminUser = async () => {
  const adminEmail = "admin@example";
  const existing = await db.users.where("email").equals(adminEmail).first();
  
  if (!existing) {
    await db.users.add({
      email: adminEmail,
      username: "Administrador",
      password: "admin123",
      createdAt: Date.now(),
    });
    console.log("Usuário admin padrão criado.");
  }
};
