'use strict';

const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const { chat, InvalidRequest } = require('./chat');
const { knowledgeBase } = require('./knowledge_base');
const { groq } = require('./groq');

const env = path.join(__dirname, '.env');
if (fs.existsSync(env)) process.loadEnvFile(env);

async function readBody(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) {
    throw new InvalidRequest('Expected application/json');
  }
  const limit = 128 * 1024;
  if (Number(req.headers['content-length']) > limit) throw new InvalidRequest('Body too large');
  // Serverless runtimes can supply a parsed body.
  if (req.body !== undefined && !Buffer.isBuffer(req.body) && typeof req.body !== 'string') {
    if (Buffer.byteLength(JSON.stringify(req.body)) > limit) throw new InvalidRequest('Body too large');
    return req.body;
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of req.body === undefined ? req : [Buffer.from(req.body)]) {
    length += chunk.length;
    if (length > limit) throw new InvalidRequest('Body too large');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new InvalidRequest('Malformed JSON');
  }
}

function createHandler(options = {}) {
  return async (req, res) => {
    function send(status, data) {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    }
    try {
      const url = new URL(req.url, 'http://localhost');
      if (req.method === 'GET' && url.pathname === '/') {
        const html = await fs.promises.readFile(path.join(__dirname, '../client/index.html'));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(html);
      }
      if (req.method === 'GET' && url.pathname === '/api/hello') {
        return send(200, { message: 'Hello from DudeBot API' });
      }
      if (req.method === 'GET' && url.pathname === '/api/categories') {
        return send(200, { categories: [...new Set(knowledgeBase.documents.map(doc => doc.category))] });
      }
      if (req.method === 'GET' && url.pathname === '/api/search') {
        const query = url.searchParams.get('q')?.trim();
        if (!query || query.length > 1000) throw new InvalidRequest('Expected a search query');
        return send(200, { results: knowledgeBase.search(query).slice(0, 5) });
      }
      if (req.method === 'POST' && url.pathname === '/api/chat') {
        return send(200, await chat(await readBody(req), options));
      }
      return send(404, { error: 'Route not found' });
    } catch (error) {
      if (error instanceof InvalidRequest) return send(400, { error: error.message });
      return send(500, { error: 'Could not process the request' });
    }
  };
}

const handler = createHandler({ model: groq(process.env.GROQ_API_KEY, process.env.GROQ_MODEL) });
module.exports = handler;
module.exports.createHandler = createHandler;

if (require.main === module) {
  const port = Number(process.env.PORT || 5000);
  http.createServer(handler).listen(port, '127.0.0.1', () => {
    console.log('DudeBot running at http://127.0.0.1:' + port);
  });
}
