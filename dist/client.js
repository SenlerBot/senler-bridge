import { landingAuthorizationRequest, parseLandingAuthorizationResult } from './landing-authorization.js';
import { createVariablePickerRequest, createVariablePickerCancel, parseVariablePickerRequest, parseVariablePickerResult, variableSelectionMatches, SenlerBridgeVariablePickerError, SENLER_BRIDGE_VARIABLE_PICKER_TIMEOUT_MS, } from './variable-picker.js';
import { createFrameMaxWidthRequest, isSenlerBridgeFrameMaxWidth, parseFrameMaxWidthResult, SenlerBridgeFrameWidthError, } from './frame-width.js';
import { createElementActionResultMessage, createErrorResponseMessage, createReadyMessage, createSenlerBridgeFrameSizeMessage, createSuccessResponseMessage, isSenlerBridgeClearElementHighlightMessage, parseSenlerBridgeElementActionMessage, parseSenlerBridgeElementActionResult, parseSenlerBridgeInitMessage, parseSenlerBridgeAutomationStepConfiguratorResult, parseSenlerBridgeFunnelConfiguratorResult, parseSenlerBridgeLandingConfiguratorResult, parseSenlerBridgeRequestMessage, parseSenlerBridgeToolConfiguratorResult, parseSenlerBridgeUiMessage, SENLER_BRIDGE_BOOTSTRAP_CONTEXT_VERSION, SENLER_BRIDGE_BOOTSTRAP_MODE, SENLER_BRIDGE_REQUEST, } from './protocol.js';
export class SenlerBridgeValidationError extends Error {
    constructor(message) {
        super(message);
        this.name = 'SenlerBridgeValidationError';
    }
}
function normalizeOrigin(origin) {
    const normalized = new URL(origin).origin;
    if (normalized === 'null')
        throw new Error('Senler Bridge parentOrigin is invalid');
    return normalized;
}
function toErrorMessage(error) {
    return error instanceof Error && error.message.trim()
        ? error.message.trim()
        : 'Unable to save tool settings';
}
const DEFAULT_CONNECT_TIMEOUT_MS = 20000;
export function normalizeSenlerBridgeLanguage(language) {
    return language.toLowerCase().startsWith('en') ? 'en' : 'ru';
}
export function resolveSenlerBridgeBootstrapUi(search, fallbackLanguage, prefersDark) {
    const params = new URLSearchParams(search);
    const theme = params.get('senler_theme');
    const language = params.get('senler_language');
    return {
        language: language === 'ru' || language === 'en'
            ? language
            : normalizeSenlerBridgeLanguage(fallbackLanguage),
        theme: theme === 'light' || theme === 'dark'
            ? theme
            : prefersDark
                ? 'dark'
                : 'light',
    };
}
export function resolveSenlerBridgeBootstrapContext(search, fallbackLanguage, prefersDark) {
    const params = new URLSearchParams(search);
    const rawMode = params.get('senler_mode');
    const modes = Object.values(SENLER_BRIDGE_BOOTSTRAP_MODE);
    return {
        context_version: params.get('senler_context_version') ===
            SENLER_BRIDGE_BOOTSTRAP_CONTEXT_VERSION
            ? SENLER_BRIDGE_BOOTSTRAP_CONTEXT_VERSION
            : null,
        mode: rawMode && modes.some((mode) => mode === rawMode)
            ? rawMode
            : null,
        ui: resolveSenlerBridgeBootstrapUi(search, fallbackLanguage, prefersDark),
    };
}
export function applySenlerBridgeUiContext(ui, root = document.documentElement) {
    root.lang = ui.language;
    root.classList.toggle('dark', ui.theme === 'dark');
    root.style.colorScheme = ui.theme;
}
export function createSenlerBridgeClient(options) {
    const clientWindow = (options.clientWindow ?? window);
    const parentOrigin = normalizeOrigin(options.parentOrigin);
    const syncDocument = options.syncDocument !== false;
    const connectTimeoutMs = options.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS;
    if (!Number.isFinite(connectTimeoutMs) || connectTimeoutMs <= 0) {
        throw new Error('Senler Bridge connectTimeoutMs must be positive');
    }
    const variablePickerTimeoutMs = options.variablePickerTimeoutMs ?? SENLER_BRIDGE_VARIABLE_PICKER_TIMEOUT_MS;
    if (!Number.isFinite(variablePickerTimeoutMs) || variablePickerTimeoutMs <= 0 || variablePickerTimeoutMs > SENLER_BRIDGE_VARIABLE_PICKER_TIMEOUT_MS) {
        throw new Error('Senler Bridge variablePickerTimeoutMs must be positive and at most five minutes');
    }
    let context = null;
    let destroyed = false;
    let submitHandler = null;
    let funnelSubmitHandler = null;
    let landingSubmitHandler = null;
    let automationStepSubmitHandler = null;
    let elementActionHandler = null;
    const elementHighlightClearListeners = new Set();
    const contextListeners = new Set();
    const connectResolvers = new Set();
    const postToParent = (message) => {
        if (destroyed || clientWindow.parent === clientWindow)
            return;
        clientWindow.parent.postMessage(message, parentOrigin);
    };
    let pendingLanding = null;
    let landingAuthorizationSequence = 0;
    let frameResizeObserver = null;
    let frameMutationObserver = null;
    let frameAnimationId = null;
    let frameTimeoutId = null;
    let lastFrameHeight = null;
    let frameSizeSyncActive = false;
    let widthRequestSequence = 0;
    let pickerSequence = 0;
    let pendingPicker = null;
    const pendingWidths = new Map();
    const publishFrameSize = () => {
        frameAnimationId = null;
        frameTimeoutId = null;
        const document = clientWindow.document;
        const root = document?.documentElement;
        if (!root)
            return;
        const body = document.body;
        const measuredElement = body ?? root;
        const height = Math.ceil(Math.max(measuredElement.scrollHeight, measuredElement.offsetHeight, measuredElement.getBoundingClientRect().height));
        if (height < 1 || height === lastFrameHeight)
            return;
        lastFrameHeight = height;
        postToParent(createSenlerBridgeFrameSizeMessage(height));
    };
    const scheduleFrameSize = () => {
        if (destroyed || frameAnimationId !== null || frameTimeoutId !== null) {
            return;
        }
        if (typeof clientWindow.requestAnimationFrame === 'function') {
            frameAnimationId = clientWindow.requestAnimationFrame(publishFrameSize);
            return;
        }
        frameTimeoutId = clientWindow.setTimeout(publishFrameSize, 0);
    };
    const stopFrameSizeSync = () => {
        if (!frameSizeSyncActive)
            return;
        frameSizeSyncActive = false;
        lastFrameHeight = null;
        frameResizeObserver?.disconnect();
        frameMutationObserver?.disconnect();
        frameResizeObserver = null;
        frameMutationObserver = null;
        if (frameAnimationId !== null) {
            clientWindow.cancelAnimationFrame(frameAnimationId);
            frameAnimationId = null;
        }
        if (frameTimeoutId !== null) {
            clientWindow.clearTimeout(frameTimeoutId);
            frameTimeoutId = null;
        }
        clientWindow.removeEventListener('load', scheduleFrameSize);
        clientWindow.removeEventListener('resize', scheduleFrameSize);
    };
    const startFrameSizeSync = () => {
        if (frameSizeSyncActive || !clientWindow.document?.documentElement)
            return;
        frameSizeSyncActive = true;
        const root = clientWindow.document.documentElement;
        const body = clientWindow.document.body;
        if (typeof clientWindow.ResizeObserver === 'function') {
            const observer = new clientWindow.ResizeObserver(scheduleFrameSize);
            frameResizeObserver = observer;
            observer.observe(root);
            if (body)
                observer.observe(body);
        }
        if (typeof clientWindow.MutationObserver === 'function') {
            const observer = new clientWindow.MutationObserver(scheduleFrameSize);
            frameMutationObserver = observer;
            observer.observe(root, {
                attributes: true,
                childList: true,
                subtree: true,
            });
        }
        clientWindow.addEventListener('load', scheduleFrameSize);
        clientWindow.addEventListener('resize', scheduleFrameSize);
        scheduleFrameSize();
    };
    const publishContext = (nextContext) => {
        context = nextContext;
        if (syncDocument)
            applySenlerBridgeUiContext(nextContext.ui);
        if (nextContext.frame_size_sync === true)
            startFrameSizeSync();
        else
            stopFrameSizeSync();
        for (const listener of contextListeners)
            listener(nextContext);
        for (const resolver of connectResolvers) {
            clientWindow.clearTimeout(resolver.timeoutId);
            resolver.resolve(nextContext);
        }
        connectResolvers.clear();
    };
    const handleMessage = (event) => {
        if (destroyed ||
            event.origin !== parentOrigin ||
            event.source !== clientWindow.parent) {
            return;
        }
        const landingResult = parseLandingAuthorizationResult(event.data);
        if (landingResult) {
            if (!pendingLanding || pendingLanding.id !== landingResult.request_id)
                return;
            const pending = pendingLanding;
            pendingLanding = null;
            clientWindow.clearTimeout(pending.timeoutId);
            if (landingResult.result)
                pending.resolve(landingResult.result);
            else
                pending.reject(new Error(landingResult.error ?? 'authorization_failed'));
            return;
        }
        const pickerResult = parseVariablePickerResult(event.data);
        if (pickerResult) {
            const pending = pendingPicker;
            if (!pending || pending.id !== pickerResult.request_id)
                return;
            pendingPicker = null;
            clientWindow.clearTimeout(pending.timeoutId);
            if (pickerResult.error || (pickerResult.selection && !variableSelectionMatches(pending.request, pickerResult.selection))) {
                pending.reject(new SenlerBridgeVariablePickerError(pickerResult.error === 'unsupported' ? 'unsupported' : pickerResult.error === 'busy' ? 'busy' : 'remote_error'));
            }
            else
                pending.resolve(pickerResult.selection);
            return;
        }
        const initMessage = parseSenlerBridgeInitMessage(event.data);
        const widthResult = parseFrameMaxWidthResult(event.data);
        if (widthResult) {
            const pending = pendingWidths.get(widthResult.request_id);
            if (pending) {
                pendingWidths.delete(widthResult.request_id);
                clientWindow.clearTimeout(pending.timeoutId);
                if (widthResult.error === null) {
                    pending.resolve();
                }
                else
                    pending.reject(new SenlerBridgeFrameWidthError(widthResult.error === 'unsupported' ? 'unsupported' : 'remote_error'));
            }
            return;
        }
        if (initMessage) {
            publishContext(initMessage.context);
            return;
        }
        const uiMessage = parseSenlerBridgeUiMessage(event.data);
        if (uiMessage && context) {
            publishContext({ ...context, ui: uiMessage.ui });
            return;
        }
        if (isSenlerBridgeClearElementHighlightMessage(event.data)) {
            for (const listener of elementHighlightClearListeners)
                listener();
            return;
        }
        const elementActionMessage = parseSenlerBridgeElementActionMessage(event.data);
        if (elementActionMessage) {
            if (!elementActionHandler) {
                postToParent(createElementActionResultMessage(elementActionMessage.request_id, {
                    status: 'blocked',
                    error_code: 'handler_unavailable',
                    error_message: 'The application cannot act on interface elements',
                }));
                return;
            }
            void Promise.resolve()
                .then(() => elementActionHandler?.(elementActionMessage.request))
                .then((rawResult) => {
                const result = parseSenlerBridgeElementActionResult(rawResult);
                postToParent(createElementActionResultMessage(elementActionMessage.request_id, result ?? {
                    status: 'failed',
                    error_code: 'invalid_result',
                    error_message: 'The application returned an invalid element action result',
                }));
            })
                .catch((error) => {
                postToParent(createElementActionResultMessage(elementActionMessage.request_id, {
                    status: 'failed',
                    error_code: 'execution_failed',
                    error_message: toErrorMessage(error),
                }));
            });
            return;
        }
        const requestMessage = parseSenlerBridgeRequestMessage(event.data);
        if (!requestMessage)
            return;
        const activeSubmitHandler = requestMessage.method === SENLER_BRIDGE_REQUEST.landingConfiguratorSubmit
            ? landingSubmitHandler
            : requestMessage.method === SENLER_BRIDGE_REQUEST.funnelConfiguratorSubmit
                ? funnelSubmitHandler
                : requestMessage.method === SENLER_BRIDGE_REQUEST.automationStepConfiguratorSubmit
                    ? automationStepSubmitHandler
                    : submitHandler;
        if (!activeSubmitHandler) {
            postToParent(createErrorResponseMessage(requestMessage.request_id, context?.ui.language === 'ru'
                ? 'Приложение ещё не готово сохранить настройки'
                : 'The application is not ready to save settings yet'));
            return;
        }
        void Promise.resolve()
            .then(() => activeSubmitHandler())
            .then((rawResult) => {
            const result = requestMessage.method === SENLER_BRIDGE_REQUEST.landingConfiguratorSubmit
                ? parseSenlerBridgeLandingConfiguratorResult(rawResult)
                : requestMessage.method === SENLER_BRIDGE_REQUEST.funnelConfiguratorSubmit
                    ? parseSenlerBridgeFunnelConfiguratorResult(rawResult)
                    : requestMessage.method === SENLER_BRIDGE_REQUEST.automationStepConfiguratorSubmit
                        ? parseSenlerBridgeAutomationStepConfiguratorResult(rawResult)
                        : parseSenlerBridgeToolConfiguratorResult(rawResult);
            if (!result) {
                throw new Error(context?.ui.language === 'ru'
                    ? 'Приложение вернуло некорректные настройки'
                    : 'The application returned invalid settings');
            }
            postToParent(createSuccessResponseMessage(requestMessage.request_id, result));
        })
            .catch((error) => {
            postToParent(createErrorResponseMessage(requestMessage.request_id, toErrorMessage(error), error instanceof SenlerBridgeValidationError ? 'validation_error' : undefined));
        });
    };
    clientWindow.addEventListener('message', handleMessage);
    return {
        getLandingAuthorization() {
            if (destroyed || context?.launch.type !== 'landing_block')
                return Promise.reject(new Error('unsupported'));
            if (pendingLanding)
                return Promise.reject(new Error('busy'));
            const id = `landing-${Date.now()}-${++landingAuthorizationSequence}`;
            return new Promise((resolve, reject) => {
                pendingLanding = { id, resolve, reject,
                    timeoutId: clientWindow.setTimeout(() => { pendingLanding = null; reject(new Error('request_timeout')); }, 20000) };
                postToParent(landingAuthorizationRequest(id));
            });
        },
        pickVariable(request) {
            if (destroyed)
                return Promise.reject(new SenlerBridgeVariablePickerError('destroyed'));
            if (!context)
                return Promise.reject(new SenlerBridgeVariablePickerError('not_connected'));
            if (context.variable_picker !== true)
                return Promise.reject(new SenlerBridgeVariablePickerError('unsupported'));
            const parsed = parseVariablePickerRequest(request);
            if (!parsed)
                return Promise.reject(new SenlerBridgeVariablePickerError('invalid_request'));
            if (pendingPicker)
                return Promise.reject(new SenlerBridgeVariablePickerError('busy'));
            const id = `variable-${Date.now()}-${++pickerSequence}`;
            return new Promise((resolve, reject) => {
                pendingPicker = {
                    id, request: parsed, resolve, reject,
                    timeoutId: clientWindow.setTimeout(() => {
                        pendingPicker = null;
                        postToParent(createVariablePickerCancel(id));
                        reject(new SenlerBridgeVariablePickerError('request_timeout'));
                    }, variablePickerTimeoutMs),
                };
                postToParent(createVariablePickerRequest(id, parsed));
            });
        },
        setFrameMaxWidth(maxWidth) {
            if (destroyed)
                return Promise.reject(new SenlerBridgeFrameWidthError('destroyed'));
            if (!isSenlerBridgeFrameMaxWidth(maxWidth))
                return Promise.reject(new SenlerBridgeFrameWidthError('invalid_width'));
            if (!context)
                return Promise.reject(new SenlerBridgeFrameWidthError('not_connected'));
            if (context.frame_max_width !== true)
                return Promise.reject(new SenlerBridgeFrameWidthError('unsupported'));
            const requestId = `width-${Date.now()}-${++widthRequestSequence}`;
            return new Promise((resolve, reject) => {
                pendingWidths.set(requestId, {
                    resolve, reject,
                    timeoutId: clientWindow.setTimeout(() => {
                        pendingWidths.delete(requestId);
                        reject(new SenlerBridgeFrameWidthError('request_timeout'));
                    }, connectTimeoutMs),
                });
                postToParent(createFrameMaxWidthRequest(requestId, maxWidth));
            });
        },
        connect() {
            if (destroyed) {
                return Promise.reject(new Error('Senler Bridge client is destroyed'));
            }
            if (context) {
                postToParent(createReadyMessage());
                return Promise.resolve(context);
            }
            const promise = new Promise((resolve, reject) => {
                const resolver = {
                    resolve,
                    reject,
                    timeoutId: clientWindow.setTimeout(() => {
                        connectResolvers.delete(resolver);
                        reject(new Error('Senler Bridge connection timed out'));
                    }, connectTimeoutMs),
                };
                connectResolvers.add(resolver);
            });
            postToParent(createReadyMessage());
            return promise;
        },
        getContext() {
            return context;
        },
        onContextChange(listener) {
            contextListeners.add(listener);
            if (context)
                listener(context);
            return () => contextListeners.delete(listener);
        },
        onToolConfiguratorSubmit(handler) {
            submitHandler = handler;
            return () => {
                if (submitHandler === handler)
                    submitHandler = null;
            };
        },
        onFunnelConfiguratorSubmit(handler) {
            funnelSubmitHandler = handler;
            return () => { if (funnelSubmitHandler === handler)
                funnelSubmitHandler = null; };
        },
        onLandingConfiguratorSubmit(handler) {
            landingSubmitHandler = handler;
            return () => { if (landingSubmitHandler === handler)
                landingSubmitHandler = null; };
        },
        onAutomationStepConfiguratorSubmit(handler) {
            automationStepSubmitHandler = handler;
            return () => {
                if (automationStepSubmitHandler === handler)
                    automationStepSubmitHandler = null;
            };
        },
        onElementAction(handler) {
            elementActionHandler = handler;
            return () => {
                if (elementActionHandler === handler)
                    elementActionHandler = null;
            };
        },
        onElementHighlightClear(handler) {
            elementHighlightClearListeners.add(handler);
            return () => elementHighlightClearListeners.delete(handler);
        },
        destroy() {
            if (destroyed)
                return;
            if (pendingLanding) {
                clientWindow.clearTimeout(pendingLanding.timeoutId);
                pendingLanding.reject(new Error('destroyed'));
                pendingLanding = null;
            }
            if (pendingPicker) {
                const pending = pendingPicker;
                pendingPicker = null;
                clientWindow.clearTimeout(pending.timeoutId);
                postToParent(createVariablePickerCancel(pending.id));
                pending.reject(new SenlerBridgeVariablePickerError('destroyed'));
            }
            destroyed = true;
            stopFrameSizeSync();
            for (const pending of pendingWidths.values()) {
                clientWindow.clearTimeout(pending.timeoutId);
                pending.reject(new SenlerBridgeFrameWidthError('destroyed'));
            }
            pendingWidths.clear();
            clientWindow.removeEventListener('message', handleMessage);
            contextListeners.clear();
            elementHighlightClearListeners.clear();
            submitHandler = null;
            automationStepSubmitHandler = null;
            funnelSubmitHandler = null;
            landingSubmitHandler = null;
            elementActionHandler = null;
            for (const resolver of connectResolvers) {
                clientWindow.clearTimeout(resolver.timeoutId);
                resolver.reject(new Error('Senler Bridge client is destroyed'));
            }
            connectResolvers.clear();
        },
    };
}
