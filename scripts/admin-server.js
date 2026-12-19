#!/usr/bin/env node
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT = path.resolve(__dirname, '..');
const HOST = '127.0.0.1';
const DEFAULT_PORT = 4173;
const MAX_JSON_BYTES = 2 * 1024 * 1024;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const ALLOWED_RICH_TAGS = new Set([
  'b', 'blockquote', 'br', 'div', 'em', 'i', 'li', 'ol', 'p', 's',
  'strong', 'sub', 'sup', 'u', 'ul',
]);
const MIME_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.xml': 'application/xml; charset=utf-8',
};
const PUBLIC_DIRECTORIES = ['admin', 'assets', 'data'];
const PUBLIC_FILES = new Set([
  'index.html', 'posts.html', 'feed.xml', 'feed-en.xml', 'CNAME',
]);

function jsonResponse(res, status, value) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(value));
}

function safeId(id) {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id);
}

function sanitizeRichText(value) {
  return String(value || '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\/?([a-z][a-z0-9]*)\b[^>]*>/gi, (tag, name) => {
      const lower = name.toLowerCase();
      if (!ALLOWED_RICH_TAGS.has(lower)) return '';
      return tag.startsWith('</') ? `</${lower}>` : `<${lower}>`;
    });
}

function validImagePath(value) {
  return !value || (
    typeof value === 'string' &&
    /^assets\/images\/[A-Za-z0-9._/-]+$/.test(value) &&
    !value.split('/').includes('..')
  );
}

function cleanText(value, limit = 100000) {
  if (typeof value !== 'string' || value.length > limit) {
    throw new Error('Post content contains an invalid or overly long text field.');
  }
  return sanitizeRichText(value);
}

function cleanBilingual(value, limit) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Expected Hindi and English text fields.');
  }
  return {
    hi: cleanText(value.hi || '', limit),
    en: cleanText(value.en || '', limit),
  };
}

function cleanPost(input, id) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Post data must be an object.');
  }
  if (!safeId(id)) throw new Error('Post ID may contain lowercase letters, numbers, and hyphens only.');

  const date = String(input.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) {
    throw new Error('Date must be a valid YYYY-MM-DD date.');
  }
  if (!validImagePath(input.image || '')) throw new Error('Cover image must be inside assets/images/.');
  if (!Array.isArray(input.tags) || input.tags.length > 20 || input.tags.some(tag => typeof tag !== 'string' || tag.length > 50)) {
    throw new Error('Tags must be a list of up to 20 short text labels.');
  }
  if (!Array.isArray(input.body) || input.body.length > 200) {
    throw new Error('Post body must be a list of up to 200 content blocks.');
  }

  const title = cleanBilingual(input.title, 300);
  if (!(title.hi || title.en)) throw new Error('Enter a title in Hindi or English.');

  const body = input.body.map(block => {
    if (!block || typeof block !== 'object') throw new Error('Invalid post body block.');
    if (block.type === 'paragraph' || block.type === 'heading') {
      return { type: block.type, text: cleanBilingual(block.text, 100000) };
    }
    if (block.type === 'image') {
      if (!validImagePath(block.src) || !block.src) throw new Error('Post images must be inside assets/images/.');
      return {
        type: 'image',
        src: block.src,
        caption: cleanBilingual(block.caption || { hi: '', en: '' }, 500),
      };
    }
    throw new Error('Post blocks must be paragraphs, headings, or images.');
  });

  const excerpt = cleanBilingual(input.excerpt || { hi: '', en: '' }, 500);
  for (const lang of ['hi', 'en']) {
    if (!excerpt[lang]) {
      const first = body.find(block => block.type === 'paragraph' && block.text[lang]);
      excerpt[lang] = first
        ? first.text[lang].replace(/<[^>]*>/g, '').slice(0, 240)
        : '';
    }
  }

  return {
    metadata: {
      id,
      date,
      tags: input.tags.map(tag => tag.trim()).filter(Boolean),
      title,
      image: input.image || '',
      excerpt,
    },
    document: { body },
  };
}

function detectImage(buffer) {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return '.png';
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return '.jpg';
  if (buffer.length >= 6 && /^GIF8[79]a$/.test(buffer.subarray(0, 6).toString('ascii'))) return '.gif';
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return '.webp';
  return null;
}

