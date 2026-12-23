const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function compile(path, modules) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { exports, URLSearchParams, Date, Error, require: id => modules[id] ?? {} });
  return exports;
}
function runner() {
  const slots = []; let cursor = 0; let effects = [];
  const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const react = {
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
      return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
    },
    useCallback(fn, deps) { const i = cursor++; if (!slots[i] || !same(slots[i].deps, deps)) slots[i] = { deps, value: fn }; return slots[i].value; },
    useEffect(fn, deps) { const i = cursor++; if (!slots[i] || !same(slots[i].deps, deps)) effects.push(() => { slots[i]?.cleanup?.(); slots[i] = { deps, cleanup: fn() }; }); },
  };
  return { react, render(fn) { cursor = 0; const tree = fn(); const jobs = effects; effects = []; jobs.forEach(job => job()); return tree; } };
}
const nodes = tree => !tree || typeof tree !== 'object' ? [] : Array.isArray(tree) ? tree.flatMap(nodes) : [tree, ...nodes(tree.props?.children)];
const find = (tree, predicate) => { const node = nodes(tree).find(predicate); assert.ok(node, 'Expected UI control'); return node; };
const text = tree => Array.isArray(tree) ? tree.map(text).join(' ') : tree && typeof tree === 'object' ? text(tree.props?.children) : String(tree ?? '');
const tick = async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); };
class ApiError extends Error { constructor(message, status) { super(message); this.status = status; } }

(async () => {
  const requests = [];
  const api = { ApiError, apiRequest: (path, options) => new Promise((resolve, reject) => requests.push({ path, options, resolve, reject })) };
  const stats = compile('src/features/admin/productStatistics.ts', { './api': api });
  const base = { period: 'today', date: '2026-12-23', from: '2026-11-01', to: '2026-11-30', categoryId: '', productId: '', page: 1 };
  function query(filters) { return new URL(stats.productStatisticsPath(filters), 'https://example.test').searchParams; }
  assert.equal(query(base).get('date'), null, 'Default delegates today to the server');
  assert.equal(query(base).get('from'), null);
  assert.equal(query({ ...base, period: 'date' }).get('date'), '2026-12-23');
  const range = query({ ...base, period: 'range', categoryId: 'category & one', productId: 'product/one', page: 3 });
  assert.equal(range.get('date'), null);
  assert.equal(range.get('from'), '2026-11-01');
  assert.equal(range.get('to'), '2026-11-30');
  assert.equal(range.get('categoryId'), 'category & one');
  assert.equal(range.get('productId'), 'product/one');
  assert.equal(range.get('page'), '3');
  assert.equal(range.get('limit'), '20');

  const r = runner(); let expired = 0; let refreshKey = 0;
  const routes = [];
  const jsx = (type, props) => ({ type, props });
  const Screen = compile('src/features/admin/ProductCreatorStats.tsx', {
    react: r.react,
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { Pressable: 'Pressable', Text: 'Text', TextInput: 'TextInput', View: 'View', StyleSheet: { create: value => value } },
    'expo-router': { router: { push: route => routes.push(route) }, useFocusEffect: fn => r.react.useEffect(fn, [fn]) },
    './api': api, './productStatistics': stats, './session': { getStoredToken: async () => 'token' },
    './dailyPlans': { tashkentToday: () => '2026-12-23' }, './customers': { formatDate: value => value },
    './DateFilterField': { __esModule: true, default: 'DateFilter', formatUzDate: value => value }, './LoadingMark': { __esModule: true, default: 'LoadingMark' },
  }).default;
  const onSessionExpired = async () => { expired++; };
  const render = () => r.render(() => Screen({ refreshKey, onSessionExpired }));
  const press = (tree, label) => find(tree, n => n.type === 'Pressable' && text(n) === label).props.onPress();
  let tree = render(); await tick();
  assert.match(text(tree), /Bugungi statistika/);
  assert.equal(requests[0].path, '/products/my-statistics?page=1&limit=20');
  assert.equal(requests[0].options.headers.Authorization, 'Bearer token');
  const product = { id: 'p1', name: 'Telefon', title: 'Model', universalId: 'UD1', createdAt: '2026-12-23' };
  requests[0].resolve({ products: [product], meta: { total: 41, todayTotal: 7, page: 1, limit: 20 } }); await tick();
  tree = render();
  assert.match(text(tree), /Filtr bo‘yicha jami 41/);
  assert.match(text(tree), /Bugun yaratilgan 7/);
  find(tree, n => n.props?.accessibilityLabel === 'Telefon, mahsulot tafsiloti').props.onPress();
  assert.equal(routes[0].params.productId, 'p1');
  press(tree, 'Keyingi ›'); tree = render(); await tick();
  assert.equal(new URL(requests[1].path, 'https://example.test').searchParams.get('page'), '2');
  assert.doesNotMatch(text(tree), /Telefon/, 'Previous page must disappear while loading');
  press(tree, 'Sana'); tree = render(); await tick();
  assert.match(requests[2].path, /date=2026-12-23/);
  assert.match(requests[2].path, /page=1/);
  requests[2].resolve({ products: [], meta: { total: 0, todayTotal: 7, page: 1, limit: 20 } }); await tick();
  requests[1].resolve({ products: [product], meta: { total: 41, todayTotal: 7, page: 2, limit: 20 } }); await tick();
  tree = render(); assert.match(text(tree), /Mahsulot topilmadi/); assert.doesNotMatch(text(tree), /Telefon/);
  press(tree, 'Sana oralig‘i'); tree = render(); await tick();
  find(tree, n => n.type === 'DateFilter' && n.props.label === 'Boshlanish sanasi').props.onChange('2026-12-24');
  tree = render(); await tick();
  assert.match(text(tree), /Boshlanish sanasi tugash sanasidan keyin/);
  assert.equal(requests.length, 4, 'Invalid range must not reach the API');
  press(tree, 'Filtrlarni tozalash'); tree = render(); await tick();
  assert.equal(requests[4].path, '/products/my-statistics?page=1&limit=20');
  requests[4].reject(new Error('Offline')); await tick(); tree = render(); assert.match(text(tree), /Offline/);
  press(tree, 'Qayta urinish'); render(); await tick();
  requests[5].reject(new ApiError('Expired', 401)); await tick(); assert.equal(expired, 1);
  refreshKey++; render(); await tick(); assert.equal(requests.length, 7, 'Pull refresh reloads statistics');
  requests[6].resolve({ products: [product], meta: { total: 41, todayTotal: 7, page: 1, limit: 20 } }); await tick();
  tree = render();
  find(tree, n => n.props?.label === 'Mahsulot').props.onChange('p1'); render(); await tick();
  assert.match(requests[7].path, /productId=p1/);
  tree = render();
  find(tree, n => n.props?.label === 'Guruh').props.onChange('g2'); render(); await tick();
  const groupQuery = new URL(requests[8].path, 'https://example.test').searchParams;
  assert.equal(groupQuery.get('categoryId'), 'g2');
  assert.equal(groupQuery.get('productId'), null, 'Changing category clears the previous product');
  assert.equal(groupQuery.get('page'), '1');
  console.log('Product statistics checks passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
