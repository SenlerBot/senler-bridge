import { parseSenlerBridgeJsonObject } from './protocol.js';

const SOURCE = 'senler-bridge';
const REQUEST = 'senler:bridge:landing-authorization';
const RESULT = 'senler:bridge:landing-authorization-result';
const REQUEST_ID = /^[A-Za-z0-9_-]{1,128}$/;

export interface SenlerBridgeLandingAuthorization {
  authorization: string;
  expires_at: number;
}

export function parseLandingAuthorization(value: unknown): SenlerBridgeLandingAuthorization | null {
  const record = parseSenlerBridgeJsonObject(value);
  if (!record || typeof record.authorization !== 'string' || !record.authorization ||
    record.authorization.length > 32768 || typeof record.expires_at !== 'number' ||
    !Number.isSafeInteger(record.expires_at) || record.expires_at <= 0) return null;
  return { authorization: record.authorization, expires_at: record.expires_at };
}

export function landingAuthorizationRequest(request_id: string) {
  return { source: SOURCE, type: REQUEST, request_id };
}

export function parseLandingAuthorizationRequest(value: unknown): string | null {
  const record = parseSenlerBridgeJsonObject(value);
  return record?.source === SOURCE && record.type === REQUEST &&
    typeof record.request_id === 'string' && REQUEST_ID.test(record.request_id)
    ? record.request_id : null;
}

export function landingAuthorizationResult(request_id: string, result: SenlerBridgeLandingAuthorization | null, error: string | null = null) {
  return { source: SOURCE, type: RESULT, request_id, result, error };
}

export function parseLandingAuthorizationResult(value: unknown) {
  const record = parseSenlerBridgeJsonObject(value);
  if (!record || record.source !== SOURCE || record.type !== RESULT ||
    typeof record.request_id !== 'string' || !REQUEST_ID.test(record.request_id)) return null;
  if (typeof record.error === 'string')
    return { request_id: record.request_id, result: null, error: record.error.slice(0, 160) };
  const result = parseLandingAuthorization(record.result);
  return result ? { request_id: record.request_id, result, error: null } : null;
}
