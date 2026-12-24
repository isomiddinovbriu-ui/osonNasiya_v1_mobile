const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const ts = require('typescript');

const featureRoot = path.resolve(__dirname, '../src/features/admin');
const employee = { id: 'employee-1', role: 'employee', roles: ['product_creator', 'sotuvchi', 'yiguvchi'], name: 'Xodim' };

// Run the production session/API modules with an isolated secure store and HTTP server double.
function runtime({ platform = 'android', storage = new Map(), fetch: send = async () => { throw new Error('Unexpected request'); } } = {}) {
  const cache = new Map();
  function load(name) {
    if (cache.has(name)) return cache.get(name).exports;
    const module = { exports: {} };
    cache.set(name, module);
    const code = ts.transpileModule(fs.readFileSync(path.join(featureRoot, name + '.ts'), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const requireMock = (id) => {
      if (id === 'react-native') return { Platform: { OS: platform } };
      if (id === 'expo-secure-store') return {
        getItemAsync: async (key) => storage.get(key) ?? null,
        setItemAsync: async (key, value) => { storage.set(key, value); },
        deleteItemAsync: async (key) => { storage.delete(key); },
      };
      if (id.startsWith('./')) return load(id.slice(2));
      throw new Error('Unexpected module: ' + id);
    };
    vm.runInNewContext(code, {
      module, exports: module.exports, require: requireMock,
      process: { env: { EXPO_PUBLIC_API_URL: 'https://api.test' } },
      Headers, FormData, AbortController, setTimeout, clearTimeout,
      fetch: send,
    }, { filename: name + '.ts' });
    return module.exports;
  }
  return { load, storage };
}

function json(data, status = 200) { return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } }); }

test('login without a mode stays employee; only server-provided modes are offered', () => {
  const { toSessionUser } = runtime().load('authMode');
  const user = toSessionUser({ user: employee, activeMode: null, availableModes: ['sotuvchi'] });
  assert.equal(user.role, 'employee');
  assert.equal(user.activeMode, null);
  assert.equal(user.availableModes.join(','), 'sotuvchi');
});

for (const mode of employee.roles) {
  test(`${mode} becomes the UI role while preserving the employee account role`, () => {
    const { toSessionUser } = runtime().load('authMode');
    const user = toSessionUser({ user: employee, activeMode: mode });
    assert.equal(user.role, mode);
    assert.equal(user.accountRole, 'employee');
    assert.equal(user.activeMode, mode);
  });
}

test('unknown or unassigned modes never grant a UI role', () => {
  const { toSessionUser } = runtime().load('authMode');
  for (const mode of ['super_admin', 'product_creator']) {
    const user = toSessionUser({ user: { ...employee, roles: ['sotuvchi'] }, activeMode: mode });
    assert.equal(user.role, 'employee');
    assert.equal(user.activeMode, null);
  }
});

test('admin accounts keep their original role and do not get a mode picker', () => {
  const { toSessionUser } = runtime().load('authMode');
  for (const role of ['super_admin', 'org_admin']) {
    const user = toSessionUser({ user: { ...employee, role }, activeMode: 'sotuvchi' });
    assert.equal(user.role, role);
    assert.equal(user.activeMode, null);
    assert.equal(user.availableModes.length, 0);
  }
});

for (const platform of ['android', 'web']) {
  test(`${platform}: mode changes replace access tokens, preserve refresh credentials, and authorize subsequent requests`, async () => {
    let activeMode = null;
    let access = 'login-access';
    const calls = [];
    const env = runtime({ platform, fetch: async (url, options) => {
      calls.push({ url, options });
      assert.equal(options.headers.get('Authorization'), `Bearer ${access}`);
      if (url.endsWith('/auth/mode')) {
        assert.equal(options.method, 'PATCH');
        activeMode = JSON.parse(options.body).activeMode;
        access = `${activeMode}-access`;
        return json({ accessToken: access, token: access, user: employee, activeMode, availableModes: employee.roles });
      }
      if (url.endsWith('/auth/me')) return json({ user: employee, activeMode });
      return json({ ok: true });
    } });
    const session = env.load('session');
    const api = env.load('api');
    const { selectEmployeeMode } = env.load('authModeSession');
    await session.setStoredSession({ token: access, accessToken: access, refreshToken: 'original-refresh' });
    for (const mode of ['sotuvchi', 'product_creator']) {
      const user = await selectEmployeeMode(mode);
      assert.equal(user.role, mode);
      assert.equal(await session.getStoredToken(), access);
      // Screens can still hold the login token; the API must use the newly stored token.
      await api.apiRequest('/work', { headers: { Authorization: 'Bearer login-access' } });
      const restored = await api.getAuthSession({ headers: { Authorization: 'Bearer login-access' } });
      assert.equal(restored.user.role, mode);
    }
    if (platform === 'android') {
      assert.equal(env.storage.get('osonnasiya_admin_refresh_token'), 'original-refresh');
      const restarted = runtime({ storage: env.storage }).load('session');
      assert.equal(await restarted.getStoredToken(), access);
    } else {
      assert.equal(env.storage.size, 0);
    }
    assert.equal(calls.filter(({ url }) => url.endsWith('/auth/mode')).length, 2);
  });
}

