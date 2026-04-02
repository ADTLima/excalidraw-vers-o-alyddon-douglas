import { DefaultSidebar, Sidebar, THEME } from "@excalidraw/excalidraw";
import {
  messageCircleIcon,
  presentationIcon,
} from "@excalidraw/excalidraw/components/icons";
import { LinkButton } from "@excalidraw/excalidraw/components/LinkButton";
import { useUIAppState } from "@excalidraw/excalidraw/context/ui-appState";
import { SavedDrawings } from "./SavedDrawings";
import { useI18n } from "@excalidraw/excalidraw/i18n";

import "./AppSidebar.scss";

export const AppSidebar = ({ 
  excalidrawAPI,
  currentProjectId,
  setCurrentProjectId,
  currentUser,
  onLogout
}: { 
  excalidrawAPI: any | null,
  currentProjectId: string | null,
  setCurrentProjectId: (id: string | null) => void,
  currentUser: any,
  onLogout: () => void
}) => {
  const { theme, openSidebar } = useUIAppState();
  const { t } = useI18n();

  return (
    <DefaultSidebar>
      <DefaultSidebar.TabTriggers>
        <Sidebar.TabTrigger
          tab="comments"
          style={{ opacity: openSidebar?.tab === "comments" ? 1 : 0.4 }}
        >
          {messageCircleIcon}
        </Sidebar.TabTrigger>
        <Sidebar.TabTrigger
          tab="presentation"
          style={{ opacity: openSidebar?.tab === "presentation" ? 1 : 0.4 }}
        >
          {presentationIcon}
        </Sidebar.TabTrigger>
      </DefaultSidebar.TabTriggers>
      <Sidebar.Tab tab="projects">
        <div style={{ padding: "12px", borderBottom: "1px solid var(--sidebar-border-color)", marginBottom: "12px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontSize: "12px", fontWeight: "600", opacity: 0.7 }}>
            Olá, {currentUser?.username || currentUser?.email}
          </div>
          <button 
            onClick={onLogout}
            style={{ 
              background: "transparent", 
              border: "1px solid #ff4d4f", 
              color: "#ff4d4f", 
              fontSize: "10px", 
              padding: "4px 8px", 
              borderRadius: "4px",
              cursor: "pointer",
              fontWeight: "600"
            }}
          >
            SAIR
          </button>
        </div>
        <SavedDrawings 
          excalidrawAPI={excalidrawAPI}
          currentProjectId={currentProjectId}
          setCurrentProjectId={setCurrentProjectId}
          theme={theme}
          userId={currentUser?.id}
        />
      </Sidebar.Tab>
      <Sidebar.Tab tab="comments">
        <div className="app-sidebar-promo-container">
          <div
            className="app-sidebar-promo-image"
            style={{
              ["--image-source" as any]: `url(/oss_promo_comments_${
                theme === THEME.DARK ? "dark" : "light"
              }.jpg)`,
              opacity: 0.7,
            }}
          />
          <div className="app-sidebar-promo-text">
            Make comments with Excalidraw+
          </div>
          <LinkButton
            href={`${
              import.meta.env.VITE_APP_PLUS_LP
            }/plus?utm_source=excalidraw&utm_medium=app&utm_content=comments_promo#excalidraw-redirect`}
          >
            Sign up now
          </LinkButton>
        </div>
      </Sidebar.Tab>
      <Sidebar.Tab tab="presentation" className="px-3">
        <div className="app-sidebar-promo-container">
          <div
            className="app-sidebar-promo-image"
            style={{
              ["--image-source" as any]: `url(/oss_promo_presentations_${
                theme === THEME.DARK ? "dark" : "light"
              }.svg)`,
              backgroundSize: "60%",
              opacity: 0.4,
            }}
          />
          <div className="app-sidebar-promo-text">
            Create presentations with Excalidraw+
          </div>
          <LinkButton
            href={`${
              import.meta.env.VITE_APP_PLUS_LP
            }/plus?utm_source=excalidraw&utm_medium=app&utm_content=presentations_promo#excalidraw-redirect`}
          >
            Sign up now
          </LinkButton>
        </div>
      </Sidebar.Tab>
    </DefaultSidebar>
  );
};
