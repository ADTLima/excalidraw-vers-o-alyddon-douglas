import React from "react";
import { Sidebar } from "@excalidraw/excalidraw";
import { SavedDrawings } from "./SavedDrawings";
import "./ProjectSidebar.scss";

export const ProjectSidebar = ({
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
  return (
    <Sidebar name="project-gallery" className="project-sidebar">
      <Sidebar.Header>Galeria de Projetos (v7 - Final)</Sidebar.Header>
      <SavedDrawings 
        excalidrawAPI={excalidrawAPI} 
        currentProjectId={currentProjectId} 
        setCurrentProjectId={setCurrentProjectId}
        theme={theme}
        userId={userId}
      />
    </Sidebar>
  );
};
