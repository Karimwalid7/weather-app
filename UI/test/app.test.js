process.env.SECRET_KEY = 'test-secret';
process.env.PORT = '0';

const test = require('node:test');
const assert = require('node:assert');
const jwt = require('jsonwebtoken');
const app = require('../app');

let server, base;
test.before(async () => {
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

const get = (path, headers = {}) => fetch(base + path, { redirect: 'manual', headers });

test('GET /health returns 200', async () => {
  assert.strictEqual((await get('/health')).status, 200);
});

test('GET / without a token redirects to /login', async () => {
  const res = await get('/');
  assert.strictEqual(res.status, 302);
  assert.strictEqual(res.headers.get('location'), '/login');
});

test('GET / with a valid token serves the page', async () => {
  const token = jwt.sign({ username: 'karim' }, 'test-secret');
  assert.strictEqual((await get('/', { Cookie: `token=${token}` })).status, 200);
});

test('GET / with a token signed by another key redirects to /login', async () => {
  const token = jwt.sign({ username: 'karim' }, 'wrong-secret');
  const res = await get('/', { Cookie: `token=${token}` });
  assert.strictEqual(res.status, 302);
});

test('GET /weather/:city without a token returns 401', async () => {
  assert.strictEqual((await get('/weather/Cairo')).status, 401);
});

test('POST /login with empty fields returns 400', async () => {
  const res = await fetch(base + '/login', {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'username=&password=',
  });
  assert.strictEqual(res.status, 400);
});

test('GET /logout clears the cookie and redirects', async () => {
  const res = await get('/logout');
  assert.strictEqual(res.status, 302);
  assert.match(res.headers.get('set-cookie'), /token=;/);
});
