import {
  Excalidraw,
  LiveCollaborationTrigger,
  TTDDialogTrigger,
  CaptureUpdateAction,
  reconcileElements,
  useEditorInterface,
  ExcalidrawAPIProvider,
  useExcalidrawAPI,
} from "@excalidraw/excalidraw";
import { trackEvent } from "@excalidraw/excalidraw/analytics";
import { getDefaultAppState } from "@excalidraw/excalidraw/appState";
import {
  CommandPalette,
  DEFAULT_CATEGORIES,
} from "@excalidraw/excalidraw/components/CommandPalette/CommandPalette";
import { saveToGallery, getProjects, saveProject, getProjectDrawings, clearActiveStorage, migrateFromLocalStorage } from "./data/gallery";
import { Login } from "./components/Login";
import { User } from "./data/db";
import { ErrorDialog } from "@excalidraw/excalidraw/components/ErrorDialog";
import { OverwriteConfirmDialog } from "@excalidraw/excalidraw/components/OverwriteConfirm/OverwriteConfirm";
import { openConfirmModal } from "@excalidraw/excalidraw/components/OverwriteConfirm/OverwriteConfirmState";
import { ShareableLinkDialog } from "@excalidraw/excalidraw/components/ShareableLinkDialog";
import Trans from "@excalidraw/excalidraw/components/Trans";
import {
  APP_NAME,
  EVENT,
  THEME,
  VERSION_TIMEOUT,
  debounce,
  getVersion,
  getFrame,
  isTestEnv,
  preventUnload,
  resolvablePromise,
  isRunningInIframe,
  isDevEnv,
} from "@excalidraw/common";
import polyfill from "@excalidraw/excalidraw/polyfill";
import { useCallback, useEffect, useRef, useState } from "react";
import { loadFromBlob } from "@excalidraw/excalidraw/data/blob";
import { t } from "@excalidraw/excalidraw/i18n";

import {
  GithubIcon,
  XBrandIcon,
  DiscordIcon,
  ExcalLogo,
  usersIcon,
  exportToPlus,
  share,
  youtubeIcon,
  LibraryIcon,
} from "@excalidraw/excalidraw/components/icons";
import { isElementLink } from "@excalidraw/element";
import {
  bumpElementVersions,
  restoreAppState,
  restoreElements,
} from "@excalidraw/excalidraw/data/restore";
import { newElementWith } from "@excalidraw/element";
import { isInitializedImageElement } from "@excalidraw/element";
import clsx from "clsx";
import {
  parseLibraryTokensFromUrl,
  useHandleLibrary,
} from "@excalidraw/excalidraw/data/library";

import type { RemoteExcalidrawElement } from "@excalidraw/excalidraw/data/reconcile";
import type { RestoredDataState } from "@excalidraw/excalidraw/data/restore";
import type {
  FileId,
  NonDeletedExcalidrawElement,
  OrderedExcalidrawElement,
} from "@excalidraw/element/types";
import type {
  AppState,
  ExcalidrawImperativeAPI,
  BinaryFiles,
  ExcalidrawInitialDataState,
  UIAppState,
  ExcalidrawProps,
} from "@excalidraw/excalidraw/types";
import type { ResolutionType } from "@excalidraw/common/utility-types";
import type { ResolvablePromise } from "@excalidraw/common/utils";

import CustomStats from "./CustomStats";
import {
  Provider,
  useAtom,
  useAtomValue,
  useAtomWithInitialValue,
  appJotaiStore,
} from "./app-jotai";
import {
  FIREBASE_STORAGE_PREFIXES,
  isExcalidrawPlusSignedUser,
  STORAGE_KEYS,
  SYNC_BROWSER_TABS_TIMEOUT,
} from "./app_constants";
import Collab, {
  collabAPIAtom,
  isCollaboratingAtom,
  isOfflineAtom,
} from "./collab/Collab";
import { ProjectSidebar } from "./components/ProjectSidebar";
import type { SidebarName } from "@excalidraw/excalidraw/types";
import { AppFooter } from "./components/AppFooter";
import { AppMainMenu } from "./components/AppMainMenu";
import { AppWelcomeScreen } from "./components/AppWelcomeScreen";
import {
  ExportToExcalidrawPlus,
  exportToExcalidrawPlus,
} from "./components/ExportToExcalidrawPlus";
import { TopErrorBoundary } from "./components/TopErrorBoundary";

import {
  exportToBackend,
  getCollaborationLinkData,
  importFromBackend,
  isCollaborationLink,
} from "./data";

import { updateStaleImageStatuses } from "./data/FileManager";
import { FileStatusStore } from "./data/fileStatusStore";
import {
  importFromLocalStorage,
  importUsernameFromLocalStorage,
} from "./data/localStorage";

import { loadFilesFromFirebase } from "./data/firebase";
import {
  LibraryIndexedDBAdapter,
  LibraryLocalStorageMigrationAdapter,
  LocalData,
  localStorageQuotaExceededAtom,
} from "./data/LocalData";
import { isBrowserStorageStateNewer } from "./data/tabSync";
import { ShareDialog, shareDialogStateAtom } from "./share/ShareDialog";
import CollabError, { collabErrorIndicatorAtom } from "./collab/CollabError";
import { useHandleAppTheme } from "./useHandleAppTheme";
import { getPreferredLanguage } from "./app-language/language-detector";
import { useAppLangCode } from "./app-language/language-state";
import DebugCanvas, {
  debugRenderer,
  isVisualDebuggerEnabled,
  loadSavedDebugState,
} from "./components/DebugCanvas";
import { AIComponents } from "./components/AI";
import { ExcalidrawPlusIframeExport } from "./ExcalidrawPlusIframeExport";

import "./index.scss";

import { ExcalidrawPlusPromoBanner } from "./components/ExcalidrawPlusPromoBanner";
import { AppSidebar } from "./components/AppSidebar";

import type { CollabAPI } from "./collab/Collab";

polyfill();

window.EXCALIDRAW_THROTTLE_RENDER = true;

declare global {
  interface BeforeInstallPromptEventChoiceResult {
    outcome: "accepted" | "dismissed";
  }

  interface BeforeInstallPromptEvent extends Event {
    prompt(): Promise<void>;
    userChoice: Promise<BeforeInstallPromptEventChoiceResult>;
  }

  interface WindowEventMap {
    beforeinstallprompt: BeforeInstallPromptEvent;
  }
}

