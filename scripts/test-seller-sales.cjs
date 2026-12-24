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
  const money = compile('src/features/admin/money.ts', {});
  assert.equal(money.formatMoneyWithUnits(3000000, true), "3 mln so'm");
  assert.equal(money.formatMoneyWithUnits(4800000, true), "4 mln 800 ming so'm");
  const requests = [];
  const api = { ApiError, apiRequest: (path, options) => new Promise((resolve, reject) => requests.push({ path, options, resolve, reject })) };
  const dailyPlans = { tashkentToday: () => '2026-12-23' };
  const service = compile('src/features/admin/sellerSales.ts', { './api': api, './dailyPlans': dailyPlans });
  const base = { period: 'today', date: '2026-11-01', from: '2026-11-01', to: '2026-11-30', groupId: '', productId: '', page: 1 };
  const query = filters => new URL(service.sellerSalesPath(filters), 'https://example.test').searchParams;
  assert.equal(query(base).get('date'), '2026-12-23');
  assert.equal(query({ ...base, period: 'date' }).get('date'), '2026-11-01');
  const range = query({ ...base, period: 'range', groupId: 'group & 1', productId: 'product/1', page: 2 });
  assert.equal(range.get('date'), null);
  assert.equal(range.get('from'), base.from);
  assert.equal(range.get('to'), base.to);
  assert.equal(range.get('groupId'), 'group & 1');
  assert.equal(range.get('productId'), 'product/1');
  assert.equal(range.get('page'), '2');
  assert.equal(range.get('limit'), '20');

  const r = runner(); let expired = 0; let refreshKey = 0;
  const routes = [];
  const jsx = (type, props) => ({ type, props });
  const Screen = compile('src/features/admin/SellerSalesSection.tsx', {
    react: r.react, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { Pressable: 'Pressable', Text: 'Text', TextInput: 'TextInput', View: 'View', StyleSheet: { create: value => value } },
    'expo-router': { router: { push: route => routes.push(route) }, useFocusEffect: fn => r.react.useEffect(fn, [fn]) },
    './api': api, './sellerSales': service, './session': { getStoredToken: async () => 'token' },
    './dailyPlans': dailyPlans, './customers': { formatDate: value => value, formatMoney: value => `${value} so'm` },
    './DateFilterField': { __esModule: true, default: 'DateFilter', formatUzDate: value => value },
    './LoadingMark': { __esModule: true, default: 'LoadingMark' },
    './money': money,
  }).default;
  const onSessionExpired = async () => { expired++; };
  const render = () => r.render(() => Screen({ refreshKey, onSessionExpired }));
  const press = (tree, label) => find(tree, n => n.type === 'Pressable' && text(n) === label).props.onPress();
  const response = { sales: [{ customerId: 'sale-1', mijoz_id: 101, customerName: 'Ali', productName: null, productUniversalId: null, totalPrice: 3000000, downPayment: 500000, createdAt: '2026-12-23' }], meta: { total: 41, soldAmount: 9000000, downPaymentAmount: 1500000, todayTotal: 2, todaySoldAmount: 4800000, todayDownPaymentAmount: 800000, page: 1, limit: 20 } };
  let tree = render(); await tick();
  assert.equal(find(tree, n => n.props?.accessibilityLabel === 'Sotuv filtrlarini ochish yoki yopish').props.accessibilityState.expanded, false);
  assert.ok(!nodes(tree).some(n => n.props?.label === 'Guruh'));
  find(tree, n => n.props?.accessibilityLabel === 'Sotuv filtrlarini ochish yoki yopish').props.onPress();
  tree = render();
  assert.equal(requests[0].path, '/reports/my-sales?page=1&limit=20&date=2026-12-23');
  assert.equal(requests[0].options.headers.Authorization, 'Bearer token');
  requests[0].resolve(response); await tick(); tree = render();
  assert.match(text(tree), /2 ta 4800000/);
  assert.match(text(tree), /41 ta 9000000/);
  assert.match(text(tree), /4 mln 800 ming so'm/);
  assert.match(text(tree), /9 mln so'm/);
  assert.match(text(tree), /800000 so'm/);
  assert.match(text(tree), /800 ming so'm/);
  assert.match(text(tree), /1500000 so'm/);
  assert.match(text(tree), /1 mln 500 ming so'm/);
  assert.equal(query(base).get('paymentStatus'), null);
  assert.ok(!nodes(tree).some(n => n.props?.accessibilityLabel === 'Ali, savdo tafsiloti'));
  find(tree, n => n.props?.accessibilityLabel === 'Mijozlar ro'yxatini ochish').props.onPress();
  assert.equal(routes[0], '/my-sales');
  press(tree, 'Boshqa sana'); tree = render(); await tick();
  find(tree, n => n.type === 'DateFilter' && n.props.label === 'Sana').props.onChange('2026-12-22');
  tree = render(); await tick();
  assert.equal(new URL(requests[2].path, 'https://example.test').searchParams.get('page'), '1');
  requests[1].resolve(response); await tick(); tree = render();
  assert.doesNotMatch(text(tree), /Ali/, 'Late response must not overwrite current filters');
  requests[2].resolve({ sales: [], meta: { ...response.meta, total: 0, soldAmount: 0, downPaymentAmount: 0 } }); await tick(); tree = render();
  assert.match(text(tree), /800 ming so'm/, 'Today down payments remain independent of empty filters');
  assert.match(text(tree), /2 ta 4800000/);
  refreshKey++; tree = render(); await tick();
  requests[3].reject(new Error('Network error')); await tick(); tree = render();
  assert.match(text(tree), /Network error/);
  press(tree, 'Qayta urinish'); tree = render(); await tick();
  requests[4].reject(new ApiError('Expired', 401)); await tick();
  assert.equal(expired, 1);
  for (const [label, date] of [['Kecha', '2026-12-22'], ['3 kun oldin', '2026-12-20'], ['1 hafta oldin', '2026-12-16']]) {
    tree = render();
    press(tree, label); tree = render(); await tick();
    assert.ok(!nodes(tree).some(n => n.type === 'DateFilter'), 'Presets do not need a duplicate calendar');
    assert.equal(new URL(requests.at(-1).path, 'https://example.test').searchParams.get('date'), date);
    requests.at(-1).resolve({ sales: [], meta: { ...response.meta, total: 0, soldAmount: 0, downPaymentAmount: 0 } });
    await tick();
  }
  requests.splice(5);
  tree = render();
  find(tree, n => n.props?.label === 'Guruh').props.onChange('group-1');
  tree = render(); await tick();
  assert.equal(new URL(requests[5].path, 'https://example.test').searchParams.get('groupId'), 'group-1');
  find(tree, n => n.props?.label === 'Mahsulot').props.onChange('product-1');
  tree = render(); await tick();
  assert.equal(new URL(requests[6].path, 'https://example.test').searchParams.get('productId'), 'product-1');
  find(tree, n => n.props?.label === 'Guruh').props.onChange('group-2');
  tree = render(); await tick();
  assert.equal(new URL(requests[7].path, 'https://example.test').searchParams.get('productId'), null);
  find(tree, n => n.type === 'Pressable' && n.props?.children?.props?.children?.startsWith?.('Sana orali')).props.onPress();
  tree = render(); await tick();
  find(tree, n => n.type === 'DateFilter' && n.props.label === 'Boshlanish sanasi').props.onChange('2026-12-24');
  const requestCount = requests.length;
  tree = render(); await tick();
  assert.equal(requests.length, requestCount, 'Invalid ranges must not be sent');
  assert.ok(nodes(tree).some(n => n.props?.accessibilityRole === 'alert'));
  console.log('Seller sales filters, totals, pagination, races, empty state, retry and session tests passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
