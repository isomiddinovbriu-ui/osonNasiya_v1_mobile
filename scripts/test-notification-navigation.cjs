const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');
function compile(name, modules) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`src/features/admin/${name}.tsx`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, { exports, require: id => modules[id], Error });
  return exports;
}
function harness() {
  const states = []; let index = 0, focus;
  return {
    react: { useState(initial) { const i = index++; if (!(i in states)) states[i] = initial; return [states[i], value => states[i] = typeof value === 'function' ? value(states[i]) : value]; }, useCallback: fn => fn },
    useFocusEffect: fn => focus = fn,
    focus: () => focus(),
    render: fn => { index = 0; return fn(); },
  };
}
const jsx = (type, props) => ({ type, props });
const native = new Proxy({ StyleSheet: { create: v => v, absoluteFill: {} } }, { get: (value, name) => value[name] ?? name });
const base = { 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' }, 'react-native': native, 'expo-symbols': { SymbolView: 'Icon' }, 'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) } };
function nodes(tree) { return !tree || typeof tree !== 'object' ? [] : Array.isArray(tree) ? tree.flatMap(nodes) : [tree, ...nodes(tree.props?.children)]; }
function find(tree, predicate) { const node = nodes(tree).find(predicate); assert.ok(node); return node; }
async function tick() { for (let i = 0; i < 15; i++) await Promise.resolve(); }
(async () => {
  const navigation = [];
  const router = { replace: href => navigation.push(['replace', href]), push: href => navigation.push(['push', href]) };
  const switcherHarness = harness();
  const switcher = compile('NotificationSwitcher', { ...base, react: switcherHarness.react, 'expo-router': { router }, './NotificationShortcuts': { __esModule: true, default: 'Shortcuts' } }).default;
  const renderSwitcher = () => switcherHarness.render(() => switcher({ exclude: 'products' }));
  let tree = renderSwitcher();
  assert.equal(find(tree, n => n.type === 'Modal').props.visible, false);
  assert.equal(nodes(tree).some(n => n.type === 'Shortcuts'), false);
  find(tree, n => n.type === 'Pressable' && n.props.accessibilityState?.expanded === false).props.onPress();
  tree = renderSwitcher();
  assert.equal(find(tree, n => n.type === 'Modal').props.visible, true);
  const shortcutProps = find(tree, n => n.type === 'Shortcuts').props;
  assert.equal(shortcutProps.exclude, 'products');

  async function checkRole(role, exclude, expected) {
    const h = harness(); const calls = [];
    const getter = kind => async () => { calls.push(kind); return { unreadCount: 2 }; };
    const shortcuts = compile('NotificationShortcuts', {
      ...base, react: h.react, 'expo-router': { router, useFocusEffect: h.useFocusEffect },
      './session': { getStoredToken: async () => 'token' },
      './api': { getAuthSession: async () => ({ user: { role } }), apiRequest: async path => { calls.push(path); return { unreadCount: 2 }; } },
      './productNotifications': { getProductNotifications: getter('products') }, './regionNotifications': { getRegionNotifications: getter('regions') }, './customerNotifications': { getCustomerNotifications: getter('customers') },
      './monthlyPaymentNotifications': { getMonthlyPaymentNotifications: async () => { calls.push('monthly'); return { counts: { due: 2, partial: 1 } }; } },
    }).default;
    const render = () => h.render(() => shortcuts({ exclude, onNavigate: shortcutProps.onNavigate }));
    assert.equal(nodes(render()).filter(n => n.type === 'Pressable').length, 0);
    const cleanup = h.focus(); await tick();
    const buttons = nodes(render()).filter(n => n.type === 'Pressable');
    assert.deepEqual(buttons.map(n => n.props.accessibilityLabel.split(' ')[0]), expected);
    assert.equal(calls.includes(exclude), false);
    if (role === 'product_creator') assert.equal(calls.some(path => path === 'regions' || path === 'monthly' || path.includes('assignments') || path.includes('/payments')), false);
    cleanup(); return buttons;
  }
  const creatorButtons = await checkRole('product_creator', 'products', ['Mijoz']);
  creatorButtons[0].props.onPress();
  assert.deepEqual(navigation, [['replace', '/notifications/customers']]);
  assert.equal(find(renderSwitcher(), n => n.type === 'Modal').props.visible, false);
  await checkRole('sotuvchi', 'regions', ['Oylik', 'Reja', 'Mijoz', 'Mahsulot']);
  await checkRole('org_admin', 'products', ['Oylik', 'Yangi', 'Reja', 'Mijoz', 'Hudud']);
  await checkRole('product_creator', 'customers', ['Mahsulot']);
  find(renderSwitcher(), n => n.type === 'Pressable' && n.props.accessibilityState?.expanded === false).props.onPress();
  find(renderSwitcher(), n => n.type === 'Modal').props.onRequestClose();
  assert.equal(find(renderSwitcher(), n => n.type === 'Modal').props.visible, false);
  console.log('Notification modal, sibling navigation, role visibility and close behavior: passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
