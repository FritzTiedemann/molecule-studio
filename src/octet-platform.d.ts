// Types of the Tauri stand-in (octet-platform.js) that the drawing editor imports as @tauri-apps/api/*.
export function invoke<T = any>(name: string, args?: Record<string, any>): Promise<T>;
export function getCurrentWindow(): any;
export function getCurrentWebviewWindow(): any;
export type UnlistenFn = () => void;
export type Event<T> = { payload: T };
export type EventCallback<T> = (event: Event<T>) => void;
export function listen<T = any>(name: string, handler: EventCallback<T>): Promise<UnlistenFn>;
