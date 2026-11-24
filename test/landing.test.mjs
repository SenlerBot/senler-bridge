import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSenlerBridgeContext, parseLandingAuthorization, parseLandingAuthorizationRequest, landingAuthorizationRequest, parseLandingAuthorizationResult, landingAuthorizationResult } from '../dist/index.js';
import { createSenlerBridgeClient, createSenlerBridgeHost } from '../dist/index.js';

const id = 'ef5352f9-8a5d-43fe-a93e-329dc20fe602';
test('landing launch does not carry management identifiers or credentials', () => {
  const context = { ui: { language: 'ru', theme: 'light' }, launch: { type: 'landing_block', landing_public_id: 'l_example', binding_id: id, configuration: { list: 'public-list' } } };
  const result = parseSenlerBridgeContext({ ...context, launch: { ...context.launch, management_token: 'must-be-dropped' } });
  assert.deepEqual(result, context);
  assert.equal(parseSenlerBridgeContext({ ...context, launch: { ...context.launch, binding_id: '' } }), null);
});
test('authorization responses are bounded and correlated to their request', () => {
  const proof = { authorization: 'signed-proof', expires_at: 1000 };
  assert.equal(parseLandingAuthorizationRequest(landingAuthorizationRequest(id)), id);
  assert.equal(parseLandingAuthorization({ ...proof, authorization: 'x'.repeat(32769) }), null);
  assert.equal(parseLandingAuthorization({ ...proof, expires_at: 0 }), null);
  assert.equal(parseLandingAuthorization(JSON.parse('{"__proto__":{}}')), null);
  assert.deepEqual(parseLandingAuthorizationResult(landingAuthorizationResult(id, proof)), { request_id: id, result: proof, error: null });
});

test('only the bound origin and iframe can invoke the host, and concurrent calls are bounded', async () => {
  const parent = new EventTarget(); const frame = new EventTarget();
  const dispatch = (target, data, origin, source) => {
    const event = new Event('message');
    Object.defineProperties(event, { data: { value: data }, origin: { value: origin }, source: { value: source } });
    target.dispatchEvent(event);
  };
  Object.assign(parent, { setTimeout, clearTimeout, postMessage: (data) => dispatch(parent, data, 'https://plugin.example', frame) });
  Object.assign(frame, { parent, setTimeout, clearTimeout, postMessage: (data) => dispatch(frame, data, 'https://host.example', parent) });
  let calls = 0; let finish;
  const host = createSenlerBridgeHost({ hostWindow: parent, targetOrigin: 'https://plugin.example', getTargetWindow: () => frame,
    context: { ui: { language: 'ru', theme: 'light' }, launch: { type: 'landing_block', landing_public_id: 'public', binding_id: id, configuration: {} } },
    onLandingAuthorization: async () => { calls++; return new Promise((resolve) => { finish = resolve; }); },
  });
  const client = createSenlerBridgeClient({ clientWindow: frame, parentOrigin: 'https://host.example', syncDocument: false });
  try {
    await client.connect();
    dispatch(parent, landingAuthorizationRequest(id), 'https://evil.example', frame);
    dispatch(parent, landingAuthorizationRequest(id), 'https://plugin.example', new EventTarget());
    assert.equal(calls, 0);
    const pending = client.getLandingAuthorization();
    await assert.rejects(client.getLandingAuthorization(), /busy/);
    await Promise.resolve(); assert.equal(calls, 1);
    finish({ authorization: 'signed-proof', expires_at: 1000 });
    assert.deepEqual(await pending, { authorization: 'signed-proof', expires_at: 1000 });
  } finally { client.destroy(); host.destroy(); }
});
