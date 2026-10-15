/** Monster Munch City UI — types for window.MMC (documentation; the runtime is framework-free). */
/**
 * Monster Munch City — icon set.
 * 24×24 grid, 2.2px rounded strokes in currentColor, with a soft duotone fill
 * (class "d", 22% currentColor) that gives the friendly illustrated look.
 * Class "f" = solid currentColor fill.
 */
export declare const ICONS: {
    readonly play: "<path class=\"f\" d=\"M8 5.6v12.8a1.3 1.3 0 0 0 2 1.1l10-6.4a1.3 1.3 0 0 0 0-2.2L10 4.5a1.3 1.3 0 0 0-2 1.1z\" stroke-width=\"1.4\"/>";
    readonly pause: "<rect class=\"f\" x=\"6\" y=\"4.5\" width=\"4.4\" height=\"15\" rx=\"1.6\"/><rect class=\"f\" x=\"13.6\" y=\"4.5\" width=\"4.4\" height=\"15\" rx=\"1.6\"/>";
    readonly gear: "<path class=\"d\" d=\"M21.11 10.15 L21.11 13.85 L18.83 14.26 L18.43 15.23 L19.75 17.14 L17.14 19.75 L15.23 18.43 L14.26 18.83 L13.85 21.11 L10.15 21.11 L9.74 18.83 L8.77 18.43 L6.86 19.75 L4.25 17.14 L5.57 15.23 L5.17 14.26 L2.89 13.85 L2.89 10.15 L5.17 9.74 L5.57 8.77 L4.25 6.86 L6.86 4.25 L8.77 5.57 L9.74 5.17 L10.15 2.89 L13.85 2.89 L14.26 5.17 L15.23 5.57 L17.14 4.25 L19.75 6.86 L18.43 8.77 L18.83 9.74z\"/><path d=\"M21.11 10.15 L21.11 13.85 L18.83 14.26 L18.43 15.23 L19.75 17.14 L17.14 19.75 L15.23 18.43 L14.26 18.83 L13.85 21.11 L10.15 21.11 L9.74 18.83 L8.77 18.43 L6.86 19.75 L4.25 17.14 L5.57 15.23 L5.17 14.26 L2.89 13.85 L2.89 10.15 L5.17 9.74 L5.57 8.77 L4.25 6.86 L6.86 4.25 L8.77 5.57 L9.74 5.17 L10.15 2.89 L13.85 2.89 L14.26 5.17 L15.23 5.57 L17.14 4.25 L19.75 6.86 L18.43 8.77 L18.83 9.74z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>";
    readonly book: "<path class=\"d\" d=\"M3 5.5c2.7-1 5.7-.8 9 1 3.3-1.8 6.3-2 9-1V19c-2.7-1-5.7-.8-9 1-3.3-1.8-6.3-2-9-1z\"/><path d=\"M3 5.5c2.7-1 5.7-.8 9 1 3.3-1.8 6.3-2 9-1V19c-2.7-1-5.7-.8-9 1-3.3-1.8-6.3-2-9-1zM12 6.5V20\"/>";
    readonly chart: "<rect class=\"d\" x=\"4\" y=\"12\" width=\"4\" height=\"8\" rx=\"1.2\"/><rect class=\"d\" x=\"10\" y=\"5\" width=\"4\" height=\"15\" rx=\"1.2\"/><rect class=\"d\" x=\"16\" y=\"9\" width=\"4\" height=\"11\" rx=\"1.2\"/><rect x=\"4\" y=\"12\" width=\"4\" height=\"8\" rx=\"1.2\"/><rect x=\"10\" y=\"5\" width=\"4\" height=\"15\" rx=\"1.2\"/><rect x=\"16\" y=\"9\" width=\"4\" height=\"11\" rx=\"1.2\"/>";
    readonly close: "<path d=\"M6.5 6.5l11 11M17.5 6.5l-11 11\" stroke-width=\"3\"/>";
    readonly back: "<path d=\"M19 12H5.5M11 6l-6 6 6 6\" stroke-width=\"2.6\"/>";
    readonly 'arrow-left': "<path d=\"M14.5 5.5L8 12l6.5 6.5\" stroke-width=\"2.8\"/>";
    readonly 'arrow-right': "<path d=\"M9.5 5.5L16 12l-6.5 6.5\" stroke-width=\"2.8\"/>";
    readonly 'chevron-down': "<path d=\"M6 9.5l6 6 6-6\" stroke-width=\"2.8\"/>";
    readonly check: "<path d=\"M5 12.5l4.5 4.5L19 7.5\" stroke-width=\"3\"/>";
    readonly restart: "<path d=\"M19.5 12a7.5 7.5 0 1 1-2.2-5.3\"/><path d=\"M19.5 4.5v4h-4\" stroke-width=\"2.4\"/>";
    readonly undo: "<path d=\"M9 14.5L4 9.5l5-5\"/><path d=\"M4 9.5h10a6 6 0 0 1 0 12h-3\"/>";
    readonly exit: "<path class=\"d\" d=\"M13 4h5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-5z\"/><path d=\"M13 4h5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-5M9.5 16l-4-4 4-4M5.5 12H15\"/>";
    readonly home: "<path class=\"d\" d=\"M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z\"/><path d=\"M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z\"/>";
    readonly star: "<path class=\"f\" d=\"M12 3.3l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.7l-5.3 2.8 1.1-5.9-4.3-4.1 5.9-.8z\" stroke-width=\"1.6\"/>";
    readonly 'star-outline': "<path d=\"M12 3.3l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.7l-5.3 2.8 1.1-5.9-4.3-4.1 5.9-.8z\"/>";
    readonly trophy: "<path class=\"d\" d=\"M7 4h10v5a5 5 0 0 1-10 0z\"/><path d=\"M7 4h10v5a5 5 0 0 1-10 0zM7 6H4.5a2.8 2.8 0 0 0 3 4.4M17 6h2.5a2.8 2.8 0 0 1-3 4.4M12 14v3.5M8 20.5h8M9.5 17.5h5\"/>";
    readonly lightbulb: "<path class=\"d\" d=\"M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.1V16h5v-.1c0-.8.4-1.6 1.1-2.1A6 6 0 0 0 12 3z\"/><path d=\"M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.1V16h5v-.1c0-.8.4-1.6 1.1-2.1A6 6 0 0 0 12 3zM9.5 18.5h5M10.5 21h3\"/>";
    readonly help: "<circle class=\"d\" cx=\"12\" cy=\"12\" r=\"9\"/><circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M9.4 9.4a2.7 2.7 0 1 1 3.8 2.5c-.7.3-1.2 1-1.2 1.8v.5\"/><circle class=\"f\" cx=\"12\" cy=\"17.2\" r=\"1.3\"/>";
    readonly info: "<circle class=\"d\" cx=\"12\" cy=\"12\" r=\"9\"/><circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 11v6\"/><circle class=\"f\" cx=\"12\" cy=\"7.6\" r=\"1.3\"/>";
    readonly warning: "<path class=\"d\" d=\"M10.3 4.5a2 2 0 0 1 3.4 0l7.4 12.8a2 2 0 0 1-1.7 3H4.6a2 2 0 0 1-1.7-3z\"/><path d=\"M10.3 4.5a2 2 0 0 1 3.4 0l7.4 12.8a2 2 0 0 1-1.7 3H4.6a2 2 0 0 1-1.7-3zM12 9.5v4.5\"/><circle class=\"f\" cx=\"12\" cy=\"17\" r=\"1.2\"/>";
    readonly 'volume-on': "<path class=\"d\" d=\"M4 9.5h3.5L12 5.5v13l-4.5-4H4z\"/><path d=\"M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15.5 9a4 4 0 0 1 0 6M18.2 6.4a7.6 7.6 0 0 1 0 11.2\"/>";
    readonly 'volume-off': "<path class=\"d\" d=\"M4 9.5h3.5L12 5.5v13l-4.5-4H4z\"/><path d=\"M4 9.5h3.5L12 5.5v13l-4.5-4H4zM16 9.5l5 5M21 9.5l-5 5\"/>";
    readonly music: "<path d=\"M9 17.5V5.5l10-2v12\"/><circle class=\"d\" cx=\"6.5\" cy=\"17.5\" r=\"2.5\"/><circle class=\"d\" cx=\"16.5\" cy=\"15.5\" r=\"2.5\"/><circle cx=\"6.5\" cy=\"17.5\" r=\"2.5\"/><circle cx=\"16.5\" cy=\"15.5\" r=\"2.5\"/>";
    readonly graphics: "<rect class=\"d\" x=\"3\" y=\"4\" width=\"18\" height=\"12\" rx=\"2.5\"/><rect x=\"3\" y=\"4\" width=\"18\" height=\"12\" rx=\"2.5\"/><path d=\"M8.5 20h7M12 16v4\"/>";
    readonly gamepad: "<path class=\"d\" d=\"M7 8h10a4 4 0 0 1 4 4v1.6a3 3 0 0 1-5.3 1.9L14.5 14h-5l-1.2 1.5A3 3 0 0 1 3 13.6V12a4 4 0 0 1 4-4z\"/><path d=\"M7 8h10a4 4 0 0 1 4 4v1.6a3 3 0 0 1-5.3 1.9L14.5 14h-5l-1.2 1.5A3 3 0 0 1 3 13.6V12a4 4 0 0 1 4-4zM8 10.3v3.4M6.3 12h3.4\"/><circle class=\"f\" cx=\"15.6\" cy=\"11\" r=\"1.1\"/><circle class=\"f\" cx=\"17.6\" cy=\"13\" r=\"1.1\"/>";
    readonly accessibility: "<circle class=\"f\" cx=\"12\" cy=\"4.8\" r=\"1.9\"/><path d=\"M5 8.5l7 1.6 7-1.6M12 10.1v4.4M12 14.5l-3.2 6M12 14.5l3.2 6\"/>";
    readonly keyboard: "<rect class=\"d\" x=\"2.5\" y=\"6\" width=\"19\" height=\"12\" rx=\"2.5\"/><rect x=\"2.5\" y=\"6\" width=\"19\" height=\"12\" rx=\"2.5\"/><path d=\"M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M8 14h8\" stroke-width=\"2.6\"/>";
    readonly image: "<rect class=\"d\" x=\"3.5\" y=\"4.5\" width=\"17\" height=\"15\" rx=\"3\"/><rect x=\"3.5\" y=\"4.5\" width=\"17\" height=\"15\" rx=\"3\"/><circle cx=\"9\" cy=\"10\" r=\"1.8\"/><path d=\"M4 17.5l5-4.5 4 3.5 2.5-2 4.5 4\"/>";
    readonly food: "<path d=\"M6.5 3v7.5M4.5 3v5a2 2 0 0 0 4 0V3M6.5 10.5V21\"/><path class=\"d\" d=\"M17 21V3c-2.2 1.6-3.5 4.3-3.5 7.5V14H17\"/><path d=\"M17 21V3c-2.2 1.6-3.5 4.3-3.5 7.5V14H17\"/>";
    readonly cube: "<path class=\"d\" d=\"M12 3l8 4.5L12 12 4 7.5z\"/><path d=\"M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9\"/>";
    readonly timer: "<circle class=\"d\" cx=\"12\" cy=\"13\" r=\"7.5\"/><circle cx=\"12\" cy=\"13\" r=\"7.5\"/><path d=\"M12 13V9.5M10 2.8h4M18.4 6.6L20 5\"/>";
    readonly target: "<circle class=\"d\" cx=\"12\" cy=\"12\" r=\"8.5\"/><circle cx=\"12\" cy=\"12\" r=\"8.5\"/><circle cx=\"12\" cy=\"12\" r=\"4.6\"/><circle class=\"f\" cx=\"12\" cy=\"12\" r=\"1.5\"/>";
    readonly backpack: "<path class=\"d\" d=\"M6.5 9a5.5 5.5 0 0 1 11 0v10a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2z\"/><path d=\"M6.5 9a5.5 5.5 0 0 1 11 0v10a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2zM9.5 4.3V4a2.5 2.5 0 0 1 5 0v.3M9.5 14h5v3h-5z\"/>";
    readonly sparkle: "<path class=\"f\" d=\"M12 2.8c.7 4.3 2.9 6.5 7.2 7.2-4.3.7-6.5 2.9-7.2 7.2-.7-4.3-2.9-6.5-7.2-7.2 4.3-.7 6.5-2.9 7.2-7.2z\" stroke-width=\"1.4\"/><path class=\"f\" d=\"M18.5 15.5c.3 1.7 1.2 2.6 2.9 2.9-1.7.3-2.6 1.2-2.9 2.9-.3-1.7-1.2-2.6-2.9-2.9 1.7-.3 2.6-1.2 2.9-2.9z\" stroke-width=\"1\"/>";
    readonly leaf: "<path class=\"d\" d=\"M5 19C5 11 10 5 20 5c0 10-6 15-14 15z\"/><path d=\"M5 19C5 11 10 5 20 5c0 10-6 15-14 15zM5 19l8-8\"/>";
    readonly fullscreen: "<path d=\"M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15\"/>";
    readonly motion: "<path d=\"M3 8.5c3-3 6 3 9 0s6-3 9 0M3 15.5c3-3 6 3 9 0s6-3 9 0\"/>";
    readonly gauge: "<path class=\"d\" d=\"M3.5 16a8.5 8.5 0 1 1 17 0z\"/><path d=\"M3.5 16a8.5 8.5 0 1 1 17 0M12 16l4-5\"/>";
    readonly list: "<path d=\"M9 6.5h11M9 12h11M9 17.5h11\"/><circle class=\"f\" cx=\"4.8\" cy=\"6.5\" r=\"1.4\"/><circle class=\"f\" cx=\"4.8\" cy=\"12\" r=\"1.4\"/><circle class=\"f\" cx=\"4.8\" cy=\"17.5\" r=\"1.4\"/>";
    readonly 'text-size': "<path d=\"M4 18L9 6l5 12M5.8 14h6.4M15 18l3-7 3 7M15.8 16h4.4\"/>";
    readonly hand: "<path class=\"d\" d=\"M8 12V5.5a1.5 1.5 0 0 1 3 0V11V4a1.5 1.5 0 0 1 3 0v7V5.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-.5a5.5 5.5 0 0 1-4.6-2.5L3.6 15a1.6 1.6 0 0 1 2.6-1.8z\"/><path d=\"M8 12V5.5a1.5 1.5 0 0 1 3 0V11V4a1.5 1.5 0 0 1 3 0v7V5.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-.5a5.5 5.5 0 0 1-4.6-2.5L3.6 15a1.6 1.6 0 0 1 2.6-1.8z\"/>";
    readonly medal: "<path d=\"M8 3l2.5 6M16 3l-2.5 6\"/><circle class=\"d\" cx=\"12\" cy=\"15\" r=\"6\"/><circle cx=\"12\" cy=\"15\" r=\"6\"/><path class=\"f\" d=\"M12 11.8l1 2.1 2.3.3-1.7 1.6.4 2.3-2-1.1-2 1.1.4-2.3-1.7-1.6 2.3-.3z\" stroke-width=\"1\"/>";
};
export type IconName = keyof typeof ICONS;
export declare const ICON_NAMES: IconName[];
/** Returns an inline SVG string for an icon. */
export declare function iconSVG(name: IconName | string, opts?: {
    size?: number;
    label?: string;
    className?: string;
}): string;
/** Leaf sprig used to crown panels and the logo (decorative). */
export declare const SPRIG_SVG: string;

