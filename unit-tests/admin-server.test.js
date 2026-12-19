'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { after, before, test } = require('node:test');
const { createServer } = require('../scripts/admin-server');

let root;
let server;
let baseUrl;

before(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'prachand-post-editor-'));
  await fs.mkdir(path.join(root, 'data', 'posts'), { recursive: true });
  await fs.mkdir(path.join(root, 'assets', 'images'), { recursive: true });
  await fs.mkdir(path.join(root, 'admin'), { recursive: true });
  await fs.writeFile(path.join(root, 'data', 'posts.json'), '[]\n');
  await fs.writeFile(path.join(root, 'posts.html'), 'public page');
  await fs.writeFile(path.join(root, 'admin', 'index.html'), 'editor page');
  await fs.writeFile(path.join(root, 'admin', 'editor.js'), 'editor script');
  await fs.writeFile(path.join(root, 'package.json'), 'private package data');
  await fs.mkdir(path.join(root, '.git'));
  await fs.writeFile(path.join(root, '.git', 'config'), 'private');
  server = createServer({ rootDir: root });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  if (root) await fs.rm(root, { recursive: true, force: true });
});

async function request(pathname, options = {}) {
  return fetch(`${baseUrl}${pathname}`, {
    ...options,
    headers: {
      ...(options.method && options.method !== 'GET' ? { Origin: baseUrl } : {}),
      ...(options.headers || {}),
    },
  });
}

function samplePost() {
  return {
    date: '2026-12-19',
    tags: ['cinema'],
    title: { hi: 'हिन्दी शीर्षक', en: 'English title' },
    image: '',
    excerpt: { hi: '', en: '' },
    body: [{
      type: 'paragraph',
      text: {
        hi: '<strong>मजबूत</strong><script>alert(1)</script>',
        en: '<strong>Bold</strong><img src=x onerror=alert(1)>',
      },
    }],
  };
}

test('local editor creates, updates, and deletes separate post files', async () => {
  let response = await request('/api/posts/post-test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(samplePost()),
  });
  assert.equal(response.status, 201);

  const index = await (await request('/api/posts')).json();
  assert.equal(index.length, 1);
  assert.equal(index[0].id, 'post-test');
  assert.equal(index[0].excerpt.en, 'Bold');
  assert.equal('body' in index[0], false);

  const bodyFile = path.join(root, 'data', 'posts', 'post-test.json');
  let stored = JSON.parse(await fs.readFile(bodyFile, 'utf8'));
  assert.equal(stored.body[0].text.en, '<strong>Bold</strong>');
  assert.doesNotMatch(stored.body[0].text.en, /onerror|<img|<script/i);

  response = await request('/api/posts/post-test', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...samplePost(), title: { hi: 'अपडेट', en: 'Updated' } }),
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).title.en, 'Updated');

  response = await request('/api/posts/post-test', { method: 'DELETE' });
  assert.equal(response.status, 200);
  assert.deepEqual(await (await request('/api/posts')).json(), []);
  await assert.rejects(fs.access(bodyFile), { code: 'ENOENT' });
});

test('editor rejects invalid posts, oversized content types, and cross-origin writes', async () => {
  let response = await request('/api/posts/BAD_ID', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(samplePost()),
  });
  assert.equal(response.status, 400);

  response = await request('/api/posts/post-cross-origin', {
    method: 'POST',
    headers: { Origin: 'http://example.test', 'Content-Type': 'application/json' },
    body: JSON.stringify(samplePost()),
  });
  assert.equal(response.status, 403);

  response = await request('/api/images', {
    method: 'POST',
    headers: { 'Content-Type': 'image/svg+xml', 'X-File-Name': 'bad.svg' },
    body: '<svg></svg>',
  });
  assert.equal(response.status, 415);
});

test('image uploads are stored under the post image folder and private files are not served', async () => {
  const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const response = await request('/api/images', {
    method: 'POST',
    headers: { 'Content-Type': 'image/png', 'X-File-Name': 'cover.png' },
    body: pngSignature,
  });
  assert.equal(response.status, 201);
  const uploaded = await response.json();
  assert.match(uploaded.path, /^assets\/images\/posts\/cover-[a-f0-9]+\.png$/);
  assert.deepEqual(await fs.readFile(path.join(root, uploaded.path)), pngSignature);

  const privateFile = await request('/.git/config');
  assert.equal(privateFile.status, 404);
});

test('local editor pages and assets are served, while non-website files stay private', async () => {
  const editor = await request('/admin/');
  assert.equal(editor.status, 200);
  assert.match(editor.headers.get('content-type'), /text\/html/);
  assert.equal(await editor.text(), 'editor page');

  const script = await request('/admin/editor.js');
  assert.equal(await script.text(), 'editor script');

  const privateFile = await request('/package.json');
  assert.equal(privateFile.status, 404);

  const encodedTraversal = await request('/admin/..%2fpackage.json');
  assert.equal(encodedTraversal.status, 404);

  const gitTraversal = await request('/admin/..%2f.git/config');
  assert.equal(gitTraversal.status, 404);
});
