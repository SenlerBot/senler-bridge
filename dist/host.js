import { parseLandingAuthorizationRequest, landingAuthorizationResult } from './landing-authorization.js';
import { createFrameMaxWidthResult, parseFrameMaxWidthRequest } from './frame-width.js';
import { createVariablePickerResult, parseVariablePickerCancel, parseVariablePickerRequestMessage, parseVariableSelection, variableSelectionMatches, SENLER_BRIDGE_VARIABLE_PICKER_TIMEOUT_MS, } from './variable-picker.js';
import { createClearElementHighlightMessage, createElementActionMessage, createInitMessage, createSubmitRequestMessage, createUiMessage, SENLER_BRIDGE_REQUEST, isSenlerBridgeReadyMessage, parseSenlerBridgeContext, parseSenlerBridgeElementActionRequest, parseSenlerBridgeElementActionResultMessage, parseSenlerBridgeFrameSizeMessage, parseSenlerBridgeResponseMessage, parseSenlerBridgeUiContext, } from './protocol.js';
const DEFAULT_REQUEST_TIMEOUT_MS = 20000;
export class SenlerBridgeHostError extends Error {
    constructor(code, message) {
        super(message);
        this.code = code;
        this.name = 'SenlerBridgeHostError';
    }
}
function normalizeOrigin(origin) {
    const normalized = new URL(origin).origin;
    if (normalized === 'null')
        throw new Error('Senler Bridge targetOrigin is invalid');
    return normalized;
}
function createRequestId(hostWindow) {
    if (typeof hostWindow.crypto?.randomUUID === 'function') {
        return hostWindow.crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
export function createSenlerBridgeHost(options) {
    const hostWindow = options.hostWindow ?? window;
    const targetOrigin = normalizeOrigin(options.targetOrigin);
    const requestTimeoutMs = options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
    const initialContext = parseSenlerBridgeContext(options.context);
    if (!initialContext) {
        throw new SenlerBridgeHostError('invalid_context', 'Senler Bridge context is invalid');
    }
    let context = initialContext;
    let landingAuthorizationPending = false;
    let connected = false;
    let destroyed = false;
    const pendingRequests = new Map();
    const pendingElementActions = new Map();
    let activePicker = null;
    const postToFrame = (message) => {
        if (destroyed)
            return false;
        const targetWindow = options.getTargetWindow();
        if (!targetWindow)
            return false;
        targetWindow.postMessage(message, targetOrigin);
        return true;
    };
    const sendInit = () => postToFrame(createInitMessage(context));
    const cancelPicker = () => {
        if (!activePicker)
            return;
        const pending = activePicker;
        activePicker = null;
        hostWindow.clearTimeout(pending.timeoutId);
        pending.controller.abort();
        postToFrame(createVariablePickerResult(pending.id, null));
    };
    const handleMessage = (event) => {
        if (destroyed ||
            event.origin !== targetOrigin ||
            event.source !== options.getTargetWindow()) {
            return;
        }
        if (isSenlerBridgeReadyMessage(event.data)) {
            connected = true;
            options.onReady?.();
            sendInit();
            return;
        }
        const landingAuthorization = parseLandingAuthorizationRequest(event.data);
        if (landingAuthorization) {
            if (!connected || context.launch.type !== 'landing_block' || !options.onLandingAuthorization) {
                postToFrame(landingAuthorizationResult(landingAuthorization, null, 'unsupported'));
                return;
            }
            if (landingAuthorizationPending) {
                postToFrame(landingAuthorizationResult(landingAuthorization, null, 'busy'));
                return;
            }
            landingAuthorizationPending = true;
            Promise.resolve().then(() => options.onLandingAuthorization()).then((result) => postToFrame(landingAuthorizationResult(landingAuthorization, result)), () => postToFrame(landingAuthorizationResult(landingAuthorization, null, 'authorization_failed'))).finally(() => { landingAuthorizationPending = false; });
            return;
        }
        const pickerCancel = parseVariablePickerCancel(event.data);
        if (pickerCancel) {
            if (activePicker?.id === pickerCancel)
                cancelPicker();
            return;
        }
        const picker = parseVariablePickerRequestMessage(event.data);
        if (picker) {
            if (!connected || context.variable_picker !== true || !options.onVariablePick || context.launch.type !== 'automation_step_configurator') {
                postToFrame(createVariablePickerResult(picker.request_id, null, 'unsupported'));
                return;
            }
            if (activePicker) {
                if (activePicker.id !== picker.request_id)
                    postToFrame(createVariablePickerResult(picker.request_id, null, 'busy'));
                return;
            }
            const controller = new AbortController();
            activePicker = { id: picker.request_id, controller, timeoutId: hostWindow.setTimeout(cancelPicker, SENLER_BRIDGE_VARIABLE_PICKER_TIMEOUT_MS) };
            void Promise.resolve().then(() => {
                if (controller.signal.aborted)
                    return null;
                return options.onVariablePick?.(picker.request, controller.signal);
            }).then(raw => {
                if (activePicker?.controller !== controller)
                    return;
                const selection = raw === null ? null : parseVariableSelection(raw);
                const invalid = raw !== null && (!selection || !variableSelectionMatches(picker.request, selection));
                hostWindow.clearTimeout(activePicker.timeoutId);
                activePicker = null;
                postToFrame(createVariablePickerResult(picker.request_id, invalid ? null : selection, invalid ? 'remote_error' : null));
            }).catch(() => {
                if (activePicker?.controller !== controller)
                    return;
                hostWindow.clearTimeout(activePicker.timeoutId);
                activePicker = null;
                postToFrame(createVariablePickerResult(picker.request_id, null, 'remote_error'));
            });
            return;
        }
        const frameSize = parseSenlerBridgeFrameSizeMessage(event.data);
        const frameWidth = parseFrameMaxWidthRequest(event.data);
        if (frameWidth) {
            if (!connected || context.frame_max_width !== true || !options.onFrameMaxWidthChange) {
                postToFrame(createFrameMaxWidthResult(frameWidth.request_id, 'unsupported'));
                return;
            }
            try {
                options.onFrameMaxWidthChange(frameWidth.max_width);
                postToFrame(createFrameMaxWidthResult(frameWidth.request_id));
            }
            catch {
                postToFrame(createFrameMaxWidthResult(frameWidth.request_id, 'remote_error'));
            }
            return;
        }
        if (frameSize) {
            options.onFrameSizeChange?.(frameSize.height);
            return;
        }
        const elementActionResult = parseSenlerBridgeElementActionResultMessage(event.data);
        if (elementActionResult) {
            const pending = pendingElementActions.get(elementActionResult.request_id);
            if (!pending)
                return;
            hostWindow.clearTimeout(pending.timeoutId);
            pendingElementActions.delete(elementActionResult.request_id);
            pending.resolve(elementActionResult.result);
            return;
        }
        const response = parseSenlerBridgeResponseMessage(event.data);
        if (!response)
            return;
        const pending = pendingRequests.get(response.request_id);
        if (!pending)
            return;
        hostWindow.clearTimeout(pending.timeoutId);
        pendingRequests.delete(response.request_id);
        if (response.ok)
            pending.resolve(response.result);
        else
            pending.reject(new SenlerBridgeHostError(response.error_code ?? 'remote_error', response.error));
    };
    hostWindow.addEventListener('message', handleMessage);
    const requestSubmit = (method) => {
        if (destroyed) {
            return Promise.reject(new SenlerBridgeHostError('destroyed', 'Senler Bridge host is destroyed'));
        }
        const requestId = createRequestId(hostWindow);
        return new Promise((resolve, reject) => {
            const timeoutId = hostWindow.setTimeout(() => {
                pendingRequests.delete(requestId);
                reject(new SenlerBridgeHostError('request_timeout', 'The embedded application did not respond in time'));
            }, requestTimeoutMs);
            pendingRequests.set(requestId, { resolve, reject, timeoutId });
            if (!postToFrame(createSubmitRequestMessage(requestId, method))) {
                hostWindow.clearTimeout(timeoutId);
                pendingRequests.delete(requestId);
                reject(new SenlerBridgeHostError('frame_unavailable', 'The embedded application is unavailable'));
            }
        });
    };
    return {
        notifyFrameLoaded() {
            cancelPicker();
            connected = true;
            sendInit();
        },
        setContext(nextContext) {
            const parsedContext = parseSenlerBridgeContext(nextContext);
            if (!parsedContext) {
                throw new SenlerBridgeHostError('invalid_context', 'Senler Bridge context is invalid');
            }
            if (context.launch.type !== parsedContext.launch.type || ('project_id' in context.launch ? context.launch.project_id : context.launch.landing_public_id) !== ('project_id' in parsedContext.launch ? parsedContext.launch.project_id : parsedContext.launch.landing_public_id) ||
                (context.launch.type === 'automation_step_configurator' && parsedContext.launch.type === 'automation_step_configurator' &&
                    (context.launch.node_id !== parsedContext.launch.node_id || context.launch.automation_id !== parsedContext.launch.automation_id)) ||
                parsedContext.variable_picker !== true)
                cancelPicker();
            context = parsedContext;
            if (connected)
                sendInit();
        },
        setUi(ui) {
            const parsedUi = parseSenlerBridgeUiContext(ui);
            if (!parsedUi) {
                throw new SenlerBridgeHostError('invalid_context', 'Senler Bridge UI context is invalid');
            }
            context = { ...context, ui: parsedUi };
            if (connected)
                postToFrame(createUiMessage(parsedUi));
        },
        requestToolConfiguratorSubmit() {
            if (context.launch.type !== 'tool_configurator') {
                return Promise.reject(new SenlerBridgeHostError('invalid_launch', 'Tool configurator is unavailable for this iframe'));
            }
            return requestSubmit(SENLER_BRIDGE_REQUEST.toolConfiguratorSubmit).then((result) => {
                if ('kind' in result) {
                    throw new SenlerBridgeHostError('remote_error', 'Embedded application returned an automation step result');
                }
                return result;
            });
        },
        requestAutomationStepConfiguratorSubmit() {
            if (context.launch.type !== 'automation_step_configurator') {
                return Promise.reject(new SenlerBridgeHostError('invalid_launch', 'Automation step configurator is unavailable for this iframe'));
            }
            return requestSubmit(SENLER_BRIDGE_REQUEST.automationStepConfiguratorSubmit).then((result) => {
                if (!('kind' in result) || result.kind !== 'automation_step_configurator') {
                    throw new SenlerBridgeHostError('remote_error', 'Embedded application returned a tool configuration result');
                }
                return result;
            });
        },
        requestFunnelConfiguratorSubmit() {
            if (context.launch.type !== 'funnel_configurator')
                return Promise.reject(new SenlerBridgeHostError('invalid_launch', 'Funnel configurator is unavailable for this iframe'));
            return requestSubmit(SENLER_BRIDGE_REQUEST.funnelConfiguratorSubmit).then((result) => {
                if (!('kind' in result) || result.kind !== 'funnel_configurator')
                    throw new SenlerBridgeHostError('remote_error', 'Embedded application returned a different configuration kind');
                return result;
            });
        },
        requestLandingConfiguratorSubmit() {
            if (context.launch.type !== 'landing_configurator')
                return Promise.reject(new SenlerBridgeHostError('invalid_launch', 'Landing configurator is unavailable for this iframe'));
            return requestSubmit(SENLER_BRIDGE_REQUEST.landingConfiguratorSubmit).then((result) => {
                if (!('kind' in result) || result.kind !== 'landing_configurator')
                    throw new SenlerBridgeHostError('remote_error', 'Embedded application returned a different configuration kind');
                return result;
            });
        },
        requestElementAction(request) {
            if (destroyed) {
                return Promise.reject(new SenlerBridgeHostError('destroyed', 'Senler Bridge host is destroyed'));
            }
            const parsedRequest = parseSenlerBridgeElementActionRequest(request);
            if (!parsedRequest) {
                return Promise.reject(new SenlerBridgeHostError('invalid_context', 'Senler Bridge element action is invalid'));
            }
            const requestId = createRequestId(hostWindow);
            return new Promise((resolve, reject) => {
                const timeoutId = hostWindow.setTimeout(() => {
                    pendingElementActions.delete(requestId);
                    reject(new SenlerBridgeHostError('request_timeout', 'The embedded application did not respond in time'));
                }, requestTimeoutMs);
                pendingElementActions.set(requestId, { resolve, reject, timeoutId });
                if (!postToFrame(createElementActionMessage(requestId, parsedRequest))) {
                    hostWindow.clearTimeout(timeoutId);
                    pendingElementActions.delete(requestId);
                    reject(new SenlerBridgeHostError('frame_unavailable', 'The embedded application is unavailable'));
                }
            });
        },
        clearElementHighlight() {
            postToFrame(createClearElementHighlightMessage());
        },
        destroy() {
            if (destroyed)
                return;
            cancelPicker();
            destroyed = true;
            hostWindow.removeEventListener('message', handleMessage);
            for (const pending of pendingRequests.values()) {
                hostWindow.clearTimeout(pending.timeoutId);
                pending.reject(new SenlerBridgeHostError('destroyed', 'Senler Bridge host is destroyed'));
            }
            pendingRequests.clear();
            for (const pending of pendingElementActions.values()) {
                hostWindow.clearTimeout(pending.timeoutId);
                pending.reject(new SenlerBridgeHostError('destroyed', 'Senler Bridge host is destroyed'));
            }
            pendingElementActions.clear();
        },
    };
}
