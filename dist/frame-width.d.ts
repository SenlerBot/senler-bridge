export declare const SENLER_BRIDGE_DEFAULT_FRAME_MAX_WIDTH = 1024;
export declare const SENLER_BRIDGE_MAX_FRAME_WIDTH = 100000;
export declare function isSenlerBridgeFrameMaxWidth(value: unknown): value is number | null;
export declare function createFrameMaxWidthRequest(requestId: string, maxWidth: number | null): {
    source: "senler-bridge";
    protocol_version: 1;
    type: string;
    request_id: string;
    max_width: number | null;
};
export declare function parseFrameMaxWidthRequest(value: unknown): {
    request_id: string;
    max_width: number | null;
} | null;
export declare function createFrameMaxWidthResult(requestId: string, error?: string | null): {
    source: "senler-bridge";
    protocol_version: 1;
    type: string;
    request_id: string;
    error: string | null;
};
export declare function parseFrameMaxWidthResult(value: unknown): {
    request_id: string;
    error: string | null;
} | null;
export declare class SenlerBridgeFrameWidthError extends Error {
    readonly code: 'unsupported' | 'not_connected' | 'invalid_width' | 'request_timeout' | 'destroyed' | 'remote_error';
    constructor(code: 'unsupported' | 'not_connected' | 'invalid_width' | 'request_timeout' | 'destroyed' | 'remote_error');
}
