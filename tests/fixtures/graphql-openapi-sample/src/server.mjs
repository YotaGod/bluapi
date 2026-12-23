import crypto from 'node:crypto';
import http from 'node:http';
import { pathToFileURL } from 'node:url';

const USERS = new Map([
  ['usera@example.com', { id: 'u-a', email: 'usera@example.com', password: 'StrongPasswordA1!' }],
  ['userb@example.com', { id: 'u-b', email: 'userb@example.com', password: 'StrongPasswordB1!' }],
]);

export function createSampleServer({ rateLimitMax = 5 } = {}) {
  const tokens = new Map();
  const items = new Map();
  const bucketCounts = new Map();

  function sendJson(res, status, data, extraHeaders = {}) {
    res.writeHead(status, { 'Content-Type': 'application/json', ...extraHeaders });
    res.end(JSON.stringify(data));
  }

  function readJsonBody(req) {
    return new Promise((resolve, reject) => {
      let raw = '';
      req.on('data', (chunk) => { raw += chunk; });
      req.on('end', () => {
        if (!raw.trim()) return resolve({});
        try {
          resolve(JSON.parse(raw));
        } catch {
          reject(new Error('Invalid JSON'));
        }
      });
    });
  }

  function getAuthUser(req) {
    const auth = req.headers.authorization || '';
    const match = auth.match(/^Bearer\s+(\S+)$/i);
    if (!match) return null;
    return tokens.get(match[1]) || null;
  }

  function gqlError(res, code, message, extra = {}) {
    return sendJson(res, 200, {
      data: null,
      errors: [{ message, extensions: { code, ...extra } }],
    });
  }

  return http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const method = (req.method || 'GET').toUpperCase();

    if (method === 'GET' && url.pathname === '/health') {
      return sendJson(res, 200, { ok: true });
    }

    if (method === 'POST' && url.pathname === '/v1/login') {
      let body;
      try {
        body = await readJsonBody(req);
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON' });
      }
      const user = USERS.get(body?.email);
      if (!user || user.password !== body?.password) {
        return sendJson(res, 401, { error: 'Invalid credentials' });
      }
      const token = `tok_${crypto.randomBytes(8).toString('hex')}`;
      tokens.set(token, { id: user.id, email: user.email });
      return sendJson(res, 200, { token });
    }

    if (method === 'POST' && url.pathname === '/v1/items') {
      const user = getAuthUser(req);
      if (!user) return sendJson(res, 401, { error: 'Authentication required' });

      const bucketKey = String(req.headers['x-rate-limit-bucket'] || user.id);
      const nextCount = (bucketCounts.get(bucketKey) || 0) + 1;
      bucketCounts.set(bucketKey, nextCount);
      if (nextCount > rateLimitMax) {
        return sendJson(res, 429, { error: 'Too many requests' }, { 'Retry-After': '60' });
      }

      let body;
      try {
        body = await readJsonBody(req);
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON' });
      }
      if (typeof body?.title !== 'string' || !body.title.trim()) {
        return sendJson(res, 400, { error: 'Title is required' });
      }
      const item = { id: crypto.randomUUID(), title: body.title.trim(), ownerId: user.id };
      items.set(item.id, item);
      return sendJson(res, 201, item);
    }

    const itemMatch = url.pathname.match(/^\/v1\/items\/([^/]+)$/);
    if (method === 'DELETE' && itemMatch) {
      const user = getAuthUser(req);
      if (!user) return sendJson(res, 401, { error: 'Authentication required' });
      const item = items.get(itemMatch[1]);
      if (!item) return sendJson(res, 404, { error: 'Item not found' });
      if (item.ownerId !== user.id) return sendJson(res, 403, { error: 'Forbidden' });
      items.delete(item.id);
      res.writeHead(204);
      return res.end();
    }

    if (method === 'POST' && url.pathname === '/graphql') {
      let body;
      try {
        body = await readJsonBody(req);
      } catch {
        return gqlError(res, 'BAD_USER_INPUT', 'Malformed JSON');
      }
      const query = String(body?.query || '');
      const vars = body?.variables || {};
      const user = getAuthUser(req);

      if (query.includes('__schema') && process.env.ALLOW_INTROSPECTION === 'false') {
        return gqlError(res, 'GRAPHQL_VALIDATION_FAILED', 'Introspection disabled');
      }
      if (query.includes('myItems')) {
        if (!user) return gqlError(res, 'UNAUTHENTICATED', 'Authentication required');
        const list = Array.from(items.values()).filter((i) => i.ownerId === user.id);
        return sendJson(res, 200, { data: { myItems: list } });
      }
      if (query.includes('createItem')) {
        if (!user) return gqlError(res, 'UNAUTHENTICATED', 'Authentication required');
        const title = vars.title;
        if (typeof title !== 'string' || !title.trim()) {
          return gqlError(res, 'BAD_USER_INPUT', 'title must be a non-empty string');
        }
        const item = { id: crypto.randomUUID(), title: title.trim(), ownerId: user.id };
        items.set(item.id, item);
        return sendJson(res, 200, { data: { createItem: item } });
      }
      if (query.includes('deleteItem')) {
        if (!user) return gqlError(res, 'UNAUTHENTICATED', 'Authentication required');
        const item = items.get(vars.id);
        if (!item) return gqlError(res, 'NOT_FOUND', 'Item not found');
        if (item.ownerId !== user.id) return gqlError(res, 'FORBIDDEN', 'Owner access required');
        items.delete(item.id);
        return sendJson(res, 200, { data: { deleteItem: true } });
      }
      return gqlError(res, 'GRAPHQL_VALIDATION_FAILED', 'Unknown GraphQL operation');
    }

    return sendJson(res, 404, { error: 'Not found' });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 4010);
  const server = createSampleServer();
  server.listen(port, '127.0.0.1', () => {
    console.log(`graphql-openapi-sample listening on http://127.0.0.1:${port}`);
  });
}
