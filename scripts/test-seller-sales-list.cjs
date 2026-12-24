const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function compile(path, modules) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { exports, URLSearchParams, Date, Error, setTimeout, clearTimeout, require: id => modules[id] ?? {} });
  return exports;
}
function runner() {
  const slots = []; let cursor = 0; let effects = [];
  const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const react = {
    useRef(value) { const i = cursor++; if (!(i in slots)) slots[i] = { current: value }; return slots[i]; },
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
  const service = compile('src/features/admin/sellerSalesList.ts', { './api': api });
  const base = { period: 'all', search: '', date: '2026-12-23', from: '2026-12-01', to: '2026-12-23', page: 1 };
  assert.equal(service.sellerSalesListPath(base), '/reports/my-sales/list?page=1&limit=20');
  const query = new URL(service.sellerSalesListPath({ ...base, period: 'range', search: ' Ali & Samsung ', page: 3 }), 'https://example.test').searchParams;
  assert.equal(query.get('search'), 'Ali & Samsung');
  assert.equal(query.get('from'), base.from);
  assert.equal(query.get('to'), base.to);
  assert.equal(query.get('date'), null);
  assert.equal(query.get('page'), '3');
  assert.equal(query.get('groupId'), null);
  const single = new URL(service.sellerSalesListPath({ ...base, period: 'date' }), 'https://example.test').searchParams;
  assert.equal(single.get('date'), base.date);
  assert.equal(single.get('from'), null);
  assert.equal(single.get('to'), null);

  const r = runner(); const routes = []; let deleted = 0;
  const jsx = (type, props) => ({ type, props });
  const Screen = compile('src/features/admin/SellerSalesListPage.tsx', {
    react: r.react, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { FlatList: 'FlatList', Pressable: 'Pressable', Text: 'Text', TextInput: 'TextInput', View: 'View', StyleSheet: { create: value => value } },
    'expo-symbols': { SymbolView: 'SymbolView' },
    './PullRefresh': { PullRefreshControl: 'PullRefreshControl' },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    'expo-router': { router: { push: route => routes.push(route), replace: route => routes.push(route), canGoBack: () => false }, useFocusEffect: fn => r.react.useEffect(fn, [fn]) },
    './api': api, './sellerSalesList': service,
    './session': { getStoredToken: async () => 'token', deleteStoredToken: async () => { deleted++; } },
    './dailyPlans': { tashkentToday: () => '2026-12-23' },
    './customers': { formatMoney: value => `${value} so'm` },
    './money': { formatMoneyWithUnits: value => `${value} short` },
    './DateFilterField': { __esModule: true, default: 'DateFilter', formatUzDate: value => value },
    './ListPagination': { __esModule: true, default: 'Pagination' },
    './LoadingMark': { __esModule: true, default: 'LoadingMark' },
  }).default;
  const render = () => r.render(Screen);
  const list = tree => find(tree, n => n.type === 'FlatList');
  const header = tree => list(tree).props.ListHeaderComponent;
  const wait = async () => { await new Promise(resolve => setTimeout(resolve, 330)); await tick(); };
  const response = { sales: [{ customerId: 'c1', mijoz_id: 101, customerName: 'Ali', productName: 'Samsung', groupId: null, totalPrice: 3000000, downPayment: 500000, saleDate: '2026-12-23' }], meta: { total: 41, page: 1, limit: 20 } };
  let tree = render(); await wait();
  assert.equal(tree.props.children[0].type, 'View', 'Back button header stays outside the scrolling list');
  assert.equal(tree.props.children[1].type, 'FlatList');
  assert.equal(requests[0].path, '/reports/my-sales/list?page=1&limit=20');
  assert.equal(requests[0].options.headers.Authorization, 'Bearer token');
  requests[0].resolve(response); await tick(); tree = render();
  const card = list(tree).props.renderItem({ item: response.sales[0] });
  assert.match(text(card), /Ali/);
  assert.match(text(card), /Samsung/);
  assert.match(text(card), /Mijoz ID:\s+101/);
  assert.doesNotMatch(text(card), /Tafsilotlar/);
  const eye = find(card, n => n.type === 'SymbolView').props.name;
  assert.equal(eye.ios, 'eye');
  assert.equal(eye.android, 'visibility');
  assert.equal(eye.web, 'visibility');
  assert.match(text(card), /500000 so'm/);
  assert.match(text(card), /2026-12-23/);
  assert.doesNotMatch(text(card), /undefined|Invalid Date/);
  assert.equal(card.type, 'Pressable');
  assert.equal(card.props.accessibilityRole, 'button');
  card.props.onPress();
  assert.equal(routes.at(-1).pathname, '/customers/detail');
  assert.equal(routes.at(-1).params.mijoz_id, '101');
  assert.equal(list(tree).props.ListFooterComponent.props.total, 41);
  list(tree).props.ListFooterComponent.props.onPageChange(2);
  tree = render(); await wait();
  assert.equal(new URL(requests[1].path, 'https://example.test').searchParams.get('page'), '2');
  assert.equal(list(tree).props.data.length, 0);
  find(header(tree), n => n.type === 'TextInput').props.onChangeText('Samsung');
  tree = render(); await wait();
  assert.equal(new URL(requests[2].path, 'https://example.test').searchParams.get('search'), 'Samsung');
  assert.equal(new URL(requests[2].path, 'https://example.test').searchParams.get('page'), '1');
  requests[1].resolve(response); await tick(); tree = render();
  assert.equal(list(tree).props.data.length, 0, 'Late page response must be ignored');
  requests[2].resolve({ sales: [], meta: { total: 0, page: 1, limit: 20 } }); await tick(); tree = render();
  assert.match(text(list(tree).props.ListEmptyComponent), /Savdo topilmadi/);
  assert.equal(list(tree).props.refreshControl.type, 'PullRefreshControl');
  list(tree).props.refreshControl.props.onRefresh();
  tree = render();
  assert.equal(list(tree).props.refreshControl.props.refreshing, true);
  await wait();
  requests[3].reject(new Error('Network error')); await tick(); tree = render();
  assert.equal(list(tree).props.refreshControl.props.refreshing, false);
  assert.match(text(list(tree).props.ListEmptyComponent), /Network error/);
  find(list(tree).props.ListEmptyComponent, n => n.type === 'Pressable').props.onPress();
  tree = render(); await wait();
  requests[4].reject(new ApiError('Expired', 401)); await tick();
  assert.equal(deleted, 1);
  assert.equal(routes.at(-1), '/');
  tree = render();
  find(header(tree), n => n.type === 'Pressable' && text(n).startsWith('Sana orali')).props.onPress();
  tree = render(); await wait();
  find(header(tree), n => n.type === 'DateFilter' && n.props.label === 'Boshlanish sanasi').props.onChange('2026-12-24');
  const beforeInvalidRange = requests.length;
  tree = render(); await wait();
  assert.equal(requests.length, beforeInvalidRange);
  assert.ok(nodes(header(tree)).some(n => n.props?.accessibilityRole === 'alert'));
  find(header(tree), n => n.type === 'Pressable' && text(n) === 'Sana').props.onPress();
  tree = render(); await wait();
  for (const label of ['Bugun', 'Kecha', '3 kun oldin', '1 hafta oldin']) {
    assert.ok(nodes(header(tree)).some(n => n.type === 'Pressable' && text(n) === label), `${label} preset should be visible`);
  }
  find(header(tree), n => n.type === 'Pressable' && text(n) === '3 kun oldin').props.onPress();
  tree = render(); await wait();
  assert.equal(new URL(requests.at(-1).path, 'https://example.test').searchParams.get('date'), '2026-12-20');
  requests.at(-1).resolve({ sales: [], meta: { total: 0, page: 1, limit: 20 } }); await tick();
  console.log('Seller list endpoint, search, pagination, minimal response, races, empty state and auth tests passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
