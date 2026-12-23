const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const allocation = {};
const calls = [];
function load(path, exports, requireFn, extra = {}) {
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText, { exports, require: requireFn, Error, ...extra });
}
load('src/features/admin/paymentAllocation.ts', allocation, id => {
  if (id === './api') return { apiRequest: (path, options) => { calls.push({ path, options }); return Promise.resolve({}); } };
  if (id === './dailyPlans') return { tashkentToday: () => '2026-12-23' };
  return { parseMoney: value => /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : null };
});
const plain = value => JSON.parse(JSON.stringify(value));
const draft = allocation.emptyAllocation();
assert.equal(draft.month, '2026-12');
assert.equal(draft.direction, null);
const simple = allocation.buildAllocationRequest(draft, 800000);
assert.deepEqual(plain(simple), { amount: 800000, forMonth: '2026-12' });
for (const direction of ['forward', 'backward']) {
  assert.deepEqual(plain(allocation.buildAllocationRequest({ ...draft, direction }, 2500000)), {
    amount: 2500000, forMonth: '2026-12', overflowDirection: direction,
  });
}
const manual = allocation.buildAllocationRequest({ ...draft, mode: 'manual', direction: 'backward', amounts: { '2026-11': '200000', '2026-12': '600000' } }, 800000);
assert.deepEqual(plain(manual), { amount: 800000, allocationMode: 'manual', allocations: [{ month: '2026-11', amount: 200000 }, { month: '2026-12', amount: 600000 }] });
assert.throws(() => allocation.buildAllocationRequest(draft, 0));
assert.throws(() => allocation.buildAllocationRequest(draft, 1.5));
assert.throws(() => allocation.buildAllocationRequest({ ...draft, month: '2026-13' }, 100));
assert.throws(() => allocation.buildAllocationRequest({ ...draft, mode: 'manual', amounts: { '2026-12': '1.5' } }, 1));
assert.throws(() => allocation.buildAllocationRequest({ ...draft, mode: 'manual', amounts: { '2026-12': '100' } }, 200));
const approved = { amount: 800000, canSubmit: true, requiresDirection: false, allocations: [{ month: '2026-12', amount: 800000 }] };
const state = { preview: approved, request: simple, loading: false, error: '' };
assert.equal(allocation.requireApprovedAllocation(state), simple);
assert.throws(() => allocation.requireApprovedAllocation({ ...state, loading: true }));
assert.throws(() => allocation.requireApprovedAllocation({ ...state, error: 'Network failed' }), /Network failed/);
assert.throws(() => allocation.requireApprovedAllocation({ ...state, preview: null }));
assert.throws(() => allocation.requireApprovedAllocation({ ...state, preview: { canSubmit: false, requiresDirection: true } }), /yo‘nalishni/);
assert.throws(() => allocation.requireApprovedAllocation({ ...state, preview: { canSubmit: false, requiresDirection: false } }));
allocation.previewPayment('token', 123, simple);
assert.equal(calls[0].path, '/customers/123/payments/preview');
assert.equal(calls[0].options.method, 'POST');
assert.deepEqual(JSON.parse(calls[0].options.body), { amount: 800000, forMonth: '2026-12' });
allocation.previewPayment('token', 123, manual, 'payment-id');
assert.deepEqual(JSON.parse(calls[1].options.body), { ...plain(manual), paymentId: 'payment-id' });
assert.equal('method' in JSON.parse(calls[1].options.body), false);
allocation.getPaymentSchedule('token', 123, 'payment-id');
assert.equal(calls[2].path, '/customers/123/payment-schedule?paymentId=payment-id');
assert.equal(calls[2].options.headers.Authorization, 'Bearer token');

// Small hook runner to exercise debouncing, async races and invalidation without a device.
const slots = [];
let cursor = 0;
let effects = [];
const equalDeps = (a, b) => a && b && a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
const react = {
  useState(initial) {
    const index = cursor++;
    if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
    return [slots[index], value => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }];
  },
  useMemo(create, deps) {
    const index = cursor++;
    if (!slots[index] || !equalDeps(slots[index].deps, deps)) slots[index] = { deps, value: create() };
    return slots[index].value;
  },
  useCallback(callback, deps) { return react.useMemo(() => callback, deps); },
  useEffect(effect, deps) {
    const index = cursor++;
    if (!slots[index] || !equalDeps(slots[index].deps, deps)) effects.push(() => {
      slots[index]?.cleanup?.();
      slots[index] = { deps, cleanup: effect() };
    });
  },
};
const timers = new Map();
let timerId = 0;
const pending = [];
const hooks = {};
load('src/features/admin/usePaymentPreview.ts', hooks, id => id === 'react' ? react : {
  ...allocation,
  previewPayment: (...args) => new Promise((resolve, reject) => pending.push({ args, resolve, reject })),
}, { setTimeout: fn => { timers.set(++timerId, fn); return timerId; }, clearTimeout: id => timers.delete(id) });
const revision = {};
let args = ['token', 123, draft, 800000, true, revision];
function render() {
  cursor = 0;
  const value = hooks.default(...args);
  const run = effects; effects = []; run.forEach(effect => effect());
  return value;
}
function flushTimers() { const run = [...timers.values()]; timers.clear(); run.forEach(fn => fn()); }
const tick = async () => { await Promise.resolve(); await Promise.resolve(); };
(async () => {
  assert.equal(render().loading, true);
  args[3] = 900000;
  render();
  assert.equal(timers.size, 1);
  flushTimers();
  assert.equal(pending.length, 1);
  assert.equal(pending[0].args[2].amount, 900000);
  args[2] = { ...draft, month: '2026-11' };
  assert.equal(render().preview, null);
  flushTimers();
  pending[1].resolve({ ...approved, amount: 900000, forMonth: '2026-11' });
  await tick();
  assert.equal(render().preview.forMonth, '2026-11');
  pending[0].resolve({ ...approved, amount: 900000, forMonth: '2026-12' });
  await tick();
  assert.equal(render().preview.forMonth, '2026-11');
  args[3] = 800000;
  assert.equal(render().preview, null);
  args[3] = 900000;
  assert.equal(render().preview, null); // Returning to earlier inputs also needs fresh verification.
  flushTimers();
  pending[2].reject(new Error('Preview failed'));
  await tick();
  assert.equal(render().error, 'Preview failed');
  render().reload();
  assert.equal(render().loading, true);
  flushTimers();
  pending[3].resolve(approved);
  await tick();
  assert.equal(render().preview.canSubmit, true);
  args[5] = {};
  assert.equal(render().preview, null); // Refreshed schedule invalidates old approval.
  args[4] = false;
  assert.equal(render().preview, null);
  assert.equal(timers.size, 0);
  console.log('Payment API contract and preview races: passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