let pwaEvent: BeforeInstallPromptEvent | null = null;

// Adding a listener outside of the component as it may (?) need to be
// subscribed early to catch the event.
//
// Also note that it will fire only if certain heuristics are met (user has
// used the app for some time, etc.)
window.addEventListener(
  "beforeinstallprompt",
  (event: BeforeInstallPromptEvent) => {
    // prevent Chrome <= 67 from automatically showing the prompt
    event.preventDefault();
    // cache for later use
    pwaEvent = event;
  },
);

let isSelfEmbedding = false;

if (window.self !== window.top) {
  try {
    const parentUrl = new URL(document.referrer);
    const currentUrl = new URL(window.location.href);
    if (parentUrl.origin === currentUrl.origin) {
      isSelfEmbedding = true;
    }
  } catch (error) {
    // ignore
  }
}

const shareableLinkConfirmDialog = {
  title: t("overwriteConfirm.modal.shareableLink.title"),
  description: (
    <Trans
      i18nKey="overwriteConfirm.modal.shareableLink.description"
      bold={(text) => <strong>{text}</strong>}
      br={() => <br />}
    />
  ),
  actionLabel: t("overwriteConfirm.modal.shareableLink.button"),
  color: "danger",
} as const;


const ExcalidrawWrapper = () => {
  const [errorMessage, setErrorMessage] = useState("");
  const isCollabDisabled = isRunningInIframe();
  const { editorTheme, appTheme, setAppTheme } = useHandleAppTheme();
  const [langCode, setLangCode] = useAppLangCode();
  const editorInterface = useEditorInterface();

  const [excalidrawAPI, setExcalidrawAPI] = useState<ExcalidrawImperativeAPI | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    const saved = localStorage.getItem("excalidraw-current-user");
    return saved ? JSON.parse(saved) : null;
  });

  const [currentProjectId, setCurrentProjectId] = useState<string | null>(null);
  const [currentProjectName, setCurrentProjectName] = useState<string>("");

  const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | "idle" | "error">("idle");
  const [isSwitchingProject, setIsSwitchingProject] = useState(false);
  
  // Ref para rastrear a última versão salva (evita salvar se não houver mudança real)
  const lastSceneDataRef = useRef<string>("");
  const autoSaveTimerRef = useRef<number | null>(null);
  const isActuallyLoading = useRef<boolean>(false);

  useEffect(() => {
    if (currentUser && !isInitialLoadDone.current) {
      localStorage.setItem("excalidraw-current-user", JSON.stringify(currentUser));
      // Gatilho Único: Evita re-inicialização infinita de projetos
      migrateFromLocalStorage(currentUser.id!).then(() => {
        getProjects(currentUser.id!).then(projects => {
          if (projects.length > 0 && !currentProjectId) {
            setCurrentProjectId(projects[0].id);
          } else if (projects.length === 0) {
            saveProject(currentUser.id!, { name: "Projeto Inicial" }).then((newProjects: any[]) => {
              if (newProjects.length > 0) {
                setCurrentProjectId(newProjects[0].id);
              }
            });
          }
        });
      });
      isInitialLoadDone.current = true;
    } else if (!currentUser) {
      localStorage.removeItem("excalidraw-current-user");
    }
  }, [currentUser, currentProjectId]);

  const [autoSaveEnabled, setAutoSaveEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem("excalidraw-autosave-enabled");
    return saved === null ? true : saved === "true";
  });

  useEffect(() => {
    localStorage.setItem("excalidraw-autosave-enabled", String(autoSaveEnabled));
  }, [autoSaveEnabled]);

  const [, setShareDialogState] = useAtom(shareDialogStateAtom);
  const [collabAPI] = useAtom(collabAPIAtom);
  const [isCollaborating] = useAtomWithInitialValue(isCollaboratingAtom, () => {
    return isCollaborationLink(window.location.href);
  });
  const collabError = useAtomValue(collabErrorIndicatorAtom);

  const isInitialLoadDone = useRef(false);
  const [, forceRefresh] = useState(false);

  useHandleLibrary({
    excalidrawAPI,
    adapter: LibraryIndexedDBAdapter,
    // TODO maybe remove this in several months (shipped: 24-03-11)
    migrationAdapter: LibraryLocalStorageMigrationAdapter,
  });

  useEffect(() => {
    trackEvent("load", "frame", getFrame());
    // Delayed so that the app has a time to load the latest SW
    setTimeout(() => {
      trackEvent("load", "version", getVersion());
    }, VERSION_TIMEOUT);
  }, []);

  const initializeScene = useCallback(async (): Promise<
    { scene: ExcalidrawInitialDataState | null } & (
      | { isExternalScene: true; id: string; key: string }
      | { isExternalScene: false; id?: null; key?: null }
    )
  > => {
    if (!excalidrawAPI) {
      return { scene: { elements: [], appState: { isLoading: false } }, isExternalScene: false };
    }

    const searchParams = new URLSearchParams(window.location.search);
    const id = searchParams.get("id");
    const jsonBackendMatch = window.location.hash.match(
      /^#json=([a-zA-Z0-9_-]+),([a-zA-Z0-9_-]+)$/,
    );
    const externalUrlMatch = window.location.hash.match(/^#url=(.*)$/);

    const localDataState = importFromLocalStorage();

    let scene: Omit<
      RestoredDataState,
      "files"
    > & {
      scrollToContent?: boolean;
    } = {
      elements: restoreElements(localDataState?.elements, null, {
        repairBindings: true,
        deleteInvisibleElements: true,
      }),
      appState: restoreAppState(localDataState?.appState, null),
    };

    let roomLinkData = getCollaborationLinkData(window.location.href);
    const isExternalScene = !!(id || jsonBackendMatch || roomLinkData);
    if (isExternalScene) {
      if (
        !scene.elements.length ||
        roomLinkData ||
        (await openConfirmModal(shareableLinkConfirmDialog))
      ) {
        if (jsonBackendMatch) {
          const imported = await importFromBackend(
            jsonBackendMatch[1],
            jsonBackendMatch[2],
          );

          scene = {
            elements: bumpElementVersions(
              restoreElements(imported.elements, null, {
                repairBindings: true,
                deleteInvisibleElements: true,
              }),
              localDataState?.elements,
            ),
            appState: restoreAppState(
              imported.appState,
              localDataState?.appState,
            ),
          };
        }
        scene.scrollToContent = true;
        if (!roomLinkData) {
          window.history.replaceState({}, APP_NAME, window.location.origin);
        }
      } else {
        if (document.hidden) {
          return new Promise((resolve, reject) => {
            window.addEventListener(
              "focus",
              () => initializeScene().then(resolve).catch(reject),
              { once: true },
            );
          });
        }

        roomLinkData = null;
        window.history.replaceState({}, APP_NAME, window.location.origin);
      }
    } else if (externalUrlMatch) {
      window.history.replaceState({}, APP_NAME, window.location.origin);

      const url = externalUrlMatch[1];
      try {
        const request = await fetch(window.decodeURIComponent(url));
        const data = await loadFromBlob(await request.blob(), null, null);
        if (
          !scene.elements.length ||
          (await openConfirmModal(shareableLinkConfirmDialog))
        ) {
          return { scene: data, isExternalScene };
        }
      } catch (error: any) {
        return {
          scene: {
            appState: {
              errorMessage: t("alerts.invalidSceneUrl"),
            },
          },
          isExternalScene,
        };
      }
    }

    if (roomLinkData && collabAPI) {
      const sceneData = await collabAPI.startCollaboration(roomLinkData);

      return {
        scene: {
          ...sceneData,
          appState: {
            ...restoreAppState(
              {
                ...sceneData?.appState,
                theme: localDataState?.appState?.theme || sceneData?.appState?.theme,
              },
              excalidrawAPI.getAppState(),
            ),
            isLoading: false,
          },
          elements: reconcileElements(
            sceneData?.elements || [],
            excalidrawAPI.getSceneElementsIncludingDeleted() as RemoteExcalidrawElement[],
            excalidrawAPI.getAppState(),
          ),
        },
        isExternalScene: true,
        id: roomLinkData.roomId,
        key: roomLinkData.roomKey,
      };
    } else if (scene) {
      const finalScene = {
        ...scene,
        appState: {
          ...scene.appState,
          isLoading: false,
        },
      };

      return isExternalScene && jsonBackendMatch
        ? {
            scene: finalScene,
            isExternalScene,
            id: jsonBackendMatch[1],
            key: jsonBackendMatch[2],
          }
        : { scene: finalScene, isExternalScene: false };
    }
    return { scene: { appState: { isLoading: false } }, isExternalScene: false };
  }, [excalidrawAPI, collabAPI]);

  useEffect(() => {
    if (isDevEnv()) {
      // Removido DebugCanvas para poupar CPU/RAM
    }
  }, [excalidrawAPI]);

  // ---------------------------------------------------------------------------
  // Hoisted loadImages
  // ---------------------------------------------------------------------------
  const loadImages = useCallback(
    (data: ResolutionType<typeof initializeScene>, isInitialLoad = false) => {
      if (!data.scene || !excalidrawAPI) {
        return;
      }

      if (collabAPI?.isCollaborating()) {
        if (data.scene.elements) {
          collabAPI
            .fetchImageFilesFromFirebase({
              elements: data.scene.elements,
              forceFetchFiles: true,
            })
            .then(({ loadedFiles, erroredFiles }) => {
              excalidrawAPI.addFiles(loadedFiles);
              updateStaleImageStatuses({
                excalidrawAPI,
                erroredFiles,
                elements: excalidrawAPI.getSceneElementsIncludingDeleted(),
              });
            });
        }
      } else {
        const fileIds =
          data.scene.elements?.reduce((acc, element) => {
            if (isInitializedImageElement(element)) {
              return acc.concat(element.fileId);
            }
            return acc;
          }, [] as FileId[]) || [];

        if (data.isExternalScene) {
          if (fileIds.length) {
            // Direct Firebase call (not through FileManager), so track manually
            FileStatusStore.updateStatuses(
              fileIds.map((id) => [id, "loading"]),
            );
          }
          loadFilesFromFirebase(
            `${FIREBASE_STORAGE_PREFIXES.shareLinkFiles}/${data.id}`,
            data.key,
            fileIds,
          ).then(({ loadedFiles, erroredFiles }) => {
            excalidrawAPI.addFiles(loadedFiles);
            updateStaleImageStatuses({
              excalidrawAPI,
              erroredFiles,
              elements: excalidrawAPI.getSceneElementsIncludingDeleted(),
            });
            FileStatusStore.updateStatuses([
              ...loadedFiles.map((f) => [f.id, "loaded"] as [FileId, "loaded"]),
              ...[...erroredFiles.keys()].map(
                (id) => [id, "error"] as [FileId, "error"],
              ),
            ]);
          });
        } else if (isInitialLoad) {
          if (fileIds.length) {
            LocalData.fileStorage
              .getFiles(fileIds)
              .then(async ({ loadedFiles, erroredFiles }) => {
                if (loadedFiles.length) {
                  excalidrawAPI.addFiles(loadedFiles);
                }
                updateStaleImageStatuses({
                  excalidrawAPI,
                  erroredFiles,
                  elements: excalidrawAPI.getSceneElementsIncludingDeleted(),
                });
              });
          }
          // on fresh load, clear unused files from IDB (from previous
          // session)
          LocalData.fileStorage.clearObsoleteFiles({
            currentFileIds: fileIds,
          });
        }
      }
    },
    [collabAPI, excalidrawAPI],
  );

  useEffect(() => {
    if (!excalidrawAPI || isInitialLoadDone.current) {
      return;
    }
    isInitialLoadDone.current = true;
  }, [excalidrawAPI]); 

  // ---------------------------------------------------------------------------
  // Efeito UNIFICADO para trocar de projeto (v6 - Estável)
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (!excalidrawAPI || !currentProjectId || !currentUser) return;

    const switchProject = async () => {
      console.log(`[PERF_DEBUG] Trocando para projeto ${currentProjectId}. Limpando RAM...`);
      setIsSwitchingProject(true);
      isActuallyLoading.current = true;
      
      try {
        // 1. Limpa cena e histórico ANTES de carregar o novo (Libera RAM)
        excalidrawAPI.resetScene();
        // @ts-ignore
        excalidrawAPI.history?.clear?.(); 
        
        // 2. Pequeno delay para respiro do garbage collector e overlay visual
        await new Promise(resolve => setTimeout(resolve, 150));
        
        // 3. Busca dados
        const drawings = await getProjectDrawings(currentUser.id!, currentProjectId);
        const projects = await getProjects(currentUser.id!);
        const proj = projects.find(p => p.id === currentProjectId);
        if (proj) setCurrentProjectName(proj.name);

        if (drawings && drawings.length > 0) {
          const item = drawings[0];
          
          // 4. Carrega arquivos (com sanitização extra)
          if (item.files) {
            try {
              const filesObj = typeof item.files === 'string' ? JSON.parse(item.files) : item.files;
              const filesArray = Object.values(filesObj);
              console.log(`[PERF_DEBUG] Restaurando ${filesArray.length} arquivos de imagem:`, Object.keys(filesObj));
              if (filesArray.length > 0) {
                excalidrawAPI.addFiles(filesArray as any[]);
              }
            } catch (fileErr) {
              console.error("[PERF_DEBUG] Erro ao restaurar arquivos:", fileErr);
            }
          }
          
          excalidrawAPI.updateScene({
            elements: item.elements,
            appState: { ...item.appState, isLoading: false, showWelcomeScreen: false },
            commitToHistory: false, // PERFORMANCE: Não gravar load inicial no undo stack
          } as any);
          lastSceneDataRef.current = JSON.stringify(item.elements);
        } else {
          excalidrawAPI.updateScene({ appState: { isLoading: false, showWelcomeScreen: true } as any });
          lastSceneDataRef.current = JSON.stringify([]);
        }
      } catch (err) {
        console.error("[PERF_DEBUG] Erro crítico no carregamento:", err);
      } finally {
        setIsSwitchingProject(false);
        isActuallyLoading.current = false;
        console.log(`[PERF_DEBUG] Carregamento v6 concluído.`);
      }
    };
    switchProject();
  }, [currentProjectId, excalidrawAPI, currentUser]);

  useEffect(() => {
    const onHashChange = async (event: HashChangeEvent) => {
      // DESATIVADO: Evita conflito com o carregamento do MySQL
    };

    const syncData = () => {
      // DESATIVADO: O nosso sistema MySQL é o único mestre do estado.
      // Isso impede o loop infinito de 2GB de RAM.
    };

    const onUnload = () => {
      LocalData.flushSave();
    };

    const visibilityChange = (event: FocusEvent | Event) => {
      if (event.type === EVENT.BLUR || document.hidden) {
        LocalData.flushSave();
      }
      if (
        event.type === EVENT.VISIBILITY_CHANGE ||
        event.type === EVENT.FOCUS
      ) {
        syncData();
      }
    };

    window.addEventListener(EVENT.HASHCHANGE, onHashChange, false);
    window.addEventListener(EVENT.UNLOAD, onUnload, false);
    window.addEventListener(EVENT.BLUR, visibilityChange, false);
    document.addEventListener(EVENT.VISIBILITY_CHANGE, visibilityChange, false);
    window.addEventListener(EVENT.FOCUS, visibilityChange, false);
    return () => {
      window.removeEventListener(EVENT.HASHCHANGE, onHashChange, false);
      window.removeEventListener(EVENT.UNLOAD, onUnload, false);
      window.removeEventListener(EVENT.BLUR, visibilityChange, false);
      window.removeEventListener(EVENT.FOCUS, visibilityChange, false);
      document.removeEventListener(
        EVENT.VISIBILITY_CHANGE,
        visibilityChange,
        false,
      );
    };
  }, [isCollabDisabled, collabAPI, excalidrawAPI, setLangCode, loadImages, initializeScene]);

  useEffect(() => {
    const unloadHandler = (event: BeforeUnloadEvent) => {
      LocalData.flushSave();

      if (
        excalidrawAPI &&
        LocalData.fileStorage.shouldPreventUnload(
          excalidrawAPI.getSceneElements(),
        )
      ) {
        if (import.meta.env.VITE_APP_DISABLE_PREVENT_UNLOAD !== "true") {
          preventUnload(event);
        } else {
          console.warn(
            "preventing unload disabled (VITE_APP_DISABLE_PREVENT_UNLOAD)",
          );
        }
      }
    };
    window.addEventListener(EVENT.BEFORE_UNLOAD, unloadHandler);
    return () => {
      window.removeEventListener(EVENT.BEFORE_UNLOAD, unloadHandler);
    };
  }, [excalidrawAPI]);

  // --- PREPARAÇÃO DE DADOS PARA SAVE (v33 - escopo do componente) ---
  const prepareSQLData = useCallback((elements: any[], files: any, api: any) => {
    // Coleta TODOS os arquivos disponíveis: callback `files` + api.getFiles()
    const allFiles: Record<string, any> = {};

    // 1. Arquivos passados no callback onChange
    try {
      const rawFiles = (files instanceof Map) ? Object.fromEntries(files) : (files || {});
      Object.entries(rawFiles).forEach(([k, v]) => { if (v) allFiles[k] = v; });
    } catch {}

    // 2. Arquivos na memória do Excalidraw (fonte mais confiável)
    try {
      const apiFiles = api.getFiles() || {};
      const apiEntries = (apiFiles instanceof Map) ? Object.fromEntries(apiFiles) : apiFiles;
      Object.entries(apiEntries).forEach(([k, v]) => { if (v) allFiles[k] = v; });
    } catch {}

    const availableIds = Object.keys(allFiles);

    // Detecta elementos com fileId ruim (vazio, {version}, ou sem dados)
    let needsUpdate = false;
    let fixCount = 0;

    const fixedElements = elements.map(el => {
      if (el.type !== "image") return el;

      const id = el.fileId;
      const isBadId = !id || id === "{version}" || id === "undefined" || id === "null";
      const hasData = id && allFiles[id];

      if ((isBadId || !hasData) && availableIds.length > 0) {
        const candidateId = availableIds[fixCount % availableIds.length];
        console.log(`[V33_FIX] Corrigindo fileId: "${id}" -> "${candidateId}"`);
        needsUpdate = true;
        fixCount++;
        return { ...el, fileId: candidateId as any };
      }
      return el;
    });

    if (needsUpdate) {
      return { elements: fixedElements, files: allFiles, needsUpdate: true, fixCount };
    }

    // Coleta apenas os arquivos que são realmente referenciados pelos elementos
    const referencedFiles: Record<string, any> = {};
    elements.forEach((el: any) => {
      if (el.type === "image" && el.fileId && allFiles[el.fileId]) {
        referencedFiles[el.fileId] = { ...allFiles[el.fileId], id: el.fileId };
      }
    });

    return { elements, files: referencedFiles, needsUpdate: false, fixCount: 0 };
  }, []);

  const onChange = (
    elements: readonly OrderedExcalidrawElement[],
    appState: AppState,
    files: BinaryFiles,
  ) => {
    // BLINDAGEM DE NOME: Força o nome do projeto a ser sempre o do nosso banco (v18.1)
    if (excalidrawAPI && currentProjectName && appState.name !== currentProjectName) {
      // @ts-ignore
      appState.name = currentProjectName;
    }

    if (collabAPI?.isCollaborating()) {
      collabAPI.syncElements(elements);
    }

    // Auto-Save SQL-Only (v18.1)
    if (autoSaveEnabled && currentProjectId && excalidrawAPI) {
      if (isActuallyLoading.current) return;

      const currentElementsJSON = JSON.stringify(elements);
      if (currentElementsJSON === lastSceneDataRef.current) return;

      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }

      autoSaveTimerRef.current = window.setTimeout(async () => {
        try {
          if (saveStatus === "saving") return; 
          setSaveStatus("saving");

          // --- AUTO-SAVE SQL-ONLY (corrigido: sem variáveis duplicadas) ---
          const currentAppState = excalidrawAPI.getAppState();
          const sanitizedAppState: any = { ...currentAppState };
          delete sanitizedAppState.collaborators;
          delete sanitizedAppState.stats;
          delete sanitizedAppState.errorMessage;
          delete sanitizedAppState.cursorButton;
          delete sanitizedAppState.cursorX;
          delete sanitizedAppState.cursorY;
          sanitizedAppState.name = currentProjectName || currentAppState.name;

          const prepped = prepareSQLData([...elements], files, excalidrawAPI);
          
          if (prepped.needsUpdate) {
            console.log(`[V32_AUTO] Reconciliando ${prepped.fixCount} imagens no canvas...`);
            excalidrawAPI.updateScene({ elements: prepped.elements as any });
            return;
          }

          const savedDrawings = await saveToGallery(currentUser!.id!, {
            projectId: currentProjectId,
            userId: currentUser!.id!,
            name: sanitizedAppState.name || "Sem título",
            elements: prepped.elements,
            appState: sanitizedAppState,
            files: prepped.files, 
          });
          
          lastSceneDataRef.current = currentElementsJSON;
          
          if (savedDrawings && savedDrawings.length > 0) {
            setSaveStatus("saved");
            setTimeout(() => setSaveStatus("idle"), 2000);
          }
        } catch (error) {
          console.error("Erro no Auto-Save SQL:", error);
          setSaveStatus("error");
          setTimeout(() => setSaveStatus("idle"), 3000);
        }
      }, 1000);
    }
  };

  const [latestShareableLink, setLatestShareableLink] = useState<string | null>(
    null,
  );

  const onExportToBackend = async (
    exportedElements: readonly NonDeletedExcalidrawElement[],
    appState: Partial<AppState>,
    files: BinaryFiles,
  ) => {
    if (exportedElements.length === 0) {
      throw new Error(t("alerts.cannotExportEmptyCanvas"));
    }
    try {
      const { url, errorMessage } = await exportToBackend(
        exportedElements,
        {
          ...appState,
          viewBackgroundColor: appState.exportBackground
            ? appState.viewBackgroundColor
            : getDefaultAppState().viewBackgroundColor,
        },
        files,
      );

      if (errorMessage) {
        throw new Error(errorMessage);
      }

      if (url) {
        setLatestShareableLink(url);
      }
    } catch (error: any) {
      if (error.name !== "AbortError") {
        const { width, height } = appState;
        console.error(error, {
          width,
          height,
          devicePixelRatio: window.devicePixelRatio,
        });
        throw new Error(error.message);
      }
    }
  };

  const renderCustomStats = (
    elements: readonly NonDeletedExcalidrawElement[],
    appState: UIAppState,
  ) => {
    return (
      <CustomStats
        setToast={(message) => excalidrawAPI!.setToast({ message })}
        appState={appState}
        elements={elements}
      />
    );
  };

  const isOffline = useAtomValue(isOfflineAtom);
  const localStorageQuotaExceeded = useAtomValue(localStorageQuotaExceededAtom);
  const onCollabDialogOpen = useCallback(
    () => setShareDialogState({ isOpen: true, type: "collaborationOnly" }),
    [setShareDialogState],
  );

  const onExport: Required<ExcalidrawProps>["onExport"] = useCallback(
    async function* () {
      let snapshot = FileStatusStore.getSnapshot();
      const { pending, total } = FileStatusStore.getPendingCount(
        snapshot.value,
      );
      if (pending === 0) {
        return;
      }

      yield {
        type: "progress",
        progress: (total - pending) / total,
        message: `Loading images (${total - pending}/${total})...`,
      };

      while (true) {
        snapshot = await FileStatusStore.pull(snapshot.version);
        const { pending: nowPending, total: nowTotal } =
          FileStatusStore.getPendingCount(snapshot.value);

        yield {
          type: "progress",
          progress: (nowTotal - nowPending) / nowTotal,
          message: `Loading images (${nowTotal - nowPending}/${nowTotal})...`,
        };

        if (nowPending === 0) {
          await new Promise((r) => setTimeout(r, 500));
          yield {
            type: "progress",
            message: `Preparing export...`,
          };
          return;
        }
      }
    },
    [],
  );

  if (isSelfEmbedding) {
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          height: "100%",
        }}
      >
        <h1>I'm not a pretzel!</h1>
      </div>
    );
  }

  if (!currentUser) {
    return <Login onLogin={setCurrentUser} theme={appTheme} />;
  }

  return (
    <div
      style={{ height: "100%" }}
      className={clsx("excalidraw-app", {
        "is-collaborating": isCollaborating,
      })}
    >
      <Excalidraw
        onChange={onChange}
        onExport={onExport}
        isCollaborating={isCollaborating}
        onPointerUpdate={collabAPI?.onPointerUpdate}
        onExcalidrawAPI={(api) => setExcalidrawAPI(api)}
        name={currentProjectName} // FORÇA O NOME DO NOSSO BANCO
        UIOptions={{
          canvasActions: {
            toggleTheme: true,
            export: {
              onExportToBackend,
            },
          },
        }}
        langCode={langCode}
        renderCustomStats={renderCustomStats}
        detectScroll={false}
        handleKeyboardGlobally={!!currentUser}
        autoFocus={true}
        theme={editorTheme}
        generateIdForFile={async (file) => {
          // Gera um ID único e estável baseado no conteúdo do arquivo (SHA-1 via crypto)
          try {
            const buffer = await file.arrayBuffer();
            const hashBuffer = await crypto.subtle.digest("SHA-1", buffer);
            const hashArray = Array.from(new Uint8Array(hashBuffer));
            const hashHex = hashArray.map(b => b.toString(16).padStart(2, "0")).join("");
            return `img_${hashHex}` as any;
          } catch {
            // Fallback se crypto.subtle não estiver disponível
            return `img_${Date.now()}_${Math.random().toString(36).slice(2)}` as any;
          }
        }}
        renderTopRightUI={(isMobile) => {
          return (
            <div className="excalidraw-ui-top-right" style={{ display: "flex", gap: "8px", alignItems: "center" }}>
              {isMobile || !collabAPI || isCollabDisabled ? null : (
                <>
                  {collabError.message && <CollabError collabError={collabError} />}
                  <LiveCollaborationTrigger
                    isCollaborating={isCollaborating}
                    onSelect={() =>
                      setShareDialogState({ isOpen: true, type: "share" })
                    }
                    editorInterface={editorInterface}
                  />
                </>
              )}
              
              <button
                onClick={() => {
                  setCurrentUser(null);
                }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "8px",
                  padding: "0 12px",
                  height: "36px",
                  backgroundColor: "#fa5252",
                  color: "white",
                  border: "none",
                  borderRadius: "6px",
                  cursor: "pointer",
                  fontWeight: "500",
                  fontSize: "14px",
                  boxShadow: "0 2px 4px rgba(0,0,0,0.1)",
                  transition: "background-color 0.2s"
                }}
                onMouseOver={(e) => (e.currentTarget.style.backgroundColor = "#e03131")}
                onMouseOut={(e) => (e.currentTarget.style.backgroundColor = "#fa5252")}
                title="Sair da Sessão"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                  <polyline points="16 17 21 12 16 7"></polyline>
                  <line x1="21" y1="12" x2="9" y2="12"></line>
                </svg>
                {!isMobile && "Sair"}
              </button>
            </div>
          );
        }}
        renderTopLeftUI={() => {
          if (!currentProjectId) return null;

          return (
            <div 
              className="active-project-pill"
              style={{
                marginLeft: "52px",
                marginTop: "10px",
                padding: "4px 14px",
                backgroundColor: editorTheme === THEME.DARK ? "rgba(77, 171, 247, 0.15)" : "rgba(255, 255, 255, 0.9)",
                border: "1px solid " + (editorTheme === THEME.DARK ? "#4dabf7" : "#e9ecef"),
                borderRadius: "20px",
                color: editorTheme === THEME.DARK ? "#4dabf7" : "#495057",
                fontSize: "12px",
                fontWeight: "600",
                display: "flex",
                alignItems: "center",
                gap: "8px",
                backdropFilter: "blur(8px)",
                boxShadow: "0 2px 10px rgba(0,0,0,0.08)",
                zIndex: 10,
                pointerEvents: "none",
                animation: "slideInLeft 0.4s ease-out"
              }}
            >
              <div style={{
                width: "8px",
                height: "8px",
                borderRadius: "50%",
                backgroundColor: "#40c057",
                boxShadow: "0 0 8px #40c057"
              }} />
              <span style={{ textTransform: "uppercase", letterSpacing: "0.5px" }}>
                {currentProjectName || "Projeto Ativo"}
              </span>
            </div>
          );
        }}
        onLinkOpen={(element, event) => {
          if (element.link && isElementLink(element.link)) {
            event.preventDefault();
            excalidrawAPI?.scrollToContent(element.link, { animate: true });
          }
        }}
        // DESATIVADO: renderCustomStats removido para salvar 2GB de RAM e 40% de CPU
        // renderCustomStats={renderCustomStats}
      >
        <AppMainMenu
          onCollabDialogOpen={onCollabDialogOpen}
          isCollaborating={isCollaborating}
          isCollabEnabled={!isCollabDisabled}
          theme={appTheme}
          setTheme={(theme) => setAppTheme(theme)}
          refresh={() => forceRefresh((prev) => !prev)}
        />
        <AppWelcomeScreen
          onCollabDialogOpen={onCollabDialogOpen}
          isCollabEnabled={!isCollabDisabled}
        />
        <OverwriteConfirmDialog>
          <OverwriteConfirmDialog.Actions.ExportToImage />
          <OverwriteConfirmDialog.Actions.SaveToDisk />
        </OverwriteConfirmDialog>
        <AppFooter onChange={() => excalidrawAPI?.refresh()} />
        {excalidrawAPI && <AIComponents excalidrawAPI={excalidrawAPI} />}

        <TTDDialogTrigger />
        {isCollaborating && isOffline && (
          <div className="alert alert--warning">
            {t("alerts.collabOfflineWarning")}
          </div>
        )}
        {localStorageQuotaExceeded && (
          <div className="alert alert--danger">
            {t("alerts.localStorageQuotaExceeded")}
          </div>
        )}
        {latestShareableLink && (
          <ShareableLinkDialog
            link={latestShareableLink}
            onCloseRequest={() => setLatestShareableLink(null)}
            setErrorMessage={setErrorMessage}
          />
        )}
        {excalidrawAPI && !isCollabDisabled && (
          <Collab excalidrawAPI={excalidrawAPI} />
        )}

        <ShareDialog
          collabAPI={collabAPI}
          onExportToBackend={async () => {
            if (excalidrawAPI) {
              try {
                await onExportToBackend(
                  excalidrawAPI.getSceneElements(),
                  excalidrawAPI.getAppState(),
                  excalidrawAPI.getFiles(),
                );
              } catch (error: any) {
                setErrorMessage(error.message);
              }
            }
          }}
        />

        {errorMessage && (
          <ErrorDialog onClose={() => setErrorMessage("")}>
            {errorMessage}
          </ErrorDialog>
        )}

        <CommandPalette
          customCommandPaletteItems={[
            {
              label: t("labels.liveCollaboration"),
              category: DEFAULT_CATEGORIES.app,
              keywords: [
                "team",
                "multiplayer",
                "share",
                "public",
                "session",
                "invite",
              ],
              icon: usersIcon,
              perform: () => {
                setShareDialogState({
                  isOpen: true,
                  type: "collaborationOnly",
                });
              },
            },
            {
              label: t("roomDialog.button_stopSession"),
              category: DEFAULT_CATEGORIES.app,
              predicate: () => !!collabAPI?.isCollaborating(),
              keywords: [
                "stop",
                "session",
                "end",
                "leave",
                "close",
                "exit",
                "collaboration",
              ],
              perform: () => {
                if (collabAPI) {
                   collabAPI.stopCollaboration();
                  if (!collabAPI.isCollaborating()) {
                    setShareDialogState({ isOpen: false });
                  }
                }
              },
            },
            {
              label: t("labels.share"),
              category: DEFAULT_CATEGORIES.app,
              predicate: true,
              icon: share,
              keywords: [
                "link",
                "shareable",
                "readonly",
                "export",
                "publish",
                "snapshot",
                "url",
                "collaborate",
                "invite",
              ],
              perform: async () => {
                setShareDialogState({ isOpen: true, type: "share" });
              },
            },
            {
              label: "GitHub",
              icon: GithubIcon,
              category: DEFAULT_CATEGORIES.links,
              predicate: true,
              keywords: [
                "issues",
                "bugs",
                "requests",
                "report",
                "features",
                "social",
                "community",
              ],
              perform: () => {
                window.open(
                  "https://github.com/excalidraw/excalidraw",
                  "_blank",
                  "noopener noreferrer",
                  );
              },
            },
            {
              label: t("labels.followUs"),
              icon: XBrandIcon,
              category: DEFAULT_CATEGORIES.links,
              predicate: true,
              keywords: ["twitter", "contact", "social", "community"],
              perform: () => {
                window.open(
                  "https://x.com/excalidraw",
                  "_blank",
                  "noopener noreferrer",
                );
              },
            },
            {
              label: t("labels.discordChat"),
              category: DEFAULT_CATEGORIES.links,
              predicate: true,
              icon: DiscordIcon,
              keywords: [
                "chat",
                "talk",
                "contact",
                "bugs",
                "requests",
                "report",
                "feedback",
                "suggestions",
                "social",
                "community",
              ],
              perform: () => {
                window.open(
                  "https://discord.gg/UexuTaE",
                  "_blank",
                  "noopener noreferrer",
                );
              },
            },
            {
              label: "YouTube",
              icon: youtubeIcon,
              category: DEFAULT_CATEGORIES.links,
              predicate: true,
              keywords: ["features", "tutorials", "howto", "help", "community"],
              perform: () => {
                window.open(
                  "https://youtube.com/@excalidraw",
                  "_blank",
                  "noopener noreferrer",
                );
              },
            },
            {
              ...CommandPalette.defaultItems.toggleTheme,
              perform: () => {
                setAppTheme(
                  editorTheme === THEME.DARK ? THEME.LIGHT : THEME.DARK,
                );
              },
            },
            {
              label: t("labels.installPWA"),
              category: DEFAULT_CATEGORIES.app,
              predicate: () => !!pwaEvent,
              perform: () => {
                if (pwaEvent) {
                  pwaEvent.prompt();
                  pwaEvent.userChoice.then(() => {
                    pwaEvent = null;
                  });
                }
              },
            },
          ]}
        />
        
        <AppSidebar 
          excalidrawAPI={excalidrawAPI} 
          currentProjectId={currentProjectId}
          setCurrentProjectId={setCurrentProjectId}
          currentUser={currentUser}
          onLogout={() => setCurrentUser(null)}
        />
        
        <ProjectSidebar 
          excalidrawAPI={excalidrawAPI} 
          currentProjectId={currentProjectId} 
          setCurrentProjectId={setCurrentProjectId} 
          theme={appTheme}
          userId={currentUser.id!}
        />
      </Excalidraw>

      {/* Overlay de Loading na Troca de Projeto */}
      {isSwitchingProject && (
        <div style={{
          position: "fixed",
          top: 0,
          left: 0,
          width: "100%",
          height: "100%",
          backgroundColor: editorTheme === THEME.DARK ? "rgba(0,0,0,0.6)" : "rgba(255,255,255,0.6)",
          zIndex: 200000,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          backdropFilter: "blur(6px)",
          animation: "fadeIn 0.3s ease",
        }}>
          <div style={{
            width: "50px",
            height: "50px",
            border: "4px solid rgba(0,0,0,0.1)",
            borderTop: "4px solid #4dabf7",
            borderRadius: "50%",
            animation: "spin 1s linear infinite",
            marginBottom: "16px"
          }} />
          <span style={{ 
            color: editorTheme === THEME.DARK ? "#fff" : "#000",
            fontWeight: "500",
            fontSize: "14px"
          }}>Carregando Desenho...</span>
        </div>
      )}

      {/* Sidebar de Atalhos Personalizada (Unificada e Responsiva) */}
      <div 
        className="excalidraw-custom-sidebar"
        style={{
          position: "fixed",
          top: "12px",
          left: "12px",
          zIndex: 10001,
          display: "flex",
          flexDirection: "column",
          gap: "12px",
          pointerEvents: "none",
        }}
      >
        {/* Título do Projeto (Grande e Escuro) */}
        {currentProjectId && (
          <div 
            style={{
              padding: "0 4px",
              marginBottom: "50px", // Espaço maior para o menu descer
              color: editorTheme === THEME.DARK ? "#e9ecef" : "#212529", // Mais escuro no light, mais claro no dark
              fontSize: "22px", // Nome maior
              fontFamily: "Excalifont, Sloppy, system-ui",
              fontWeight: "600",
              pointerEvents: "none",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              maxWidth: "300px",
              filter: "drop-shadow(0 1px 1px rgba(0,0,0,0.05))"
            }}
          >
            {currentProjectName || "Projeto Ativo"}
          </div>
        )}

        {/* Grupo de Botões (Vertical) */}
        <div 
          style={{ 
            display: "flex", 
            flexDirection: "column", 
            gap: "12px", // Espaçamento generoso entre os botões
            paddingTop: "2px",
            marginLeft: "4px", // Margem esquerda solicitada
            pointerEvents: "all"
          }}
        >
          <button
            className="excalidraw-project-toggle-fixed"
            onClick={() => excalidrawAPI?.toggleSidebar({ name: "project-gallery" })}
            style={{
              width: "38px",
              height: "38px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: editorTheme === THEME.DARK ? "rgba(255, 255, 255, 0.08)" : "#ffffff",
              border: "1px solid " + (editorTheme === THEME.DARK ? "rgba(255,255,255,0.15)" : "#dee2e6"),
              borderRadius: "8px",
              cursor: "pointer",
              padding: 0,
              color: editorTheme === THEME.DARK ? "#ced4da" : "#495057",
              boxShadow: "0 1px 4px rgba(0,0,0,0.05)",
              transition: "all 0.2s ease",
            }}
            title="Pastas de Projetos"
          >
            <div style={{ width: "20px", height: "20px" }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
              </svg>
            </div>
          </button>

          <button
            className="excalidraw-project-save-fixed"
            onClick={() => {
              if (excalidrawAPI && currentProjectId) {
                // Limpa o histórico pesado
                // @ts-ignore
                excalidrawAPI.history.clear(); 
                
                const manualPrepped = prepareSQLData(
                  excalidrawAPI.getSceneElements() as any,
                  excalidrawAPI.getFiles(),
                  excalidrawAPI
                );

                if (manualPrepped.needsUpdate) {
                  console.log(`[V32_MANUAL] Corrigindo IDs antes do salvamento...`);
                  excalidrawAPI.updateScene({ elements: manualPrepped.elements as any });
                  // Aguarda o próximo ciclo para salvar com IDs certos
                  excalidrawAPI.setToast({ message: "Corrigindo imagens... Tente salvar novamente.", duration: 2000 });
                  return;
                }

                saveToGallery(currentUser!.id!, {
                  projectId: currentProjectId,
                  userId: currentUser!.id!,
                  name: excalidrawAPI.getAppState().name || t("labels.untitled"),
                  elements: manualPrepped.elements,
                  appState: excalidrawAPI.getAppState(),
                  files: manualPrepped.files,
                });
                excalidrawAPI.setToast({ message: "Salvo e memória otimizada!", duration: 1500 });
              }
            }}
            style={{
              width: "38px",
              height: "38px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: editorTheme === THEME.DARK ? "rgba(255, 255, 255, 0.08)" : "#ffffff",
              border: "1px solid " + (editorTheme === THEME.DARK ? "rgba(255,255,255,0.15)" : "#dee2e6"),
              borderRadius: "8px",
              cursor: "pointer",
              padding: 0,
              color: editorTheme === THEME.DARK ? "#ced4da" : "#495057",
              boxShadow: "0 1px 4px rgba(0,0,0,0.05)",
              transition: "all 0.2s ease",
            }}
            title="Salvar Manualmente"
          >
            <div style={{ width: "20px", height: "20px" }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path>
                <polyline points="17 21 17 13 7 13 7 21"></polyline>
                <polyline points="7 3 7 8 15 8"></polyline>
              </svg>
            </div>
          </button>

          <button
            onClick={() => setAutoSaveEnabled(!autoSaveEnabled)}
            style={{
              width: "36px",
              height: "36px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: editorTheme === THEME.DARK ? "rgba(35, 35, 41, 0.95)" : "rgba(255, 255, 255, 0.95)",
              backdropFilter: "blur(4px)",
              border: `1px solid ${
                saveStatus === "error" ? "#fa5252" : 
                saveStatus === "saving" ? "#4dabf7" :
                autoSaveEnabled ? "#40c057" : "#fa5252"
              }`,
              borderRadius: "8px",
              cursor: "pointer",
              padding: 0,
              color: 
                saveStatus === "error" ? "#fa5252" : 
                saveStatus === "saving" ? "#4dabf7" :
                autoSaveEnabled ? "#40c057" : "#fa5252",
              boxShadow: "0 2px 8px rgba(0,0,0,0.12)",
              transition: "all 0.2s ease",
            }}
            title={`Salvamento Automático: ${autoSaveEnabled ? "Ativado" : "Desativado"}`}
          >
            <div style={{ 
              width: "20px", 
              height: "20px", 
              display: "flex", 
              alignItems: "center", 
              justifyContent: "center",
              animation: saveStatus === "saving" ? "spin 1.5s linear infinite" : "none"
            }}>
              {saveStatus === "saving" ? (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 12a9 9 0 1 1-6.219-8.56"></path>
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"></path>
                </svg>
              )}
            </div>
          </button>
        </div>
      </div>

      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        /* Forçar o menu nativo do Excalidraw a descer para dar margem ao título */
        .App-menu_top__left {
          top: 65px !important;
        }
        .Stack.Stack_vertical.App-menu_top__left {
          top: 65px !important;
        }
        /* Ajuste específico para o botão do menu principal */
        .dropdown-menu-button.main-menu-trigger {
          margin-top: 40px !important;
        }
      `}</style>
    </div>
  );
};

const ExcalidrawApp = () => {
  const isCloudExportWindow =
    window.location.pathname === "/excalidraw-plus-export";
  if (isCloudExportWindow) {
    return <ExcalidrawPlusIframeExport />;
  }

  return (
    <TopErrorBoundary>
      <Provider store={appJotaiStore}>
        <ExcalidrawAPIProvider>
          <ExcalidrawWrapper />
        </ExcalidrawAPIProvider>
      </Provider>
    </TopErrorBoundary>
  );
};

export default ExcalidrawApp;
