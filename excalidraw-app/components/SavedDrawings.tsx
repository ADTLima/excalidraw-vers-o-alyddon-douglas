import React, { useState, useEffect, useCallback } from "react";
import { saveToGallery, getProjects, getProjectDrawings, deleteFromGallery, saveProject, deleteProject, Project, SavedDrawing } from "../data/gallery";
import { useI18n } from "@excalidraw/excalidraw/i18n";
import { Modal } from "@excalidraw/excalidraw/components/Modal";
import { TrashIcon, save, PlusIcon, LibraryIcon, FreedrawIcon, checkIcon } from "@excalidraw/excalidraw/components/icons";

import "./SavedDrawings.scss";

// Simple back icon
const BackIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M19 12H5M12 19l-7-7 7-7" />
  </svg>
);

export const SavedDrawings = ({
  excalidrawAPI,
  currentProjectId,
  setCurrentProjectId,
  theme,
  userId
}: {
  excalidrawAPI: any;
  currentProjectId: string | null;
  setCurrentProjectId: (id: string | null) => void;
  theme: string;
  userId: number;
}) => {
  const { t } = useI18n();
  
  const [projects, setProjects] = useState<Project[]>([]);
  const [drawings, setDrawings] = useState<SavedDrawing[]>([]);
  const [isCreatingProject, setIsCreatingProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  
  const [newName, setNewName] = useState("");
  
  const [deletingProjectId, setDeletingProjectId] = useState<string | null>(null);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [editingProjectName, setEditingProjectName] = useState("");
  const [errorProjectId, setErrorProjectId] = useState<string | null>(null);

  // ESTADO PARA O MODAL PREMIUM
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    description: string;
    onConfirm: () => void;
    type: "danger" | "warning";
  }>({ isOpen: false, title: "", description: "", onConfirm: () => {}, type: "warning" });

  const isInitialLoad = React.useRef(true);

  const refreshData = useCallback(async () => {
    if (!userId) return;
    const allProjects = await getProjects(userId);
    setProjects(allProjects);
    
    if (currentProjectId) {
      const projDrawings = await getProjectDrawings(userId, currentProjectId);
      setDrawings(projDrawings);
    }
  }, [currentProjectId, userId]);

  useEffect(() => {
    if (isInitialLoad.current) {
      refreshData();
      isInitialLoad.current = false;
    }
  }, [refreshData]);

  const onCreateProject = async () => {
    if (!newProjectName.trim() || !userId) return;
    const updated = await saveProject(userId, { name: newProjectName.trim() });
    await refreshData();
    setIsCreatingProject(false);
    setNewProjectName("");
    
    // Reset the canvas for the new project
    if (excalidrawAPI) {
      excalidrawAPI.resetScene();
    }

    if (updated.length > 0) {
      setCurrentProjectId(updated[0].id);
    }
  };

  const onSaveDrawing = async () => {
    if (!excalidrawAPI || !currentProjectId || !userId) return;
    
    const elements = excalidrawAPI.getSceneElements();
    const appState = excalidrawAPI.getAppState();
    const files = excalidrawAPI.getFiles();
    
    await saveToGallery(userId, {
        projectId: currentProjectId,
        userId: userId,
        name: newName || t("labels.untitled"),
        elements,
        appState,
        files,
    });
    
    await refreshData();
    setNewName("");
  };

  const onLoadDrawing = (item: SavedDrawing) => {
    if (!excalidrawAPI) return;
    if (window.confirm("Carregar esta lousa irá substituir o desenho atual. Continuar?")) {
      excalidrawAPI.updateScene({
        elements: item.elements,
        appState: {
          ...item.appState,
          isLoading: false,
        },
        files: item.files,
        commitToHistory: true,
      });
      setTimeout(() => {
        excalidrawAPI.scrollToContent();
      }, 100);
    }
  };

  const onDeleteDrawing = async (id: string, e: React.MouseEvent) => {
    if (!userId || !currentProjectId) return;
    e.stopPropagation();
    await deleteFromGallery(userId, id, currentProjectId);
    await refreshData();
  };

  const onConfirmDeletion = async (id: string, name: string) => {
    if (!userId) return;
    try {
      console.log(`[UI] Confirmando exclusão inline: ${id} (${name})`);
      
      // Chamar a API de exclusão
      const remainingProjects = await deleteProject(userId, id);
      
      // Feedback visual e sonoro (opcional)
      excalidrawAPI?.setToast({ message: `Projeto "${name}" excluído com sucesso!`, duration: 2000 });
      
      // Atualizar o estado local
      setProjects([...remainingProjects]);
      setDeletingProjectId(null); // Resetar estado de exclusão
      
      if (currentProjectId === id) {
         if (remainingProjects.length > 0) {
           setCurrentProjectId(remainingProjects[0].id);
           // FORÇAR REABERTURA v18: O Excalidraw reseta a UI em trocas de ID. 500ms é o tempo de segurança.
           setTimeout(() => {
              console.log("[v18] Forçando reabertura da galeria...");
              excalidrawAPI?.toggleSidebar({ name: "project-gallery", force: true });
           }, 500);
         } else {
           setCurrentProjectId(null);
           excalidrawAPI?.resetScene();
         }
      }
    } catch (error: any) {
       console.error("[UI] Erro ao excluir projeto:", error);
       window.alert(`ERRO: ${error.message || error}`);
       setDeletingProjectId(null);
    }
  };

  const onDeleteClick = (id: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    
    if (projects.length <= 1) {
      setErrorProjectId(id);
      setTimeout(() => setErrorProjectId(null), 3000);
      return;
    }
    
    setDeletingProjectId(id);
  };


  const onStartEditing = (id: string, name: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingProjectId(id);
    setEditingProjectName(name);
  };

  const onCancelEditing = (e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingProjectId(null);
    setEditingProjectName("");
  };

  const onRenameProject = async (id: string, e?: React.MouseEvent | React.KeyboardEvent) => {
    if (!userId) return;
    if (e) e.stopPropagation();
    if (!editingProjectName.trim()) return;
    
    await saveProject(userId, { id, name: editingProjectName.trim() });
    await refreshData();
    setEditingProjectId(null);
    setEditingProjectName("");

    excalidrawAPI?.setToast({ 
      message: t("toast.fileSaved"), 
      duration: 1500 
    });
  };
  const onSelectProject = async (projectId: string) => {
    // UNIFICADO v6: Apenas muda o ID, o App.tsx cuida da carga pesada e RAM
    setCurrentProjectId(projectId);
  };

  return (
    <div className="saved-drawings">
      <div className="saved-drawings-view projects-view">
        <div className="saved-drawings-action-bar">
          {!isCreatingProject ? (
            <button 
              onClick={() => setIsCreatingProject(true)} 
              className="saved-drawings-save-button primary full-width"
            >
              <div className="icon">{PlusIcon}</div>
              <span>{t("labels.newProject")}</span>
            </button>
          ) : (
            <div className="create-project-inline-form">
              <input
                autoFocus
                type="text"
                placeholder={t("labels.projectPlaceholder")}
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && onCreateProject()}
                className="saved-drawings-input"
              />
              <div className="inline-form-actions">
                <button onClick={() => setIsCreatingProject(false)} className="action-btn-cancel">
                  {t("labels.cancelProject")}
                </button>
                <button onClick={onCreateProject} className="action-btn-confirm">
                  <div className="icon" style={{ width: 14, height: 14 }}>{PlusIcon}</div>
                  {t("labels.createProject")}
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="saved-drawings-list">
          {projects.length === 0 ? (
            <div className="saved-drawings-empty">Nenhum projeto encontrado</div>
          ) : (
            projects.map((proj) => (
              <div key={proj.id} style={{ display: 'flex', flexDirection: 'column' }}>
                {errorProjectId === proj.id && (
                  <div className="delete-error-msg">
                    Você precisa de pelo menos 1 projeto ativo!
                  </div>
                )}
                <div 
                  className={`saved-drawing-card ${currentProjectId === proj.id ? "active" : ""} ${errorProjectId === proj.id ? "vibrate-red" : ""}`}
                  onClick={() => onSelectProject(proj.id)}
                >
                  <div className="saved-drawing-info">
                    {editingProjectId === proj.id ? (
                      <div className="edit-project-inline" onClick={(e) => e.stopPropagation()}>
                        <input
                          autoFocus
                          type="text"
                          value={editingProjectName}
                          onChange={(e) => setEditingProjectName(e.target.value)}
                          onBlur={() => setEditingProjectId(null)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") onRenameProject(proj.id);
                            if (e.key === "Escape") setEditingProjectId(null);
                          }}
                          className="edit-project-input"
                        />
                      </div>
                    ) : (
                      <>
                        <div className="saved-drawing-name" title={proj.name}>
                          {proj.name}
                        </div>
                        <div className="saved-drawing-date">
                          Ativo desde: {new Date(proj.updatedAt).toLocaleDateString("pt-BR")}
                        </div>
                      </>
                    )}
                  </div>
                  <div className="saved-drawing-actions">
                    {editingProjectId === proj.id ? (
                      <button 
                        className="confirm-edit-btn action-btn success"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          onRenameProject(proj.id);
                        }}
                        title={t("buttons.confirm")}
                      >
                        {checkIcon}
                      </button>
                    ) : deletingProjectId === proj.id ? (
                      <div className="inline-confirmation-group" style={{ display: 'flex', gap: '8px' }}>
                        <button 
                          className="confirm-delete-btn action-btn success"
                          onClick={(e) => {
                            e.stopPropagation();
                            onConfirmDeletion(proj.id, proj.name);
                          }}
                          title="Confirmar Exclusão"
                          style={{ color: '#40c057', background: 'rgba(64, 192, 87, 0.1)', border: 'none', borderRadius: '50%', padding: '6px' }}
                        >
                          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="20 6 9 17 4 12"></polyline>
                          </svg>
                        </button>
                        <button 
                          className="cancel-delete-btn action-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeletingProjectId(null);
                          }}
                          title="Cancelar"
                          style={{ color: '#adb5bd', background: 'rgba(0,0,0,0.05)', border: 'none', borderRadius: '50%', padding: '6px' }}
                        >
                          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="18" y1="6" x2="6" y2="18"></line>
                            <line x1="6" y1="6" x2="18" y2="18"></line>
                          </svg>
                        </button>
                      </div>
                    ) : (
                      <>
                        <button 
                          className="edit-btn action-btn primary" 
                          onClick={(e) => onStartEditing(proj.id, proj.name, e)} 
                          title="Renomear Projeto"
                          style={{ marginRight: '8px' }}
                        >
                          {FreedrawIcon}
                        </button>
                        <button 
                          id={`delete-project-${proj.id}`}
                          className="delete-btn action-btn danger" 
                          onClick={(e) => onDeleteClick(proj.id, e)} 
                          title="Excluir Projeto"
                        >
                          {TrashIcon}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {confirmModal.isOpen && (
        <Modal
          maxWidth={400}
          onCloseRequest={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
          labelledBy="confirm-modal-title"
        >
          <div className="confirm-modal-content" style={{ padding: "0 20px 20px" }}>
            <h2 id="confirm-modal-title" style={{ fontSize: "1.2rem", marginBottom: "15px", fontWeight: "bold" }}>
              {confirmModal.title}
            </h2>
            <p style={{ marginBottom: 20, lineHeight: 1.5, opacity: 0.8 }}>{confirmModal.description}</p>
            <div className="modal-actions" style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              {confirmModal.type === "danger" && (
                <button 
                  className="action-btn-cancel" 
                  onClick={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
                  style={{ padding: "8px 16px", borderRadius: 6, cursor: "pointer", border: "1px solid rgba(0,0,0,0.1)" }}
                >
                  Cancelar
                </button>
              )}
              <button 
                className={`action-btn-confirm ${confirmModal.type}`}
                onClick={async (e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  console.log("[UI] Clicado em CONFIRMAR EXCLUSÃO (v5)");
                  // Desativar botão para evitar cliques múltiplos
                  (e.currentTarget as HTMLButtonElement).disabled = true;
                  (e.currentTarget as HTMLButtonElement).innerText = "Excluindo...";
                  await confirmModal.onConfirm();
                }}
                style={{ 
                  padding: "10px 20px", 
                  borderRadius: 8, 
                  cursor: "pointer", 
                  border: "none",
                  backgroundColor: confirmModal.type === "danger" ? "#ff4d4f" : "var(--color-primary)",
                  color: "white",
                  fontWeight: "bold",
                  zIndex: 999999
                }}
              >
                {confirmModal.type === "danger" ? "DELETAR AGORA (v5)" : "Entendido"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
