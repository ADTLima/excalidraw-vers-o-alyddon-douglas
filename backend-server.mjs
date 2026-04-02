import express from 'express';
import mysql from 'mysql2/promise';
import cors from 'cors';
import bodyParser from 'body-parser';

const app = express();
const port = 4000;

// Configuração do CORS TOTALMENTE PERMISSIVA para evitar erros de Chrome
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(bodyParser.json({ limit: '100mb' })); 

// Pool de conexão com o MySQL do XAMPP
const pool = mysql.createPool({
  host: 'localhost',
  user: 'root',
  password: 'root', 
  database: 'excalidraw_db',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

// Testar Conexão e aumentar limite de pacote
pool.getConnection()
  .then(async (connection) => {
    console.log('✅ SUPER SERVIDOR CONECTADO AO MYSQL (excalidraw_db)');
    try {
      await connection.execute('SET GLOBAL max_allowed_packet=104857600'); // 100MB
      console.log('🚀 MySQL max_allowed_packet AUMENTADO para 100MB!');
    } catch (e) {
      console.warn('⚠️ Não foi possível aumentar max_allowed_packet (sem privilégios?).');
    }
    connection.release();
  })
  .catch(err => {
    console.error('❌ ERRO DE CONEXÃO:', err.message);
    console.log('💡 Dica: Verifique se o MySQL no XAMPP está ligado.');
  });

// --- API ROUTES ---

// Rota de Teste (para o navegador)
app.get('/', (req, res) => {
  res.send('🚀 Servidor de Sincronização está Online!');
});

// 1. Salvar ou Atualizar Desenho (Com Auto-Criação de User/Project)
app.post('/api/drawings', async (req, res) => {
    const { id, projectId, userId, name, elements, appState, files } = req.body;
    
    // SANITIZAÇÃO v31: Impede que o ID genérico "{version}" seja salvo como chave
    const isArray = Array.isArray(files);
    const sanitizedFiles = {};
    if (files && typeof files === "object" && !isArray) {
      Object.entries(files).forEach(([key, val]) => {
        if (key === "{version}" || key === "undefined") {
          const newKey = val.id && val.id !== "{version}" ? val.id : `img_scrub_${Math.random().toString(36).substr(2, 9)}`;
          console.log(`[BACKEND_SCRUB] Renomeando ID proibido: ${key} -> ${newKey}`);
          sanitizedFiles[newKey] = { ...val, id: newKey };
        } else {
          sanitizedFiles[key] = val;
        }
      });
    }

    const fileKeys = Object.keys(sanitizedFiles);
    console.log(`[BACKEND_DEBUG] Recebendo ${fileKeys.length} arquivos (${isArray ? 'ARRAY' : 'OBJECT'}).`);
    if (fileKeys.length > 0) {
      console.log(`[BACKEND_KEYS] IDs: ${JSON.stringify(fileKeys.slice(0, 5))}${fileKeys.length > 5 ? '...' : ''}`);
    }
    
    if (!id || !userId) {
    return res.status(400).json({ error: 'ID e UserId são obrigatórios' });
  }

  console.log(`📥 Recebendo desenho do Usuário ${userId} [Projeto: ${projectId}]...`);

  try {
    // A) GARANTIR QUE O USUÁRIO EXISTE NO MYSQL
    await pool.execute(
      'INSERT IGNORE INTO users (id, email, username, createdAt) VALUES (?, ?, ?, ?)',
      [userId, `user_${userId}@local.com`, `Usuário ${userId}`, Date.now()]
    );

    // B) GARANTIR QUE O PROJETO EXISTE NO MYSQL
    if (projectId && name) {
      await pool.execute(
        'INSERT INTO projects (id, userId, name, updatedAt) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE name = VALUES(name), updatedAt = VALUES(updatedAt)',
        [projectId, userId, name, Date.now()]
      );
    }

    // C) SALVAR O DESENHO
    const fileCount = Object.keys(files || {}).length;
    console.log(`[GALLERY_DEBUG] Salvando ${fileCount} arquivos:`, Object.keys(files || {}));
    
    const query = `
      INSERT INTO drawings (id, projectId, userId, name, elements, appState, files, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE 
        name = VALUES(name),
        elements = VALUES(elements),
        appState = VALUES(appState),
        files = VALUES(files),
        updatedAt = VALUES(updatedAt)
    `;
    
    await pool.execute(query, [
      id, projectId, userId, name || 'Sem Nome', 
      JSON.stringify(elements), JSON.stringify(appState), JSON.stringify(sanitizedFiles), Date.now()
    ]);

    console.log(`✅ Desenho ${id} SALVO COM SUCESSO no MySQL!`);
    res.json({ success: true, message: 'Salvo no MySQL!' });
  } catch (error) {
    if (error.code === 'ER_NET_PACKET_TOO_LARGE') {
      console.error(`⚠️ Desenho muito grande para o MySQL (${id}). Otimize o desenho ou aumente o max_allowed_packet no my.ini.`);
      return res.status(413).json({ error: 'Desenho muito grande para o servidor' });
    }
    console.error('❌ Erro Crítico ao salvar no MySQL:', error);
    res.status(500).json({ error: error.message });
  }
});

// 2. Buscar desenhos de um projeto
app.get('/api/drawings/:userId/:projectId', async (req, res) => {
  try {
    const [rows] = await pool.execute(
      'SELECT * FROM drawings WHERE userId = ? AND projectId = ?', 
      [req.params.userId, req.params.projectId]
    );
    
    const formatted = rows.map(row => {
      try {
        return {
          ...row,
          elements: typeof row.elements === 'string' ? JSON.parse(row.elements) : row.elements,
          appState: typeof row.appState === 'string' ? JSON.parse(row.appState) : row.appState,
          files: typeof row.files === 'string' ? JSON.parse(row.files) : row.files
        };
      } catch (e) {
        console.error(`⚠️ Erro ao parsear JSON do desenho ${row.id}:`, e.message);
        return row;
      }
    });

    res.json(formatted);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 3. Buscar todos os desenhos de um usuário
app.get('/api/all-drawings/:userId', async (req, res) => {
  try {
    const [rows] = await pool.execute(
      'SELECT * FROM drawings WHERE userId = ?', 
      [req.params.userId]
    );
    
    const formatted = rows.map(row => {
      try {
        return {
          ...row,
          elements: typeof row.elements === 'string' ? JSON.parse(row.elements) : row.elements,
          appState: typeof row.appState === 'string' ? JSON.parse(row.appState) : row.appState,
          files: typeof row.files === 'string' ? JSON.parse(row.files) : row.files
        };
      } catch (e) {
        return row;
      }
    });

    res.json(formatted);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 4. Buscar todos os projetos de um usuário (VERSÃO LEVE - SEM ELEMENTS)
app.get('/api/projects/:userId', async (req, res) => {
  try {
    // Pegamos apenas o essencial para a lista ser rápida
    const [rows] = await pool.execute(
      'SELECT id, userId, name, updatedAt FROM projects WHERE userId = ? ORDER BY updatedAt DESC', 
      [req.params.userId]
    );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 5. Criar/Atualizar Projeto diretamente
app.post('/api/projects', async (req, res) => {
  const { id, userId, name } = req.body;
  try {
      // Garantir usuário antes
      await pool.execute(
        'INSERT IGNORE INTO users (id, email, username, createdAt) VALUES (?, ?, ?, ?)',
        [userId, `user_${userId}@local.com`, `Usuário ${userId}`, Date.now()]
      );

    await pool.execute(
      'INSERT INTO projects (id, userId, name, updatedAt) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE name = VALUES(name), updatedAt = VALUES(updatedAt)',
      [id, userId, name, Date.now()]
    );
    console.log(`📂 Projeto ${name} sincronizado!`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 6. DELETAR PROJETO (E SEUS DESENHOS)
app.delete('/api/projects/:userId/:id', async (req, res) => {
  const { userId, id } = req.params;
  console.log(`🗑️ Deletando Projeto ${id} do usuário ${userId}...`);
  try {
    // Deleta os desenhos do projeto primeiro
    await pool.execute('DELETE FROM drawings WHERE userId = ? AND projectId = ?', [userId, id]);
    // Deleta o projeto
    await pool.execute('DELETE FROM projects WHERE userId = ? AND id = ?', [userId, id]);
    
    console.log(`✅ Projeto ${id} e seus desenhos removidos do MySQL.`);
    res.json({ success: true });
  } catch (error) {
    console.error('❌ Erro ao deletar projeto:', error);
    res.status(500).json({ error: error.message });
  }
});

app.listen(port, () => {
  console.log(`\n***************************************************`);
  console.log(`🚀 SUPER SERVIDOR ATIVO em http://localhost:${port}`);
  console.log(`Acompanhe este terminal para ver os dados chegando!`);
  console.log(`***************************************************\n`);
});
