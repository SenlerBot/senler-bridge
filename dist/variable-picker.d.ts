export declare const SENLER_BRIDGE_VARIABLE_PICKER_TIMEOUT_MS: number;
export type SenlerBridgeVariableScope = 'run' | 'contact' | 'dialog' | 'project';
export type SenlerBridgeVariableType = 'string' | 'number' | 'boolean' | 'json' | 'date' | 'array' | 'object' | 'reaction';
export interface SenlerBridgeVariablePickerRequest {
    /** read inserts a template; write chooses a result destination. */
    mode: 'read' | 'write';
    scopes?: SenlerBridgeVariableScope[];
    types?: SenlerBridgeVariableType[];
}
export interface SenlerBridgeVariableSelection {
    scope: SenlerBridgeVariableScope | 'contact_data';
    /** Variable path, including bracket notation for names that require it. */
    name: string;
    type?: SenlerBridgeVariableType;
    template: string;
}
export declare function parseVariablePickerRequest(value: unknown): SenlerBridgeVariablePickerRequest | null;
export declare function parseVariableSelection(value: unknown): SenlerBridgeVariableSelection | null;
export declare function variableSelectionMatches(request: SenlerBridgeVariablePickerRequest, selection: SenlerBridgeVariableSelection): boolean;
export declare function createVariablePickerRequest(requestId: string, request: SenlerBridgeVariablePickerRequest): {
    source: "senler-bridge";
    protocol_version: 1;
    type: string;
    request_id: string;
    request: SenlerBridgeVariablePickerRequest;
};
export declare function parseVariablePickerRequestMessage(value: unknown): {
    request_id: string;
    request: SenlerBridgeVariablePickerRequest;
} | null;
export declare function createVariablePickerResult(requestId: string, selection: SenlerBridgeVariableSelection | null, error?: string | null): {
    source: "senler-bridge";
    protocol_version: 1;
    type: string;
    request_id: string;
    selection: SenlerBridgeVariableSelection | null;
    error: string | null;
};
export declare function parseVariablePickerResult(value: unknown): {
    request_id: string;
    selection: SenlerBridgeVariableSelection | null;
    error: string | null;
} | null;
export declare function createVariablePickerCancel(requestId: string): {
    source: "senler-bridge";
    protocol_version: 1;
    type: string;
    request_id: string;
};
export declare function parseVariablePickerCancel(value: unknown): string | null;
export declare class SenlerBridgeVariablePickerError extends Error {
    readonly code: 'unsupported' | 'not_connected' | 'invalid_request' | 'busy' | 'request_timeout' | 'destroyed' | 'remote_error';
    constructor(code: 'unsupported' | 'not_connected' | 'invalid_request' | 'busy' | 'request_timeout' | 'destroyed' | 'remote_error');
}
