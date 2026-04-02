import { db, User as DBUser, DBProject, DBDrawing } from "./db";
import type { AppState, BinaryFiles } from "@excalidraw/excalidraw/types";
import type { NonDeletedExcalidrawElement } from "@excalidraw/element/types";
const API_URL = 'http://localhost:4000/api';
let lastMySQLSync = 0; // Timestamp para evitar syncs excessivos (throttle)
const SYNC_COOLDOWN = 60000; // 60 segundos

export interface Project extends DBProject {}
export interface SavedDrawing extends DBDrawing {}

// --- MIGRATION LOGIC ---

export const migrateFromLocalStorage = async (userId: number) => {
  const PROJECTS_STORAGE_KEY = "excalidraw-projects";
  const GALLERY_STORAGE_KEY = "excalidraw-gallery-v2";

  const localProjects = localStorage.getItem(PROJECTS_STORAGE_KEY);
  if (localProjects) {
    const projects: any[] = JSON.parse(localProjects);
    for (const p of projects) {
        const exists = await db.projects.get(p.id);
        if (!exists) {
            await db.projects.add({ ...p, userId });
        }
    }
    localStorage.removeItem(PROJECTS_STORAGE_KEY);
  }

  const localGallery = localStorage.getItem(GALLERY_STORAGE_KEY);
  if (localGallery) {
    const drawings: any[] = JSON.parse(localGallery);
    for (const d of drawings) {
        const exists = await db.drawings.get(d.id);
        if (!exists) {
            await db.drawings.add({ ...d, userId });
        }
    }
    localStorage.removeItem(GALLERY_STORAGE_KEY);
  }
};

// --- PROJECTS ---

export const getProjects = async (userId: number): Promise<Project[]> => {
  const now = Date.now();
  console.log(`[GALLERY_DEBUG] getProjects para o usuário ${userId}...`);
  
  try {
    const localProjects = await db.projects.where("userId").equals(userId).reverse().sortBy("updatedAt");
    
    // SÓ buscar do MySQL se o cache estiver vazio OU já passou o tempo de cooldown
    const shouldSync = localProjects.length === 0 || (now - lastMySQLSync > SYNC_COOLDOWN);
    
    if (shouldSync) {
      lastMySQLSync = now;
      const mysqlUrl = `${API_URL}/projects/${userId}`;
      console.log(`[GALLERY_DEBUG] Sincronizando com MySQL: ${mysqlUrl}`);
      
      const response = await fetch(mysqlUrl).catch(err => {
        console.warn("[GALLERY_DEBUG] MySQL indisponível:", err.message);
        return null;
      });

      if (response && response.ok) {
        const remoteProjects = await response.json();
        console.log(`[GALLERY_DEBUG] ${remoteProjects.length} projetos sincronizados.`);
        
        // Sincronizar localmente se estivermos com cache vazio
        if (localProjects.length === 0 && remoteProjects.length > 0) {
          for (const p of remoteProjects) {
            await db.projects.put(p);
          }
          return remoteProjects;
        }
      }
    }

    return localProjects;
  } catch (error) {
    console.error("[GALLERY_DEBUG] Erro ao carregar projetos:", error);
    return [];
  }
};