async function readRequest(req, limit) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > limit) throw Object.assign(new Error('Request is too large.'), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJson(req) {
  const data = await readRequest(req, MAX_JSON_BYTES);
  try {
    return JSON.parse(data.toString('utf8'));
  } catch {
    throw new Error('Request body must be valid JSON.');
  }
}

async function readManifest(root) {
  const filename = path.join(root, 'data', 'posts.json');
  const posts = JSON.parse(await fs.promises.readFile(filename, 'utf8'));
  if (!Array.isArray(posts)) throw new Error('data/posts.json must contain a list.');
  return posts;
}

async function writeJsonAtomic(filename, value) {
  const temporary = `${filename}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  await fs.promises.writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await fs.promises.rename(temporary, filename);
}

async function handleApi(req, res, url, root) {
  const pathname = url.pathname;
  if (pathname === '/api/posts' && req.method === 'GET') {
    return jsonResponse(res, 200, await readManifest(root));
  }

  if (pathname === '/api/images' && req.method === 'POST') {
    const data = await readRequest(req, MAX_IMAGE_BYTES);
    const extension = detectImage(data);
    if (!extension) return jsonResponse(res, 415, { error: 'Choose a JPEG, PNG, GIF, or WebP image.' });
    const originalName = decodeURIComponent(req.headers['x-file-name'] || 'image');
    const baseName = path.basename(originalName, path.extname(originalName))
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
    const filename = `${baseName || 'image'}-${crypto.randomBytes(5).toString('hex')}${extension}`;
    const relativePath = `assets/images/posts/${filename}`;
    await fs.promises.mkdir(path.join(root, 'assets', 'images', 'posts'), { recursive: true });
    await fs.promises.writeFile(path.join(root, relativePath), data, { flag: 'wx' });
    return jsonResponse(res, 201, { path: relativePath });
  }

  const match = pathname.match(/^\/api\/posts\/([^/]+)$/);
  if (!match) return jsonResponse(res, 404, { error: 'Not found.' });
  const id = decodeURIComponent(match[1]);
  if (!safeId(id)) return jsonResponse(res, 400, { error: 'Invalid post ID.' });

  const posts = await readManifest(root);
  const index = posts.findIndex(post => post.id === id);
  const postFile = path.join(root, 'data', 'posts', `${id}.json`);

  if (req.method === 'GET') {
    if (index < 0) return jsonResponse(res, 404, { error: 'Post not found.' });
    const document = JSON.parse(await fs.promises.readFile(postFile, 'utf8'));
    return jsonResponse(res, 200, { ...posts[index], ...document });
  }

  if (req.method === 'DELETE') {
    if (index < 0) return jsonResponse(res, 404, { error: 'Post not found.' });
    const remaining = posts.filter(post => post.id !== id);
    await writeJsonAtomic(path.join(root, 'data', 'posts.json'), remaining);
    await fs.promises.unlink(postFile).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
    return jsonResponse(res, 200, { ok: true });
  }

  if (req.method !== 'POST' && req.method !== 'PUT') {
    res.setHeader('Allow', 'GET, POST, PUT, DELETE');
    return jsonResponse(res, 405, { error: 'Method not allowed.' });
  }
  if (req.method === 'POST' && index >= 0) return jsonResponse(res, 409, { error: 'That post ID already exists.' });
  if (req.method === 'PUT' && index < 0) return jsonResponse(res, 404, { error: 'Post not found.' });

  const { metadata, document } = cleanPost(await readJson(req), id);
  await fs.promises.mkdir(path.dirname(postFile), { recursive: true });
  await writeJsonAtomic(postFile, document);
  const updated = req.method === 'POST'
    ? [metadata, ...posts]
    : posts.map(post => post.id === id ? metadata : post);
  await writeJsonAtomic(path.join(root, 'data', 'posts.json'), updated);
  return jsonResponse(res, req.method === 'POST' ? 201 : 200, metadata);
}

function serveStatic(req, res, url, root) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    return res.end('Method not allowed.');
  }
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400);
    return res.end('Bad request.');
  }
  if (pathname === '/') pathname = '/index.html';
  else if (pathname.endsWith('/')) pathname += 'index.html';
  const relative = pathname.replace(/^\/+/, '');
  const filename = path.resolve(root, relative);
  const relativeToRoot = path.relative(root, filename);
  const isPublicFile = PUBLIC_FILES.has(relativeToRoot);
  const isPublicDirectory = PUBLIC_DIRECTORIES.some(directory => {
    const publicRoot = path.resolve(root, directory);
    const relativeToPublicRoot = path.relative(publicRoot, filename);
    return relativeToPublicRoot === '' ||
      (relativeToPublicRoot !== '..' &&
        !relativeToPublicRoot.startsWith(`..${path.sep}`) &&
        !path.isAbsolute(relativeToPublicRoot));
  });
  if (!isPublicFile && !isPublicDirectory) {
    res.writeHead(404);
    return res.end('Not found.');
  }
  fs.stat(filename, (error, stat) => {
    if (error || !stat.isFile()) {
      res.writeHead(404);
      return res.end('Not found.');
    }
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[path.extname(filename).toLowerCase()] || 'application/octet-stream',
      'Content-Length': stat.size,
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(filename).pipe(res);
  });
}

function createServer(options = {}) {
  const root = path.resolve(options.rootDir || ROOT);
  return http.createServer(async (req, res) => {
    const host = req.headers.host || '';
    const hostName = host.split(':')[0].toLowerCase();
    if (!['127.0.0.1', 'localhost'].includes(hostName)) {
      return jsonResponse(res, 403, { error: 'This editor is available only on this computer.' });
    }

    let url;
    try {
      url = new URL(req.url, `http://${host}`);
    } catch {
      res.writeHead(400);
      return res.end('Bad request.');
    }

    if (url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET') {
        const origin = req.headers.origin;
        if (!origin || new URL(origin).host !== host) {
          return jsonResponse(res, 403, { error: 'Request must come from this local editor.' });
        }
      }
      try {
        await handleApi(req, res, url, root);
      } catch (error) {
        jsonResponse(res, error.status || 400, { error: error.message || 'Request failed.' });
      }
      return;
    }
    serveStatic(req, res, url, root);
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT || DEFAULT_PORT);
  const server = createServer();
  server.listen(port, HOST, () => {
    console.log(`Local post editor: http://${HOST}:${port}/admin/`);
    console.log('Stop the server with Ctrl+C.');
  });
}

module.exports = { createServer, cleanPost, sanitizeRichText };
