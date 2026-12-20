import { type SenlerBridgeLandingAuthorization } from './landing-authorization.js';
import { type SenlerBridgeVariablePickerRequest, type SenlerBridgeVariableSelection } from './variable-picker.js';
import { SENLER_BRIDGE_BOOTSTRAP_CONTEXT_VERSION, type SenlerBridgeAutomationStepConfiguratorResult, type SenlerBridgeFunnelConfiguratorResult, type SenlerBridgeLandingConfiguratorResult, type SenlerBridgeBootstrapMode, type SenlerBridgeContext, type SenlerBridgeElementActionRequest, type SenlerBridgeElementActionResult, type SenlerBridgeLanguage, type SenlerBridgeToolConfiguratorResult, type SenlerBridgeUiContext } from './protocol.js';
export declare class SenlerBridgeValidationError extends Error {
    constructor(message: string);
}
export interface SenlerBridgeBootstrapContext {
    context_version: typeof SENLER_BRIDGE_BOOTSTRAP_CONTEXT_VERSION | null;
    mode: SenlerBridgeBootstrapMode | null;
    ui: SenlerBridgeUiContext;
}
export interface SenlerBridgeClientOptions {
    parentOrigin: string;
    clientWindow?: Window;
    syncDocument?: boolean;
    connectTimeoutMs?: number;
    variablePickerTimeoutMs?: number;
}
export interface SenlerBridgeClient {
    onLandingConfiguratorSubmit(handler: () => SenlerBridgeLandingConfiguratorResult | Promise<SenlerBridgeLandingConfiguratorResult>): () => void;
    /** Obtain a short-lived visitor proof to send to this app's own backend. */
    getLandingAuthorization(): Promise<SenlerBridgeLandingAuthorization>;
    /** Opens the host picker. Cancellation resolves to null; values are never returned. */
    pickVariable(request: SenlerBridgeVariablePickerRequest): Promise<SenlerBridgeVariableSelection | null>;
    /** Resolves when the host accepts the limit; browser layout may update later. */
    setFrameMaxWidth(maxWidth: number | null): Promise<void>;
    onFunnelConfiguratorSubmit(handler: () => SenlerBridgeFunnelConfiguratorResult | Promise<SenlerBridgeFunnelConfiguratorResult>): () => void;
    connect(): Promise<SenlerBridgeContext>;
    getContext(): SenlerBridgeContext | null;
    onContextChange(listener: (context: SenlerBridgeContext) => void): () => void;
    onToolConfiguratorSubmit(handler: () => SenlerBridgeToolConfiguratorResult | Promise<SenlerBridgeToolConfiguratorResult>): () => void;
    onAutomationStepConfiguratorSubmit(handler: () => SenlerBridgeAutomationStepConfiguratorResult | Promise<SenlerBridgeAutomationStepConfiguratorResult>): () => void;
    onElementAction(handler: (request: SenlerBridgeElementActionRequest) => SenlerBridgeElementActionResult | Promise<SenlerBridgeElementActionResult>): () => void;
    onElementHighlightClear(handler: () => void): () => void;
    destroy(): void;
}
export declare function normalizeSenlerBridgeLanguage(language: string): SenlerBridgeLanguage;
export declare function resolveSenlerBridgeBootstrapUi(search: string, fallbackLanguage: string, prefersDark: boolean): SenlerBridgeUiContext;
export declare function resolveSenlerBridgeBootstrapContext(search: string, fallbackLanguage: string, prefersDark: boolean): SenlerBridgeBootstrapContext;
export declare function applySenlerBridgeUiContext(ui: SenlerBridgeUiContext, root?: HTMLElement): void;
export declare function createSenlerBridgeClient(options: SenlerBridgeClientOptions): SenlerBridgeClient;
