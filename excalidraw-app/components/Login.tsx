import React, { useState } from "react";
import { db, seedAdminUser } from "../data/db";
import { syncUserData } from "../data/gallery";
import "./Login.scss";

interface LoginProps {
  onLogin: (user: any) => void;
  theme: string;
}

export const Login: React.FC<LoginProps> = ({ onLogin, theme }) => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isRegistering, setIsRegistering] = useState(false);
  const [username, setUsername] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setIsLoading(true);
    
    try {
      // Garantir usuário admin no primeiro acesso
      await seedAdminUser();

      if (isRegistering) {
        if (!email || !password || !username) {
          setError("Preencha todos os campos.");
          setIsLoading(false);
          return;
        }
        
        const existing = await db.users.where("email").equals(email).first();
        if (existing) {
          setError("Email já cadastrado.");
          setIsLoading(false);
          return;
        }

        const id = await db.users.add({
          email,
          password,
          username,
          createdAt: Date.now(),
        });
        
        const newUser = await db.users.get(id);
        if (newUser) {
          // Criar projeto padrão para novo registro
          await db.projects.add({
            id: crypto.randomUUID(),
            userId: newUser.id!,
            name: "Projeto Inicial",
            updatedAt: Date.now()
          });
          onLogin(newUser);
        }
      } else {
        const user = await db.users.where("email").equals(email).first();
        if (user && user.password === password) {
          // Garantir projeto padrão ao logar
          const projects = await db.projects.where("userId").equals(user.id!).toArray();
          if (projects.length === 0) {
            await db.projects.add({
              id: crypto.randomUUID(),
              userId: user.id!,
              name: "Projeto Inicial",
              updatedAt: Date.now()
            });
          }
          // Sincronizar dados do MySQL antes de finalizar login
          await syncUserData(user.id!);
          onLogin(user);
        } else {
          setError("Email ou senha incorretos.");
        }
      }
    } catch (err) {
      setError("Ocorreu um erro inesperado.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className={`login-wrapper ${theme}`}>
      <div className="mesh-gradient"></div>
      <div className="login-container">
        <div className="login-card">
          <div className="login-header">
            <div className="brand-icon">
              <svg viewBox="0 0 512 512" width="40" height="40">
                <path fill="currentColor" d="M448 344L288 184l-80 80-96-96-32 32 128 128 80-80 128 128 32-32z"/>
              </svg>
            </div>
            <h1>Excalidraw Alysson</h1>
            <p className="subtitle">
              {isRegistering ? "Crie sua conta local para começar" : "Bem-vindo de volta ao seu espaço criativo"}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="login-form">
            {isRegistering && (
              <div className="form-input-group">
                <label>Nome de Usuário</label>
                <div className="input-with-icon">
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                    <circle cx="12" cy="7" r="4"></circle>
                  </svg>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Seu nome"
                    autoFocus
                  />
                </div>
              </div>
            )}
            <div className="form-input-group">
              <label>E-mail</label>
              <div className="input-with-icon">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
                  <polyline points="22,6 12,13 2,6"></polyline>
                </svg>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@example"
                  autoFocus={!isRegistering}
                />
              </div>
            </div>
            <div className="form-input-group">
              <label>Senha</label>
              <div className="input-with-icon">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                  <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                </svg>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="admin123"
                />
              </div>
            </div>

            {error && (
              <div className="error-alert">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10"></circle>
                  <line x1="12" y1="8" x2="12" y2="12"></line>
                  <line x1="12" y1="16" x2="12.01" y2="16"></line>
                </svg>
                {error}
              </div>
            )}

            <button type="submit" className={`submit-button ${isLoading ? 'loading' : ''}`} disabled={isLoading}>
              {isLoading ? (
                <span className="loader"></span>
              ) : (
                isRegistering ? "Criar Conta" : "Entrar"
              )}
            </button>
          </form>

          <div className="login-footer">
            <button 
              type="button" 
              onClick={() => {
                setIsRegistering(!isRegistering);
                setError("");
              }}
              className="switch-button"
            >
              {isRegistering 
                ? "Já tem uma conta? Conectar-se" 
                : "Ainda não tem conta? Criar acesso local"}
            </button>
            <div className="storage-info">
              <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
              </svg>
              Dados isolados localmente neste navegador
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
