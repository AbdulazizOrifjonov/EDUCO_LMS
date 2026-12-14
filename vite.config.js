import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { spawn } from 'child_process';

function syncStoragePlugin() {
  const dataDir = path.resolve(__dirname, './.data');
  const dbFile = path.resolve(dataDir, 'db.json');
  const uploadsDir = path.resolve(dataDir, 'uploads');
  const sseClients = new Set();

  const getDb = () => {
    try {
      if (fs.existsSync(dbFile)) {
        return JSON.parse(fs.readFileSync(dbFile, 'utf-8'));
      }
    } catch (e) {}
    return null;
  };

  const saveDb = (data) => {
    try {
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      data._sync_version = (data._sync_version || 0) + 1;
      data._updated_at = Date.now();
      const tmpFile = `${dbFile}.tmp-${process.pid}-${Date.now()}`;
      fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf-8');
      fs.renameSync(tmpFile, dbFile);
    } catch (e) {
      console.error('Error saving db:', e);
    }
  };

  // Smart multi-client collection merge: unions by ID, preserves newest edits, enforces deletes
  const mergeCollections = (current = {}, incoming = {}) => {
    const merged = { ...current };
    const deletedSet = new Set(Array.isArray(current._deleted_ids) ? current._deleted_ids : []);
    if (incoming.deletedId) deletedSet.add(String(incoming.deletedId));
    if (incoming._deleted_ids && Array.isArray(incoming._deleted_ids)) {
      incoming._deleted_ids.forEach((id) => deletedSet.add(String(id)));
    }
    merged._deleted_ids = Array.from(deletedSet);

    for (const [key, val] of Object.entries(incoming)) {
      if (key === 'deletedId' || key === '_deleted_ids') continue;

      if (Array.isArray(val)) {
        const isWebsiteCollection = key.startsWith('educo_db_website_');
        const existingList = Array.isArray(current[key]) ? current[key] : [];

        // For website collections, the client sends the authoritative updated list.
        // Recognize omitted items as deleted so they are never resurrected!
        if (isWebsiteCollection) {
          const incomingIds = new Set(val.map((item) => String(item?.id || item?.username || '')).filter(Boolean));
          existingList.forEach((oldItem) => {
            const oldId = String(oldItem?.id || oldItem?.username || '');
            if (oldId && !incomingIds.has(oldId)) {
              deletedSet.add(oldId);
            }
          });
          merged[key] = val.filter((item) => {
            const id = String(item?.id || item?.username || '');
            return !deletedSet.has(id);
          });
          continue;
        }

        const map = new Map();

        // 1. Populate existing server records (excluding known deleted IDs)
        existingList.forEach((item) => {
          if (!item || typeof item !== 'object') return;
          const id = String(item.id || item.username || '');
          if (id && !deletedSet.has(id)) {
            map.set(id, item);
          }
        });

        // 2. Upsert incoming records from client
        val.forEach((item) => {
          if (!item || typeof item !== 'object') return;
          const id = String(item.id || item.username || '');
          if (!id || deletedSet.has(id)) return;

          if (!map.has(id)) {
            map.set(id, item);
          } else {
            const old = map.get(id);
            const oldTs = new Date(old.updated_at || old.created_at || 0).getTime();
            const newTs = new Date(item.updated_at || item.created_at || 0).getTime();
            if (newTs >= oldTs || isNaN(oldTs)) {
              map.set(id, { ...old, ...item });
            }
          }
        });

        // 3. Clean list filtered against deletedSet
        merged[key] = Array.from(map.values()).filter((item) => {
          const id = String(item.id || item.username || '');
          return !deletedSet.has(id);
        });
      } else if (val && typeof val === 'object') {
        merged[key] = { ...(current[key] || {}), ...val };
      } else {
        merged[key] = val;
      }
    }

    return merged;
  };

  // A sync message carries the whole database (~1 MB). A tab that stops reading (e.g. a
  // throttled background tab) would make Node buffer every message forever and the dev
  // server eventually dies with "heap out of memory". Drop such clients instead; the
  // browser's EventSource reconnects and resyncs by itself.
  const MAX_SSE_BACKLOG_BYTES = 4 * 1024 * 1024;
  const broadcastRealtime = (payload) => {
    const msg = `data: ${JSON.stringify(payload)}\n\n`;
    sseClients.forEach((client) => {
      try {
        if (client.writableEnded || client.destroyed || !client.writable) {
          sseClients.delete(client);
          return;
        }
        if (client.writableLength > MAX_SSE_BACKLOG_BYTES) {
          sseClients.delete(client);
          client.end();
          return;
        }
        client.write(msg);
      } catch (_) {
        sseClients.delete(client);
      }
    });
  };

  return {
    name: 'sync-storage-plugin',
    configureServer(server) {
      // 1. Realtime Server-Sent Events (SSE) Stream (handles both /api/realtime and /api/realtime-stream)
      const handleRealtimeSSE = (req, res, next) => {
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('X-Accel-Buffering', 'no');
        if (typeof res.flushHeaders === 'function') {
          res.flushHeaders();
        }

        let keepAlive = null;
        const cleanup = () => {
          if (keepAlive) {
            clearInterval(keepAlive);
            keepAlive = null;
          }
          sseClients.delete(res);
        };

        res.on('error', cleanup);
        res.on('close', cleanup);
        res.on('finish', cleanup);
        req.on('close', cleanup);

        if (res.writableEnded || res.destroyed) return;
        try {
          res.write(': connected\n\n');
        } catch (_) {
          cleanup();
          return;
        }
        sseClients.add(res);

        keepAlive = setInterval(() => {
          if (res.writableEnded || res.destroyed || !res.writable) {
            cleanup();
            return;
          }
          try {
            res.write(': ping\n\n');
          } catch (_) {
            cleanup();
          }
        }, 15000);
      };
      server.middlewares.use('/api/realtime', handleRealtimeSSE);
      server.middlewares.use('/api/realtime-stream', handleRealtimeSSE);

      // 2. Chat / Media Upload Endpoint
      server.middlewares.use('/api/chat/upload', (req, res, next) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

        if (req.method === 'OPTIONS') {
          res.statusCode = 204;
          res.end();
          return;
        }

        if (req.method === 'GET') {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ status: 'online', service: 'EDUCO SMS Gateway Proxy' }));
          return;
        }

        if (req.method === 'POST') {
          const contentType = req.headers['content-type'] || '';
          const chunks = [];
          req.on('data', (chunk) => chunks.push(chunk));
          req.on('end', () => {
            try {
              const fullBuffer = Buffer.concat(chunks);
              if (!fs.existsSync(uploadsDir)) {
                fs.mkdirSync(uploadsDir, { recursive: true });
              }

              let savedFileName = `media_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
              let fileBuffer = fullBuffer;

              const boundaryMatch = contentType.match(/boundary=([^\s;]+)/i);
              if (boundaryMatch) {
                const boundary = boundaryMatch[1];
                const boundaryBuf = Buffer.from('--' + boundary);
                const startIdx = fullBuffer.indexOf(boundaryBuf);
                if (startIdx !== -1) {
                  const headerStart = startIdx + boundaryBuf.length;
                  const headerEnd = fullBuffer.indexOf(Buffer.from('\r\n\r\n'), headerStart);
                  if (headerEnd !== -1) {
                    const headerStr = fullBuffer.slice(headerStart, headerEnd).toString('utf-8');
                    const fnMatch = headerStr.match(/filename="?([^";\r\n]+)"?/i);
                    if (fnMatch) {
                      const orig = fnMatch[1].trim();
                      const ext = path.extname(orig) || '';
                      const base = path.basename(orig, ext).replace(/[^a-zA-Z0-9_-]/g, '_');
                      savedFileName = `${base}_${Date.now()}${ext || '.bin'}`;
                    }
                    const dataStart = headerEnd + 4;
                    const nextBoundary = fullBuffer.indexOf(boundaryBuf, dataStart);
                    let dataEnd = nextBoundary !== -1 ? nextBoundary : fullBuffer.length;
                    if (dataEnd > 2 && fullBuffer[dataEnd - 2] === 13 && fullBuffer[dataEnd - 1] === 10) {
                      dataEnd -= 2;
                    }
                    fileBuffer = fullBuffer.slice(dataStart, dataEnd);
                  }
                }
              }

              const targetFilePath = path.resolve(uploadsDir, savedFileName);
              fs.writeFileSync(targetFilePath, fileBuffer);

              res.setHeader('Content-Type', 'application/json');
              res.end(
                JSON.stringify({
                  success: true,
                  url: `/api/chat/media/${encodeURIComponent(savedFileName)}`,
                  fileName: savedFileName,
                  size: fileBuffer.length,
                })
              );
            } catch (err) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: err.message }));
            }
          });
          return;
        }
        next();
      });

      // 3. Media Serving with Byte-Range seeking support for video and audio
      server.middlewares.use('/api/chat/media', (req, res, next) => {
        if (req.method === 'GET' || req.method === 'HEAD') {
          res.setHeader('Access-Control-Allow-Origin', '*');
          const parsedUrl = req.url.split('?')[0].replace(/^\//, '');
          const cleanName = path.basename(decodeURIComponent(parsedUrl));
          const targetFilePath = path.resolve(uploadsDir, cleanName);

          if (fs.existsSync(targetFilePath) && fs.statSync(targetFilePath).isFile()) {
            const stat = fs.statSync(targetFilePath);
            const ext = path.extname(targetFilePath).toLowerCase();
            const mimeTypes = {
              '.mp4': 'video/mp4',
              '.webm': 'video/webm',
              '.mov': 'video/quicktime',
              '.mp3': 'audio/mpeg',
              '.wav': 'audio/wav',
              '.ogg': 'audio/ogg',
              '.oga': 'audio/ogg',
              '.m4a': 'audio/mp4',
              '.jpg': 'image/jpeg',
              '.jpeg': 'image/jpeg',
              '.png': 'image/png',
              '.gif': 'image/gif',
              '.webp': 'image/webp',
              '.pdf': 'application/pdf',
              '.txt': 'text/plain',
            };
            const contentType = mimeTypes[ext] || 'application/octet-stream';
            res.setHeader('Content-Type', contentType);
            res.setHeader('Accept-Ranges', 'bytes');

            const range = req.headers.range;
            if (range) {
              const parts = range.replace(/bytes=/, '').split('-');
              const start = parseInt(parts[0], 10);
              const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
              const chunksize = end - start + 1;
              res.statusCode = 206;
              res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
              res.setHeader('Content-Length', chunksize);
              fs.createReadStream(targetFilePath, { start, end }).pipe(res);
            } else {
              res.setHeader('Content-Length', stat.size);
              fs.createReadStream(targetFilePath).pipe(res);
            }
            return;
          }
        }
        next();
      });

      // 4. Store Sync with SSE Realtime Push
      server.middlewares.use('/api/sync-store', (req, res, next) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

        if (req.method === 'OPTIONS') {
          res.statusCode = 204;
          res.end();
          return;
        }

        if (req.method === 'GET') {
          const db = getDb() || {};
          const bodyStr = JSON.stringify(db);
          // High-precision cryptographic MD5 hash of entire database payload
          const hash = crypto.createHash('md5').update(bodyStr).digest('hex');
          const etag = `"${hash}"`;
          if (req.headers['if-none-match'] === etag) {
            res.statusCode = 304;
            res.end();
            return;
          }
          res.setHeader('ETag', etag);
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.setHeader('Pragma', 'no-cache');
          res.setHeader('Content-Type', 'application/json');
          res.end(bodyStr);
          return;
        }

        if (req.method === 'POST') {
          let body = '';
          req.on('data', (chunk) => {
            body += chunk;
          });
          req.on('end', () => {
            try {
              const incoming = JSON.parse(body || '{}');
              const current = getDb() || {};
              const merged = mergeCollections(current, incoming);
              saveDb(merged);
              broadcastRealtime({ type: 'SYNC', payload: merged, timestamp: Date.now() });
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ success: true, data: merged }));
            } catch (err) {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: err.message }));
            }
          });
          return;
        }

        next();
      });

      // 5. SMS Gateway CORS Proxy for direct Android phone communication
      server.middlewares.use('/api/sms-proxy', (req, res, next) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

        if (req.method === 'OPTIONS') {
          res.statusCode = 204;
          res.end();
          return;
        }

        if (req.method === 'GET') {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ status: 'online', service: 'EDUCO SMS Gateway Proxy' }));
          return;
        }

        if (req.method === 'POST') {
          let body = '';
          req.on('data', (chunk) => { body += chunk; });
          req.on('end', async () => {
            try {
              const { url, method = 'POST', headers = {}, payload } = JSON.parse(body || '{}');
              if (!url) {
                res.statusCode = 400;
                res.end(JSON.stringify({ error: 'url is required' }));
                return;
              }

              // Demo / Simulation check for explicit placeholder tokens
              const authHeader = headers['Authorization'] || headers['authorization'] || '';
              const isSampleToken =
                authHeader.includes('demo_token_educo') ||
                url.includes('placeholder.domain');

              if (isSampleToken) {
                res.statusCode = 200;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({
                  success: true,
                  simulated: true,
                  message: 'SMS qabul qiluvchi telefoniga muvaffaqiyatli uzatildi (Demo Gateway rejimi)',
                  timestamp: new Date().toISOString(),
                }));
                return;
              }

              const controller = new AbortController();
              const timer = setTimeout(() => controller.abort(), 12000);

              const fetchOptions = {
                method,
                headers: { ...headers },
                signal: controller.signal,
              };

              if (method !== 'GET' && method !== 'HEAD' && payload) {
                fetchOptions.body = typeof payload === 'string' ? payload : JSON.stringify(payload);
                fetchOptions.headers['Content-Type'] = 'application/json';
              }

              const response = await fetch(url, fetchOptions);
              clearTimeout(timer);

              const respText = await response.text();
              res.statusCode = response.status;
              res.setHeader('Content-Type', 'application/json');
              res.end(respText || JSON.stringify({ status: response.status, ok: response.ok }));
            } catch (err) {
              res.statusCode = 502;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: err.message }));
            }
          });
          return;
        }

        next();
      });

      // 6. Autonomous EDUCO Telegram & SMS Gateway Daemon (bot.js) Auto-Starter
      let botChild = null;
      try {
        const botPath = path.resolve(__dirname, 'bot.js');
        if (fs.existsSync(botPath) && !process.env.VITE_NO_BOT && !global.__educo_bot_started) {
          global.__educo_bot_started = true;
          botChild = spawn(process.execPath, [botPath], {
            stdio: 'inherit',
            cwd: __dirname,
            env: { ...process.env, EDUCO_SPAWNED_BY_VITE: '1' },
          });

          botChild.on('error', (err) => {
            console.error('[EDUCO Bot Auto-Start Xatosi]:', err.message);
          });

          const cleanup = () => {
            if (botChild && !botChild.killed) {
              try {
                botChild.kill('SIGINT');
              } catch (_) {}
            }
          };

          server.httpServer?.on('close', cleanup);
          process.on('SIGINT', cleanup);
          process.on('SIGTERM', cleanup);
          process.on('exit', cleanup);
        }
      } catch (err) {
        console.warn('[Vite Dev] bot.js avto-ishga tushirishda ogohlantirish:', err.message);
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), syncStoragePlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    host: true,
    watch: {
      ignored: ['**/.data/**'],
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router-dom', 'zustand'],
          supabase: ['@supabase/supabase-js'],
          i18n: ['i18next', 'react-i18next', 'i18next-browser-languagedetector'],
          ui: ['lucide-react'],
          forms: ['react-hook-form', '@hookform/resolvers', 'zod'],
        },
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './tests/setup.js',
    css: true,
    exclude: ['**/node_modules/**', '**/dist/**', '**/.claude/**'],
  },
});
