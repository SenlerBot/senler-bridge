import { SENLER_BRIDGE_PROTOCOL_VERSION, SENLER_BRIDGE_SOURCE } from './protocol.js';
export const SENLER_BRIDGE_VARIABLE_PICKER_TIMEOUT_MS = 5 * 60000;
const scopes = ['run', 'contact', 'dialog', 'project'];
const types = ['string', 'number', 'boolean', 'json', 'date', 'array', 'object', 'reaction'];
const REQUEST = 'senler:bridge:variable-picker';
const RESULT = 'senler:bridge:variable-picker-result';
const CANCEL = 'senler:bridge:variable-picker-cancel';
function record(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function list(value, allowed) {
    return Array.isArray(value) && value.length > 0 && value.length <= allowed.length &&
        value.every(item => typeof item === 'string' && allowed.includes(item)) && new Set(value).size === value.length;
}
export function parseVariablePickerRequest(value) {
    if (!record(value) || (value.mode !== 'read' && value.mode !== 'write') ||
        (value.scopes !== undefined && !list(value.scopes, scopes)) ||
        (value.types !== undefined && !list(value.types, types)))
        return null;
    return {
        mode: value.mode,
        ...(value.scopes ? { scopes: [...value.scopes] } : {}),
        ...(value.types ? { types: [...value.types] } : {}),
    };
}
export function parseVariableSelection(value) {
    if (!record(value) || typeof value.scope !== 'string' || ![...scopes, 'contact_data'].includes(value.scope) ||
        typeof value.name !== 'string' || !value.name.trim() || value.name.length > 160 || /[\0\r\n]/u.test(value.name) ||
        typeof value.template !== 'string' || value.template.length > 1024 ||
        value.template !== `{{${value.scope}${value.name.startsWith('[') ? '' : '.'}${value.name}}}` ||
        (value.type !== undefined && (typeof value.type !== 'string' || !types.includes(value.type))))
        return null;
    return {
        scope: value.scope, name: value.name,
        template: `{{${value.scope}${value.name.startsWith('[') ? '' : '.'}${value.name}}}`,
        ...(value.type ? { type: value.type } : {}),
    };
}
export function variableSelectionMatches(request, selection) {
    return (selection.scope === 'contact_data'
        ? request.mode === 'read' && (!request.scopes || request.scopes.includes('contact'))
        : !request.scopes || request.scopes.includes(selection.scope)) &&
        (!request.types || !selection.type || request.types.includes(selection.type));
}
function envelope(value) {
    return record(value) && value.source === SENLER_BRIDGE_SOURCE &&
        value.protocol_version === SENLER_BRIDGE_PROTOCOL_VERSION &&
        typeof value.request_id === 'string' && value.request_id.length > 0 && value.request_id.length <= 128;
}
function message(type, requestId) {
    return { source: SENLER_BRIDGE_SOURCE, protocol_version: SENLER_BRIDGE_PROTOCOL_VERSION, type, request_id: requestId };
}
export function createVariablePickerRequest(requestId, request) {
    return { ...message(REQUEST, requestId), request };
}
export function parseVariablePickerRequestMessage(value) {
    if (!envelope(value) || value.type !== REQUEST)
        return null;
    const request = parseVariablePickerRequest(value.request);
    return request ? { request_id: value.request_id, request } : null;
}
export function createVariablePickerResult(requestId, selection, error = null) {
    return { ...message(RESULT, requestId), selection, error };
}
export function parseVariablePickerResult(value) {
    if (!envelope(value) || value.type !== RESULT ||
        !(value.error === null || (typeof value.error === 'string' && value.error.length <= 100)))
        return null;
    const selection = value.selection === null ? null : parseVariableSelection(value.selection);
    if (value.selection !== null && !selection)
        return null;
    return { request_id: value.request_id, selection, error: value.error };
}
export function createVariablePickerCancel(requestId) { return message(CANCEL, requestId); }
export function parseVariablePickerCancel(value) {
    return envelope(value) && value.type === CANCEL ? value.request_id : null;
}
export class SenlerBridgeVariablePickerError extends Error {
    constructor(code) {
        super(`Senler Bridge variable picker: ${code}`);
        this.code = code;
        this.name = 'SenlerBridgeVariablePickerError';
    }
}