export const saveProject = async (userId: number, project: { id?: string; name: string }): Promise<Project[]> => {
  try {
    const now = Date.now();
    const id = project.id || "proj-" + now.toString();
    const projectToSave = {
      ...project,
      id,
      userId,
      updatedAt: now,
    };
    
    await db.projects.put(projectToSave);

    // Sincronizar com MySQL
    try {
      await fetch(`${API_URL}/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(projectToSave)
      });
    } catch (err) {
      console.warn("Falha ao sincronizar projeto com MySQL:", err);
    }

    return getProjects(userId);
  } catch (e) {
    console.error("Erro ao salvar projeto no DB:", e);
    return [];
  }
};

export const deleteProject = async (userId: number, id: string): Promise<Project[]> => {
  console.log(`[GALLERY_DEBUG] Iniciando exclusão BACKEND-FIRST para Projeto: ${id}`);
  try {
    // 1. Deletar no MySQL via fetch PRIMEIRO
    const mysqlUrl = `${API_URL}/projects/${userId}/${id}`;
    console.log(`[GALLERY_DEBUG] Enviando DELETE para Node: ${mysqlUrl}`);
    
    const response = await fetch(mysqlUrl, { method: 'DELETE' }).catch(err => {
      throw new Error(`Erro de conexão com o servidor Node: ${err.message}`);
    });
    
    if (!response.ok) {
       const errData = await response.json().catch(() => ({}));
       throw new Error(`O servidor Node recusou a exclusão: ${errData.error || response.statusText}`);
    }

    console.log(`[GALLERY_DEBUG] Node confirmou exclusão no MySQL. Removendo localmente...`);

    // 2. Deletar localmente via Dexie APENAS SE o MySQL confirmou
    await db.projects.delete(id);
    await db.drawings.where("projectId").equals(id).delete();
    
    console.log(`[GALLERY_DEBUG] Projeto ${id} removido com sucesso de todas as bases.`);

    // Retornar a lista atualizada (fará um novo getProjects que respeita o throttle)
    return getProjects(userId);
  } catch (e: any) {
    console.error("[GALLERY_DEBUG] Falha na cadeia de exclusão:", e);
    throw e; // Lançar o erro para o UI capturar e mostrar no window.alert
  }
};

// --- DRAWINGS ---

export const getProjectDrawings = async (userId: number, projectId: string): Promise<SavedDrawing[]> => {
  try {
    const drawings = await db.drawings
      .where({ userId, projectId })
      .reverse()
      .sortBy("updatedAt");

    // Se estiver vazio localmente (cache limpo), busca do MySQL
    if (drawings.length === 0) {
      const response = await fetch(`${API_URL}/drawings/${userId}/${projectId}`);
      if (response.ok) {
        const remoteDrawings = await response.json();
        
        // HIGHLIGHT: Sanitização extra no carregamento
        const sanitized = remoteDrawings.map((d: any) => ({
          ...d,
          elements: typeof d.elements === 'string' ? JSON.parse(d.elements) : (d.elements || []),
          appState: typeof d.appState === 'string' ? JSON.parse(d.appState) : (d.appState || {}),
          files: typeof d.files === 'string' ? JSON.parse(d.files) : (d.files || {})
        }));

        for (const d of sanitized) {
          await db.drawings.put(d);
        }
        return sanitized;
      }
    }

    return drawings;
  } catch (error) {
    console.error("Erro ao carregar desenhos do DB:", error);
    return [];
  }
};

export const saveToGallery = async (userId: number, drawing: Omit<SavedDrawing, "id" | "updatedAt"> & { id?: string }) => {
  try {
    const now = Date.now();
    
    // Procura se já existe um desenho para este projeto específico
    const existing = await db.drawings.where({ userId, projectId: drawing.projectId }).first();
    const id = existing ? existing.id : (drawing.id || "draw-" + now.toString());
    
    // SANITIZAÇÃO AGRESSIVA: Removemos propriedades que pesam muito e mudam a cada frame
    const sanitizedAppState: any = { ...drawing.appState };
    const propsToRemove = [
      "collaborators", "cursorButton", "cursorX", "cursorY", 
      "lastPointerDownWith", "multiElement", "resizingElement", 
      "selectionElement", "startElement", "suggestedBindings",
      "toast", "userToFollow", "activeEmbeddable", "draggingElement",
      "editingElement", "isResizing", "isRotating", "isSorting"
    ];
    propsToRemove.forEach(prop => delete sanitizedAppState[prop]);


    // 1. EXTRAÇÃO DIRETA (Já foi normalizado no App.tsx)
    const rawFiles = drawing.files || {};
    const cleanFiles: any = {};
    
    // Filtro Universal v21: Aceita qualquer ID que tenha dados válidos (inclusive {version})
    Object.entries(rawFiles).forEach(([id, fileData]) => {
      // v31: Bloqueio rigoroso de IDs genéricos ou defeituosos
      const isBadId = !id || id === "{version}" || id === "undefined" || id === "null" || id.length < 5;
      
      if (!isBadId) {
        cleanFiles[id] = fileData;
      } else {
        console.warn(`[V31_GALLERY] ID proibido descartado do Sync MySQL: "${id}"`);
      }
    });

    const drawingToSave = {
      ...drawing,
      id,
      userId,
      appState: sanitizedAppState,
      files: cleanFiles,
      updatedAt: now,
    } as DBDrawing;

    const fileCount = Object.keys(cleanFiles).length;
    
    // SINCRONIZAÇÃO TOTAL (v20): Removida trava de segurança. Salvamos sempre no MySQL.
    const imageElements = drawing.elements?.filter(el => el.type === "image") || [];
    const hasOrphans = imageElements.length > fileCount;

    if (imageElements.length > 0 && fileCount === 0) {
      console.warn("⚠️ [DEEP_DEBUG] Sincronizando JSON sem binários (v20). Verifique Captura v19 no App.tsx!");
    }

    if (hasOrphans) {
       console.info(`[GALLERY_DEBUG] Salvando com ${fileCount} fotos. Algumas fotos órfãs (${imageElements.length - fileCount}) foram detectadas no canvas mas não na RAM.`);
    }

    console.log(`[GALLERY_DEBUG] Preparando para salvar ${fileCount} arquivos.`);

    // 2. SINCRONIZA COM MYSQL PRIMEIRO (Evita que o Dexie altere o objeto antes do envio)
    const payload = JSON.stringify(drawingToSave);
    const payloadSizeMB = (payload.length / 1024 / 1024).toFixed(2);
    
    if (payload.length < 100000000) { // Aumentado para 100MB
      console.log(`[SYNC_DEBUG] Enviando ao MySQL... (${payloadSizeMB} MB)`);
      try {
        const response = await fetch(`${API_URL}/drawings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload
        });
        
        if (!response.ok) {
           console.error("❌ Erro ao sincronizar com MySQL. Verifique o servidor porta 4000.");
        } else {
           console.log("✅ Sincronizado com MySQL com sucesso.");
        }
      } catch (err) {
        console.error("❌ Falha na rede ao sincronizar com MySQL:", (err as Error).message);
      }
    }

    // 3. SALVA NO INDEXEDDB POR ÚLTIMO (O Dexie pode adicionar a chave {version} aqui)
    await db.drawings.put(drawingToSave);
    
    return [drawingToSave];
  } catch (e) {
    console.error("Erro ao salvar desenho no DB:", e);
    return [];
  }
};

