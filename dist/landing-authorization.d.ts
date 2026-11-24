export interface SenlerBridgeLandingAuthorization {
    authorization: string;
    expires_at: number;
}
export declare function parseLandingAuthorization(value: unknown): SenlerBridgeLandingAuthorization | null;
export declare function landingAuthorizationRequest(request_id: string): {
    source: string;
    type: string;
    request_id: string;
};
export declare function parseLandingAuthorizationRequest(value: unknown): string | null;
export declare function landingAuthorizationResult(request_id: string, result: SenlerBridgeLandingAuthorization | null, error?: string | null): {
    source: string;
    type: string;
    request_id: string;
    result: SenlerBridgeLandingAuthorization | null;
    error: string | null;
};
export declare function parseLandingAuthorizationResult(value: unknown): {
    request_id: string;
    result: null;
    error: string;
} | {
    request_id: string;
    result: SenlerBridgeLandingAuthorization;
    error: null;
} | null;