test('refresh after a mode change uses the retained refresh token and restores the selected role', async () => {
  const env = runtime({ fetch: async (url, options) => {
    if (url.endsWith('/auth/me')) {
      assert.equal(options.headers.get('Authorization'), 'Bearer refreshed-seller');
      return json({ user: employee, activeMode: 'sotuvchi' });
    }
    assert.ok(url.endsWith('/auth/refresh'));
    assert.equal(JSON.parse(options.body).refreshToken, 'retained-refresh');
    return json({ accessToken: 'refreshed-seller', token: 'refreshed-seller', refreshToken: 'rotated-refresh', user: employee, activeMode: 'sotuvchi' });
  } });
  const session = env.load('session');
  await session.setStoredSession({ token: 'login-access', refreshToken: 'retained-refresh' });
  await session.setStoredAccessToken('seller-access');
  assert.equal(await session.refreshStoredSession(), 'refreshed-seller');
  assert.equal(env.storage.get('osonnasiya_admin_refresh_token'), 'rotated-refresh');
  assert.equal(await session.getStoredToken(), 'refreshed-seller');
  const restored = await env.load('api').getAuthSession({ headers: { Authorization: 'Bearer seller-access' } });
  assert.equal(restored.user.role, 'sotuvchi');
});

test('a rejected mode selection keeps the current access and refresh tokens', async () => {
  const env = runtime({ fetch: async () => json({ message: 'Ish rejimi noto'g'ri.' }, 400) });
  const session = env.load('session');
  await session.setStoredSession({ token: 'current-access', refreshToken: 'current-refresh' });
  await assert.rejects(env.load('authModeSession').selectEmployeeMode('product_creator'), { status: 400 });
  assert.equal(await session.getStoredToken(), 'current-access');
  assert.equal(env.storage.get('osonnasiya_admin_refresh_token'), 'current-refresh');
});

test('work API 403 is reported without refreshing or widening the selected role', async () => {
  let count = 0;
  const env = runtime({ fetch: async () => { count++; return json({ message: 'Ruxsat yo'q.' }, 403); } });
  const session = env.load('session');
  await session.setStoredSession({ token: 'seller-access', refreshToken: 'seller-refresh' });
  await assert.rejects(env.load('api').apiRequest('/products', { method: 'POST', headers: { Authorization: 'Bearer seller-access' } }), { status: 403 });
  assert.equal(count, 1);
  assert.equal(await session.getStoredToken(), 'seller-access');
});

test('an expired selected-mode token refreshes once and retries with the selected mode intact', async () => {
  let workCalls = 0;
  let refreshCalls = 0;
  const env = runtime({ fetch: async (url, options) => {
    if (url.endsWith('/auth/refresh')) {
      refreshCalls++;
      return json({ token: 'new-seller', accessToken: 'new-seller', refreshToken: 'new-refresh', user: employee, activeMode: 'sotuvchi' });
    }
    workCalls++;
    return options.headers.get('Authorization') === 'Bearer new-seller'
      ? json({ ok: true }) : json({ message: 'Sessiya tugadi.' }, 401);
  } });
  await env.load('session').setStoredSession({ token: 'expired-seller', refreshToken: 'refresh' });
  const result = await env.load('api').apiRequest('/work', { headers: { Authorization: 'Bearer expired-seller' } });
  assert.equal(result.ok, true);
  assert.equal(refreshCalls, 1);
  assert.equal(workCalls, 2);
});

test('selecting a mode waits for an existing refresh and keeps the rotated refresh token', async () => {
  let finishRefresh;
  let modeCalls = 0;
  const env = runtime({ fetch: async (url, options) => {
    if (url.endsWith('/auth/refresh')) {
      await new Promise((resolve) => { finishRefresh = resolve; });
      return json({ token: 'refreshed-access', refreshToken: 'rotated-refresh' });
    }
    modeCalls++;
    assert.equal(options.headers.get('Authorization'), 'Bearer refreshed-access');
    return json({ token: 'collector-access', accessToken: 'collector-access', user: employee, activeMode: 'yiguvchi', availableModes: employee.roles });
  } });
  const session = env.load('session');
  await session.setStoredSession({ token: 'old-access', refreshToken: 'old-refresh' });
  const refreshing = session.refreshStoredSession();
  const selecting = env.load('authModeSession').selectEmployeeMode('yiguvchi');
  await new Promise(setImmediate);
  assert.equal(modeCalls, 0);
  finishRefresh();
  await refreshing;
  const user = await selecting;
  assert.equal(user.role, 'yiguvchi');
  assert.equal(await session.getStoredToken(), 'collector-access');
  assert.equal(env.storage.get('osonnasiya_admin_refresh_token'), 'rotated-refresh');
});