export const deleteFromGallery = async (userId: number, id: string, projectId: string) => {
  try {
    await db.drawings.delete(id);
    return getProjectDrawings(userId, projectId);
  } catch (e) {
    console.error("Erro ao excluir desenho do DB:", e);
    return [];
  }
};

export const syncUserData = async (userId: number) => {
  console.log(`🔄 Iniciando sincronização do MySQL para o usuário ${userId}...`);
  try {
    // 1. Sincronizar Projetos
    const projResponse = await fetch(`${API_URL}/projects/${userId}`);
    if (projResponse.ok) {
      const remoteProjects = await projResponse.json();
      for (const p of remoteProjects) {
        await db.projects.put(p);
      }
      console.log(`✅ ${remoteProjects.length} projetos sincronizados.`);
    }

    // 2. Sincronizar Todos os Desenhos
    const drawResponse = await fetch(`${API_URL}/all-drawings/${userId}`);
    if (drawResponse.ok) {
      const remoteDrawings = await drawResponse.json();
      for (const d of remoteDrawings) {
        await db.drawings.put(d);
      }
      console.log(`✅ ${remoteDrawings.length} desenhos sincronizados.`);
    }
    
    return true;
  } catch (error) {
    console.error("❌ Erro ao sincronizar dados do MySQL:", error);
    return false;
  }
};

export const clearActiveStorage = async () => {
  localStorage.removeItem("excalidraw");
  localStorage.removeItem("excalidraw-state");
  // Limpa o cache do IndexedDB para evitar conflitos de ID (CUIDADO: Isso reseta o cache local)
  await db.drawings.clear();
  await db.projects.clear();
  console.log("🧹 Cache local (IndexedDB) limpo para sincronização total com MySQL.");
};
