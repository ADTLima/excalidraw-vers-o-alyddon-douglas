# Histórico de Alterações - Projeto Excalidraw Customizado

Este documento registra as principais modificações realizadas no Excalidraw original para implementar um sistema de gestão de projetos local, focado em UX premium e controle simplificado.

## 1. Sistema de Gestão de Projetos
- **Criação de Projetos**: Implementada funcionalidade para criar múltiplos projetos nomeados.
- **Persistência Local**: Todos os dados são salvos no `localStorage` sob as chaves `excalidraw-projects` (metadados) e `excalidraw-gallery-v2` (desenhos).
- **Auto-carregamento**: Ao selecionar um projeto na lista, o conteúdo é carregado instantaneamente na lousa sem necessidade de navegação em submenus.

## 2. Interface do Usuário (UI/UX)
- **Barra Lateral de Projetos**:
    - Design flutuante com efeito **Glassmorphism** (transparência, desfoque e sombras suaves).
    - Posicionamento à esquerda para não interferir nas ferramentas principais.
    - Indicador visual **"ATIVO"** em roxo para o projeto que está atualmente em edição.
- **Botões de Ação Superiores**:
    - Localizados no canto superior esquerdo, perfeitamente alinhados (centro em 36px Y) e simétricos com o menu principal do Excalidraw.
    - **Botão de Pasta**: Alterna a visibilidade da lista de projetos.
    - **Botão de Disquete**: Salvamento manual e imediato (estética unificada ao botão de pasta).
    - **Botão de Nuvem (Auto-Save)**: Toggle visual que indica o estado do salvamento automático (Verde = Ativado / Vermelho = Desativado).

## 3. Lógica de Salvamento e Histórico
- **Simplificação de Versões**: Removido o histórico de edições passadas para cada projeto. Agora, o sistema mantém apenas a **versão mais recente**, sobrescrevendo-a a cada salvamento para manter a lista limpa.
- **Salvamento Automático (Debounced)**: Implementada lógica que salva o progresso automaticamente após 2 segundos de inatividade, caso a nuvem esteja verde.
- **Sanitização de Dados**: Implementada limpeza de metadados (como `collaborators`) antes do salvamento para evitar erros de desserialização ao recarregar a página.

## 4. Mudanças Técnicas Relevantes
- **`excalidraw-app/App.tsx`**: Centralização da lógica de UI customizada, estados de projeto e hooks de salvamento.
- **`excalidraw-app/data/gallery.ts`**: Refatoração completa da camada de dados para suportar "upsert" (atualização ou inserção) de desenhos por ID de projeto.
- **`components/ProjectSidebar.tsx`**: Novo componente para gestão visual dos projetos.
- **Estilos SCSS**: Criação de sistemas de design consistentes para os componentes `ProjectSidebar` e `SavedDrawings` usando variáveis CSS nativas do Excalidraw.
## 5. Remoção de Elementos Promocionais (Excalidraw+)
- **Limpeza de Interface**: Removidos todos os banners, botões e links que faziam propaganda do serviço pago "Excalidraw+".
- **Menu Principal**: Eliminados os itens "Sign up", "Sign in" e o link direto para o Excalidraw+.
- **Rodapé e Welcome Screen**: Removidos ícones e convites de cadastro, garantindo uma interface 100% focada no usuário local.
- **Diálogos de Exportação**: Removida a funcionalidade de exportação para a nuvem proprietária do Excalidraw, simplificando o fluxo para uso estritamente privado.

## 6. Correções de Estabilidade (Bugfixes)
- **Botão de Excluir Projeto**: Corrigida a falha onde o botão de excluir não disparava o comando. A interatividade agora é garantida por um `z-index` superior e pela remoção definitiva da pílula "ATIVO".
- **Modo de Exclusão Robusta**: Removido temporariamente o diálogo `window.confirm` para evitar bloqueios do navegador. O botão agora é vermelho vibrante e possui uma área de clique ampliada para garantir a ativação imediata.
- **Persistência de Exclusão**: Ajustada a lógica do banco de dados local para permitir listas vazias, evitando que o sistema recriasse automaticamente um projeto padrão logo após a sua exclusão.

---
*Documento atualizado em 02/04/2026 para registrar as melhorias de isolamento e restauração estrutural.*

## 7. Isolamento de Ambientes e Sincronização
- **Hard Reset de Cena**: Implementada lógica que limpa o `localStorage` global (rascunhos do Excalidraw) ao alternar entre projetos, garantindo que o conteúdo de um projeto não "vaze" para o outro.
- **Carregamento Preciso de Arquivos**: Ajustada a ordem de injeção para que imagens (BinaryFiles) sejam carregadas no motor do Excalidraw *antes* da renderização dos elementos, evitando ícones de "imagem quebrada" durante a troca de pastas.
- **Restauração Estrutural (App.tsx)**: Refatoração completa da estrutura do componente principal para corrigir erros de escopo e tipagem, garantindo que `ExcalidrawWrapper` retorne um JSX válido e estável.
- **UX de Transição**: Adicionado estado visual de "Loading" durante a alternância de projetos e comando automático de scroll para o conteúdo assim que a nova pasta é aberta.
