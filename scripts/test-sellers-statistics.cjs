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
  const service = compile('src/features/admin/sellersStatistics.ts', { './api': api });
  const base = { period: 'today', date: '2026-12-23', from: '2026-12-01', to: '2026-12-23', sellerId: '' };
  assert.equal(service.sellersStatisticsPath(base), '/reports/sellers/statistics');
  const query = new URL(service.sellersStatisticsPath({ ...base, period: 'range', sellerId: 'id & one' }), 'https://example.test').searchParams;
  assert.equal(query.get('date'), null);
  assert.equal(query.get('from'), base.from);
  assert.equal(query.get('to'), base.to);
  assert.equal(query.get('sellerId'), 'id & one');
  assert.equal(new URL(service.sellersStatisticsPath({ ...base, period: 'date' }), 'https://example.test').searchParams.get('date'), base.date);
  const totals = (count, amount, initial) => ({ count, soldAmount: amount, downPaymentAmount: initial });
  const rows = [
    { sellerId: 'a', sellerName: 'Ali', organizationId: 'org-a', organizationName: 'Asosiy tashkilot', mijoz_id: 42, selected: totals(2, 5000000, 800000), today: totals(4, 9000000, 1000000), yesterday: totals(1, 3000000, 500000) },
    { sellerId: 'b', sellerName: 'Vali', organizationId: null, mijoz_id: null, selected: totals(3, 3000000, 0), today: totals(0, 0, 0), yesterday: totals(0, 0, 0) },
  ];
  const slices = service.sellerPieSlices(rows, 'selected', 'soldAmount');
  assert.equal(slices.length, 2);
  assert.equal(slices[0].share, 0.625);
  assert.equal(slices.reduce((sum, slice) => sum + slice.share, 0), 1);
  assert.equal(service.sellerPieSlices(rows, 'selected', 'count')[0].name, 'Vali');
  assert.equal(service.sellerPieSlices(rows, 'today', 'soldAmount').length, 1);
  assert.equal(service.sellerPieSlices(rows, 'selected', 'downPaymentAmount')[0].share, 1);
  assert.equal(service.sellerPieSlices([], 'today', 'count').length, 0);
  const many = Array.from({ length: 10 }, (_, i) => ({ ...rows[0], sellerId: String(i) }));
  const grouped = service.sellerPieSlices(many, 'today', 'count');
  assert.equal(grouped.length, 7);
  assert.equal(grouped.at(-1).value, 16);
  for (const slice of slices) assert.doesNotMatch(service.pieWedgePath(slice.start, slice.end), /NaN|Infinity/);
  assert.equal((service.pieWedgePath(0, Math.PI * 2).match(/ A /g) ?? []).length, 2, 'Full circles require two SVG arcs');

  const r = runner(); const routes = []; let deleted = 0;
  const jsx = (type, props) => ({ type, props });
  const native = { FlatList: 'FlatList', Pressable: 'Pressable', Text: 'Text', TextInput: 'TextInput', View: 'View', Modal: 'Modal', StyleSheet: { create: value => value } };
  const money = compile('src/features/admin/money.ts', {});
  const chartModules = { 'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-native': native, './money': money, './sellersStatistics': service, 'react-native-svg': { __esModule: true, default: 'Svg', Ellipse: 'Ellipse', G: 'G', Path: 'Path', Text: 'SvgText' } };
  const Chart = compile('src/features/admin/SellerPieChart.tsx', chartModules).default;
  assert.match(text(Chart({ sellers: rows, period: 'today', metric: 'soldAmount' })), /100\s*%/);
  assert.ok(!nodes(Chart({ sellers: [], period: 'today', metric: 'count' })).some(n => n.type === 'Svg'));

  const Screen = compile('src/features/admin/SellersStatisticsPage.tsx', {
    react: r.react, ...chartModules,
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    'expo-router': { router: { replace: route => routes.push(route), canGoBack: () => false }, useFocusEffect: fn => r.react.useEffect(fn, [fn]) },
    './api': api, './session': { getStoredToken: async () => 'token', deleteStoredToken: async () => { deleted++; } },
    './dailyPlans': { tashkentToday: () => '2026-12-23' }, './customers': { formatMoney: value => `${value} so'm` },
    './DateFilterField': { __esModule: true, default: 'DateFilter', formatUzDate: value => value },
    './LoadingMark': { __esModule: true, default: 'LoadingMark' }, './PullRefresh': { PullRefreshControl: 'Refresh' }, './SellerPieChart': { __esModule: true, default: 'Chart' },
  }).default;
  const response = { sellers: rows, todayDate: '2026-12-23', yesterdayDate: '2026-12-22', from: '2026-12-23', to: '2026-12-23', meta: { sellerCount: 2, selected: totals(5, 8000000, 800000), today: totals(4, 9000000, 1000000), yesterday: totals(1, 3000000, 500000) } };
  const render = () => r.render(Screen);
  const list = tree => find(tree, n => n.type === 'FlatList');
  const header = tree => list(tree).props.ListHeaderComponent;
  const press = (tree, label) => find(tree, n => n.type === 'Pressable' && text(n) === label).props.onPress();
  let tree = render(); await tick();
  assert.equal(requests[0].path, '/reports/sellers/statistics');
  assert.equal(requests[0].options.headers.Authorization, 'Bearer token');
  requests[0].resolve(response); await tick(); tree = render();
  assert.match(text(header(tree)), /5\s+ta/);
  assert.match(text(header(tree)), /8000000 so'm/);
  const aliCard = find(list(tree).props.renderItem({ item: rows[0], index: 0 }), n => n.props?.accessibilityLabel === "Ali sotuvchisining to'liq statistikasi");
  aliCard.props.onPress(); tree = render();
  const expandedAliCard = list(tree).props.renderItem({ item: rows[0], index: 0 });
  assert.equal(find(expandedAliCard, n => n.props?.accessibilityLabel === "Ali sotuvchisining to'liq statistikasi").props.accessibilityState.expanded, true);
  assert.match(text(expandedAliCard), /Tashkilot:\s*Asosiy tashkilot/);
  assert.match(text(expandedAliCard), /Mijoz ID:\s*#\s*42/);
  press(header(tree), 'Kecha'); tree = render();
  assert.match(text(header(tree)), /3000000 so'm/);
  assert.equal(find(header(tree), n => n.type === 'Chart').props.period, 'yesterday');
  press(header(tree), 'Savdo soni'); tree = render();
  assert.equal(find(header(tree), n => n.type === 'Chart').props.metric, 'count');
  assert.equal(requests.length, 1, 'Display changes should reuse the same response');
  find(header(tree), n => n.props?.accessibilityLabel === 'Sotuvchilar statistika filtrlarini ochish').props.onPress(); tree = render();
  press(header(tree), 'Sana'); tree = render(); await tick();
  find(header(tree), n => n.type === 'DateFilter').props.onChange('2026-12-20'); tree = render(); await tick();
  assert.equal(new URL(requests[2].path, 'https://example.test').searchParams.get('date'), '2026-12-20');
  requests[1].resolve(response); await tick(); tree = render();
  assert.equal(list(tree).props.data.length, 0, 'Late filter response should not be shown');
  requests[2].reject(new Error('Network error')); await tick(); tree = render();
  assert.match(text(header(tree)), /Network error/);
  press(header(tree), 'Qayta urinish'); tree = render(); await tick();
  requests[3].reject(new ApiError('Expired', 401)); await tick();
  assert.equal(deleted, 1);
  assert.equal(routes.at(-1), '/');
  tree = render();
  find(header(tree), n => n.props?.accessibilityLabel === 'Sotuvchini tanlash').props.onPress(); tree = render();
  const modal = find(tree, n => n.type === 'Modal');
  const pickerList = find(modal, n => n.type === 'FlatList');
  assert.equal(pickerList.props.data.length, 2);
  pickerList.props.renderItem({ item: { id: 'a', name: 'Ali' } }).props.onPress();
  tree = render(); await tick();
  assert.equal(new URL(requests[4].path, 'https://example.test').searchParams.get('sellerId'), 'a');
  const zero = totals(0, 0, 0);
  requests[4].resolve({ ...response, sellers: [], meta: { sellerCount: 0, selected: zero, today: zero, yesterday: zero } }); await tick(); tree = render();
  assert.match(text(list(tree).props.ListEmptyComponent), /Sotuvchi topilmadi/);
  press(header(tree), 'Oraliq'); tree = render(); await tick();
  find(header(tree), n => n.type === 'DateFilter' && n.props.label === 'Boshlanish sanasi').props.onChange('2026-12-24');
  const beforeInvalid = requests.length;
  tree = render(); await tick();
  assert.equal(requests.length, beforeInvalid);
  assert.equal(list(tree).props.data.length, 0);
  find(header(tree), n => n.type === 'DateFilter' && n.props.label === 'Boshlanish sanasi').props.onChange('2010-01-01');
  tree = render(); await tick();
  assert.equal(requests.length, beforeInvalid, 'Overlong date ranges must not be sent');
  console.log('Seller comparison API filters, totals, chart shares, SVG geometry, periods, races and auth tests passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