/**
 * Monster Munch City — UI runtime (framework-free).
 *
 * Wires up the HTML components in mmc-ui.css: icons, segmented controls,
 * toggles, sliders, tabs, the settings modal, tutorial pager, choice groups,
 * rings, stars, progress bars, item-image fallbacks and toasts.
 *
 * Holds ONLY placeholder UI state. No game logic: the game listens for the
 * CustomEvents below (or passes callbacks) and decides what happens.
 *
 *   mmc:change          a control changed            detail { name, value }
 *   mmc:choose          a choice / classify picked   detail { group, value }
 *   mmc:settings-change settings draft changed       detail { key, value, state, dirty }
 *   mmc:settings-apply  Apply Changes pressed        detail { state }
 *   mmc:settings-close  modal closed                 detail { state }
 *   mmc:action          any [data-action] button     detail { action }
 */
export type Quality = 'low' | 'medium' | 'high';
export interface SettingsState {
    quality: Quality;
    fps: '30' | '60' | 'max';
    showFps: boolean;
    fullscreen: boolean;
    sound: boolean;
    masterVolume: number;
    music: number;
    effects: number;
    hints: boolean;
    textSpeed: 'slow' | 'normal' | 'fast';
    reduceMotion: boolean;
    textSize: '100' | '125' | '150';
    [key: string]: string | number | boolean;
}
export declare const DEFAULT_SETTINGS: SettingsState;
export interface SettingsOptions {
    defaults?: Partial<SettingsState>;
    initial?: Partial<SettingsState>;
    onChange?: (state: SettingsState, key: string, value: unknown) => void;
    onApply?: (state: SettingsState) => void;
    onClose?: (state: SettingsState) => void;
    /** Element that receives data-mmc-reduce-motion on apply. Default: document.documentElement. null = none. */
    reduceMotionTarget?: HTMLElement | null;
}
export interface SettingsController {
    el: HTMLElement;
    get(): SettingsState;
    set(patch: Partial<SettingsState>, opts?: {
        apply?: boolean;
    }): void;
    reset(): void;
    apply(): void;
    open(): void;
    close(): void;
    isDirty(): boolean;
    destroy(): void;
}
type Root = Document | HTMLElement;
/** Replace every <i data-mmc-icon="name"> (or any element) with an inline SVG. */
export declare function renderIcons(root?: Root): void;
/** Wires an .mmc-item container: shows the placeholder when the <img> has no src or fails. */
export declare function bindItem(fig: HTMLElement): void;
/** Swap in a real asset later: setItemImage(el, '/assets/items/apple.png', 'Apple'). */
export declare function setItemImage(fig: HTMLElement, src: string | null, alt?: string): void;
export declare function setProgress(el: HTMLElement, value: number, max?: number): void;
export declare function setRing(el: HTMLElement, percent: number): void;
export declare function setStars(el: HTMLElement, value: number, max?: number): void;
export declare function createSettings(el: HTMLElement, opts?: SettingsOptions): SettingsController;
export interface ToastOptions {
    tone?: 'info' | 'success' | 'warning' | 'danger';
    icon?: IconName;
    /** ms before auto-dismiss; 0 keeps it until closed. Default 3200. */
    duration?: number;
    container?: HTMLElement;
}
export declare function toast(message: string, o?: ToastOptions): HTMLElement;
/** Bind every component inside `root`. Safe to call repeatedly (idempotent). */
export declare function initUI(root?: Root): void;
/** Version of the UI kit. */
export declare const VERSION = "1.0.0";

declare global {
  interface Window {
    MMC: {
      ICONS: typeof ICONS; ICON_NAMES: typeof ICON_NAMES; iconSVG: typeof iconSVG; VERSION: string;
      DEFAULT_SETTINGS: SettingsState; initUI: typeof initUI; renderIcons: typeof renderIcons;
      createSettings: typeof createSettings; toast: typeof toast; setProgress: typeof setProgress;
      setRing: typeof setRing; setStars: typeof setStars; bindItem: typeof bindItem; setItemImage: typeof setItemImage;
    };
  }
}
export {};
