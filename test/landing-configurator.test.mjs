import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  parseSenlerBridgeContext, parseSenlerBridgeLandingConfiguratorResult,
  createSenlerBridgeClient, createSenlerBridgeHost, resolveSenlerBridgeBootstrapContext,
} from '../dist/index.js';

const context = {
  ui: { language: 'ru', theme: 'light' },
  launch: { type: 'landing_configurator', app_id: 'app', project_id: 'project', installation_id: 'installation',
    component: { method_name: 'landing__referral', kind: 'block', title: 'Referral' }, configuration: { campaign: 'old' } },
};

test('landing configuration is a bounded management context, separate from a public block', () => {
  assert.deepEqual(parseSenlerBridgeContext(context), context);
  assert.equal(resolveSenlerBridgeBootstrapContext('?senler_mode=landing_configurator&senler_context_version=2', 'ru', false).mode, 'landing_configurator');
  for (const invalid of [{ installation_id: '' }, { component: { ...context.launch.component, kind: 'unknown' } },
    { configuration: JSON.parse('{"__proto__":{}}') }, { configuration: { large: 'x'.repeat(65_536) } }]) {
    assert.equal(parseSenlerBridgeContext({ ...context, launch: { ...context.launch, ...invalid } }), null);
  }
  assert.equal(parseSenlerBridgeLandingConfiguratorResult({ kind: 'funnel_configurator', configuration: {} }), null);
  assert.equal(parseSenlerBridgeLandingConfiguratorResult({ kind: 'landing_configurator', configuration: JSON.parse('{"constructor":{}}') }), null);
});

test('host applies only an explicit configurator submission through the connected frame', async () => {
  const parent = new EventTarget(); const frame = new EventTarget();
  const dispatch = (target, data, origin, source) => {
    const event = new Event('message');
    Object.defineProperties(event, { data: { value: data }, origin: { value: origin }, source: { value: source } });
    target.dispatchEvent(event);
  };
  Object.assign(parent, { setTimeout, clearTimeout, postMessage: data => dispatch(parent, data, 'https://plugin.example', frame) });
  Object.assign(frame, { parent, setTimeout, clearTimeout, postMessage: data => dispatch(frame, data, 'https://host.example', parent) });
  const host = createSenlerBridgeHost({ hostWindow: parent, targetOrigin: 'https://plugin.example', getTargetWindow: () => frame, context });
  const client = createSenlerBridgeClient({ clientWindow: frame, parentOrigin: 'https://host.example', syncDocument: false });
  let calls = 0;
  const unsubscribe = client.onLandingConfiguratorSubmit(() => {
    calls++;
    return { kind: 'landing_configurator', configuration: { campaign: 'selected', nested: { enabled: true } } };
  });
  try {
    await client.connect();
    assert.equal(calls, 0);
    assert.deepEqual(await host.requestLandingConfiguratorSubmit(), {
      kind: 'landing_configurator', configuration: { campaign: 'selected', nested: { enabled: true } },
    });
    assert.equal(calls, 1);
    unsubscribe();
    await assert.rejects(host.requestLandingConfiguratorSubmit());
  } finally { client.destroy(); host.destroy(); }
});
