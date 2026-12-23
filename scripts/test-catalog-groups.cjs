const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function compile(path, modules) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { exports, require: id => modules[id] ?? {}, setTimeout, clearTimeout, Error });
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
    useMemo(make, deps) { const i = cursor++; if (!slots[i] || !same(slots[i].deps, deps)) slots[i] = { deps, value: make() }; return slots[i].value; },
    useCallback(fn, deps) { return react.useMemo(() => fn, deps); },
    useRef(value) { return react.useMemo(() => ({ current: value }), []); },
    useEffect(fn, deps) { const i = cursor++; if (!slots[i] || !same(slots[i].deps, deps)) effects.push(() => { slots[i]?.cleanup?.(); slots[i] = { deps, cleanup: fn() }; }); },
  };
  return { react, render(fn) { cursor = 0; const tree = fn(); const jobs = effects; effects = []; jobs.forEach(job => job()); return tree; } };
}
const tick = async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); };
const plain = value => JSON.parse(JSON.stringify(value));
function nodes(tree) { return !tree || typeof tree !== 'object' ? [] : Array.isArray(tree) ? tree.flatMap(nodes) : [tree, ...nodes(tree.props?.children)]; }
function find(tree, predicate) { const node = nodes(tree).find(predicate); assert.ok(node, 'Expected UI control was not found'); return node; }
const textOf = node => nodes(node).flatMap(n => typeof n.props?.children === 'string' ? [n.props.children] : []).join(' ');
class ApiError extends Error { constructor(message, status) { super(message); this.status = status; } }
(async () => {
  const r = runner(); const requests = [];
  const groupModule = compile('src/features/admin/useGroupProducts.ts', {
    react: r.react, './api': { ApiError, apiRequest: (path, options) => new Promise((resolve, reject) => requests.push({ path, options, resolve, reject })) },
  });
  let group = 'group-a'; let revision = {}; let expired = 0;
  const onExpired = async () => { expired++; };
  const renderGroup = () => r.render(() => groupModule.default('token', group, revision, onExpired));
  assert.equal(renderGroup().loading, true);
  assert.equal(requests[0].path, '/products?categoryId=group-a');
  assert.equal(requests[0].options.headers.Authorization, 'Bearer token');
  group = 'group-b'; assert.equal(renderGroup().products.length, 0);
  requests[1].resolve({ products: [{ id: 'b', categoryId: 'group-b' }] }); await tick();
  assert.equal(renderGroup().products[0].id, 'b');
  requests[0].resolve({ products: [{ id: 'a', categoryId: 'group-a' }] }); await tick();
  assert.equal(renderGroup().products[0].id, 'b');
  revision = {}; assert.equal(renderGroup().loading, true);
  requests[2].reject(new Error('Load failed')); await tick();
  assert.equal(renderGroup().error, 'Load failed');
  renderGroup().reload(); assert.equal(renderGroup().loading, true);
  requests[3].reject(new ApiError('Expired', 401)); await tick(); assert.equal(expired, 1);
  group = null; assert.equal(renderGroup().loading, false); assert.equal(renderGroup().products.length, 0);

  const groups = [{ id: 'group-a', name: 'Phones', createdAt: '2026-12-23' }, { id: 'group-b', name: 'TVs', createdAt: '2026-12-22' }];
  const products = [{ id: 'p1', categoryId: 'group-a', universalId: 'UD1', name: 'Phone', title: 'Phone title', originalPrice: 100, minSellingPrice: 150, warrantyPeriod: '1', images: [] }];
  const calls = []; const routes = [];
  async function apiRequest(path, options = {}) {
    calls.push({ path, ...options });
    if (path === '/product-categories' && options.method === 'POST') return { category: { id: 'group-new', ...JSON.parse(options.body), createdAt: '2026-12-23' } };
    if (path.startsWith('/product-categories')) return { categories: groups };
    if (path.startsWith('/products?')) return { products: products.filter(p => p.categoryId === decodeURIComponent(path.split('categoryId=')[1])) };
    if (path === '/products' && options.method === 'POST') { const product = { id: 'p2', universalId: 'UD2', images: [], ...JSON.parse(options.body) }; products.push(product); return { product }; }
    if (path === '/products/p1' && options.method === 'PATCH') { Object.assign(products[0], JSON.parse(options.body)); return { product: { ...products[0] } }; }
    if (path === '/products/p1') return { product: products[0] };
    if (path === '/products') return { products: [...products] };
    throw new Error('Unexpected request: ' + path);
  }
  function catalogHarness(mode) {
    const h = runner();
    const modules = { react: h.react, './api': { ApiError, apiRequest, API_URL: '' } };
    const helper = compile('src/features/admin/useGroupProducts.ts', modules);
    const jsx = (type, props) => ({ type, props });
    const native = new Proxy({ StyleSheet: { create: s => s, absoluteFill: {} }, Keyboard: { dismiss() {} }, Platform: { OS: 'web' } }, { get: (o, key) => o[key] ?? key });
    const catalog = compile('src/features/admin/CatalogManagement.tsx', {
      ...modules, './useGroupProducts': helper, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
      'react-native': native, 'expo-router': { router: { push: value => routes.push(value) } },
      'expo-symbols': { SymbolView: 'SymbolView' }, './LoadingMark': { __esModule: true, default: 'LoadingMark' }, './MoneyInput': { __esModule: true, default: 'MoneyInput' },
      './money': { parseMoney: v => /^\d+$/.test(v) ? Number(v) : null, formatMoneyDigits: String, formatMoneyWithUnits: String },
      './customers': { formatDate: String },
    }).default;
    const props = { mode, token: 'token', initialGroupId: 'group-a', groupSearch: '', createCategoryRequest: 0, onSessionExpired: async () => {}, onBusyChange() {}, onSuccess() {}, onRequestDelete() {} };
    return { props, render: () => h.render(() => catalog(props)) };
  }
  const groupUI = catalogHarness('groups');
  groupUI.render(); await tick(); let tree = groupUI.render();
  find(tree, n => n.props?.accessibilityLabel === 'Phones guruhining mahsulotlari').props.onPress();
  assert.deepEqual(plain(routes[0]), { pathname: '/catalog/products', params: { groupId: 'group-a' } });
  groupUI.props.createCategoryRequest = 1; groupUI.render(); await tick(); tree = groupUI.render();
  find(tree, n => n.type === 'TextInput' && n.props.placeholder === 'Nomini kiriting').props.onChangeText('New group');
  tree = groupUI.render(); find(tree, n => n.props?.title === 'Guruhni yaratish').props.onPress(); await tick();
  assert.deepEqual(JSON.parse(calls.find(c => c.path === '/product-categories' && c.method === 'POST').body), { name: 'New group' });

  const productUI = catalogHarness('products'); productUI.render(); await tick(); productUI.render(); await tick(); tree = productUI.render();
  assert.ok(calls.some(c => c.path === '/products?categoryId=group-a'));
  find(tree, n => n.props?.title === "+ Yangi mahsulot qo'shish").props.onPress(); tree = productUI.render();
  find(tree, n => n.type === 'TextInput' && n.props.placeholder === 'Masalan: Muzlatkich').props.onChangeText('New phone');
  find(tree, n => n.type === 'TextInput' && n.props.placeholder === 'Qisqa tavsif').props.onChangeText('New phone title');
  find(tree, n => n.type === 'MoneyInput' && n.props.placeholder === '3 000 000').props.onChangeText('100');
  find(tree, n => n.type === 'MoneyInput' && n.props.placeholder === '2 800 000').props.onChangeText('150');
  find(tree, n => typeof n.type === 'function' && n.type.name === 'WarrantyPeriodPicker').props.onChange('1');
  tree = productUI.render(); find(tree, n => n.props?.title === 'Mahsulotni yaratish').props.onPress(); await tick();
  const created = JSON.parse(calls.find(c => c.path === '/products' && c.method === 'POST').body);
  assert.deepEqual(created, { name: 'New phone', title: 'New phone title', categoryId: 'group-a', originalPrice: 100, minSellingPrice: 150, warrantyPeriod: '1' });
  productUI.render(); await tick(); tree = productUI.render();
  find(tree, n => n.props?.accessibilityLabel === "Phone ma'lumotlarini ko'rish").props.onPress(); await tick(); tree = productUI.render();
  find(tree, n => n.props?.accessibilityLabel === 'Mahsulotni tahrirlash').props.onPress(); tree = productUI.render();
  find(tree, n => n.props?.accessibilityRole === 'radio' && textOf(n) === 'TVs').props.onPress();
  tree = productUI.render(); find(tree, n => n.props?.title === "O'zgarishni saqlash").props.onPress(); await tick();
  assert.equal(JSON.parse(calls.find(c => c.path === '/products/p1' && c.method === 'PATCH').body).categoryId, 'group-b');
  const source = ts.createSourceFile('CustomerCreatePage.tsx', fs.readFileSync('src/features/admin/CustomerCreatePage.tsx', 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let createFunction, chooseFunction, visibleProductsExpression;
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === 'createCustomer') createFunction = node;
    if (ts.isFunctionDeclaration(node) && node.name?.text === 'chooseProduct') chooseFunction = node;
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'visibleProducts') visibleProductsExpression = node.initializer;
    ts.forEachChild(node, visit);
  }
  visit(source); assert.ok(createFunction);
  const customerCalls = []; const fieldErrors = [];
  const context = {
    exports: {}, token: 'token', saving: false, name: 'Ali', phoneNumber: '901234567', addPhoneNumber: '', address: '',
    groupId: 'group-a', productId: 'p1', selectedProduct: { categoryId: 'group-a', minSellingPrice: 100 }, regionId: 'region-a',
    totalPrice: '1000', downPayment: '0', termMonths: '12', paymentDay: '15', lat: '41', long: '69', description: '', draftKey: null,
    parseMoney: Number, parseCoordinate: Number, validPhone: value => /^\d{9}$/.test(value), Keyboard: { dismiss() {} },
    setFormError() {}, setPaymentFieldError() {}, setConfirmCreateOpen() {}, setSaving() {}, setCreated() {}, setSelectedAssignmentId() {}, setCardNumber() {},
    showFieldError: (...args) => fieldErrors.push(args),
    apiRequest: async (path, options) => { customerCalls.push({ path, ...options }); return { customer: {} }; },
  };
  vm.runInNewContext(ts.transpileModule(`exports.createCustomer = ${createFunction.getText(source)};`, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
  await context.exports.createCustomer(true);
  assert.equal(customerCalls[0].path, '/customers');
  assert.deepEqual(JSON.parse(customerCalls[0].body), { name: 'Ali', phoneNumber: '+998901234567', groupId: 'group-a', productId: 'p1', regionId: 'region-a', lat: 41, long: 69, totalPrice: 1000, downPayment: 0, termMonths: 12, paymentDay: 15, description: '' });
  context.groupId = 'group-b';
  await context.exports.createCustomer(true);
  assert.equal(customerCalls.length, 1); assert.equal(fieldErrors[0][1], 'product');
  const globalProduct = { id: 'global-result', categoryId: 'group-b', name: 'TV', minSellingPrice: 900 };
  const searchContext = { exports: {}, isProductSearchActive: true, productResults: [globalProduct], groupProducts: [], products: [], groupId: null };
  const searchCode = ts.transpileModule(`exports.visible = ${visibleProductsExpression.getText(source)};`, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(searchCode, searchContext);
  assert.equal(searchContext.exports.visible[0].id, 'global-result');
  searchContext.groupId = 'group-a';
  vm.runInNewContext(searchCode, searchContext);
  assert.equal(searchContext.exports.visible[0].id, 'global-result');
  const selection = { exports: {}, categories: groups, groupId: null, Keyboard: { dismiss() {} },
    setSelectedProduct(value) { selection.product = value; }, setProductId(value) { selection.productId = value; }, setGroupId(value) { selection.groupId = value; },
    setGroupListOpen(value) { selection.groupListOpen = value; }, setTotalPrice(value) { selection.totalPrice = value; },
    setGroupSearch() {}, setProductSearch() {}, setProductResults() {}, setProductSearchError() {}, setProductSearching() {}, setProductListOpen() {}, setFormError() {},
    showFieldError: () => { selection.rejected = true; },
  };
  vm.runInNewContext(ts.transpileModule(`exports.chooseProduct = ${chooseFunction.getText(source)};`, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, selection);
  for (const previousGroup of [null, 'group-a']) {
    selection.groupId = previousGroup;
    selection.exports.chooseProduct(globalProduct);
    assert.equal(selection.groupId, 'group-b'); assert.equal(selection.productId, 'global-result');
    assert.equal(selection.totalPrice, '900'); assert.equal(selection.groupListOpen, false);
  }
  selection.exports.chooseProduct({ ...globalProduct, categoryId: 'missing' });
  assert.equal(selection.rejected, true); assert.equal(selection.groupId, 'group-b');
  console.log('Catalog group requests, race protection, group/product creation, moves and customer payloads: passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
