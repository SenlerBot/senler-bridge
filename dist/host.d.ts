import { type SenlerBridgeLandingAuthorization } from './landing-authorization.js';
import { type SenlerBridgeVariablePickerRequest, type SenlerBridgeVariableSelection } from './variable-picker.js';
import { type SenlerBridgeContext, type SenlerBridgeElementActionRequest, type SenlerBridgeElementActionResult, type SenlerBridgeAutomationStepConfiguratorResult, type SenlerBridgeFunnelConfiguratorResult, type SenlerBridgeLandingConfiguratorResult, type SenlerBridgeToolConfiguratorResult, type SenlerBridgeUiContext } from './protocol.js';
export interface SenlerBridgeHostOptions {
    onReady?: () => void;
    onLandingAuthorization?: () => Promise<SenlerBridgeLandingAuthorization>;
    targetOrigin: string;
    getTargetWindow: () => Window | null;
    context: SenlerBridgeContext;
    hostWindow?: Window;
    requestTimeoutMs?: number;
    onFrameSizeChange?: (height: number) => void;
    onFrameMaxWidthChange?: (maxWidth: number | null) => void;
    onVariablePick?: (request: SenlerBridgeVariablePickerRequest, signal: AbortSignal) => Promise<SenlerBridgeVariableSelection | null>;
}
export interface SenlerBridgeHost {
    notifyFrameLoaded(): void;
    setContext(context: SenlerBridgeContext): void;
    setUi(ui: SenlerBridgeUiContext): void;
    requestToolConfiguratorSubmit(): Promise<SenlerBridgeToolConfiguratorResult>;
    requestAutomationStepConfiguratorSubmit(): Promise<SenlerBridgeAutomationStepConfiguratorResult>;
    requestFunnelConfiguratorSubmit(): Promise<SenlerBridgeFunnelConfiguratorResult>;
    requestLandingConfiguratorSubmit(): Promise<SenlerBridgeLandingConfiguratorResult>;
    requestElementAction(request: SenlerBridgeElementActionRequest): Promise<SenlerBridgeElementActionResult>;
    clearElementHighlight(): void;
    destroy(): void;
}
export type SenlerBridgeHostErrorCode = 'destroyed' | 'invalid_context' | 'invalid_launch' | 'frame_unavailable' | 'request_timeout' | 'validation_error' | 'remote_error';
export declare class SenlerBridgeHostError extends Error {
    readonly code: SenlerBridgeHostErrorCode;
    constructor(code: SenlerBridgeHostErrorCode, message: string);
}
export declare function createSenlerBridgeHost(options: SenlerBridgeHostOptions): SenlerBridgeHost;
