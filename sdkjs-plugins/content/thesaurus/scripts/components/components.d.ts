/*
 * Types of the components copied from the Zotero plugin, as the thesaurus
 * uses them. The components themselves are not checked here: they do not
 * pass tsc in the Zotero plugin either.
 */

export type ComponentEvent = { type: string; detail: any };
export type Subscription = { unsubscribe(): void };

export declare class SelectBox {
    constructor(
        container: string | HTMLElement,
        options: { placeholder?: string; searchable?: boolean; sortable?: boolean; translate?: (s: string) => string },
    );
    subscribe(callback: (event: ComponentEvent) => void): Subscription;
    addItems(values: Array<[string, string]>, selectedValue?: string): void;
    clearItems(): void;
    selectItems(values: string | string[], bSilent?: boolean): void;
    getSelectedValue(): string | null;
}

export declare class InputField {
    constructor(input: string | HTMLInputElement, options?: { type?: string; placeholder?: string; showClear?: boolean });
    subscribe(callback: (event: ComponentEvent) => void): Subscription;
    getValue(): string;
    setValue(value: string): void;
    setPlaceholder(value: string): void;
    focus(): void;
}

export declare class Button {
    constructor(button: string | HTMLButtonElement, options?: { variant?: string; text?: string });
    subscribe(callback: (event: ComponentEvent) => void): Subscription;
    setText(text: string): void;
    enable(): void;
    disable(): void;
}

export declare class Loader {
    static show(): void;
    static hide(): void;
    static setText(text: string): void;
    static setProgress(fraction: number | null): void;
}

export declare class Checkbox {
    constructor(checkbox: string | HTMLInputElement, options: { checked?: boolean; disabled?: boolean; label?: string });
    subscribe(callback: (event: ComponentEvent) => void): Subscription;
    getState(): { checked: boolean; disabled: boolean; value: string };
    setLabel(label: string): void;
    check(bSilent?: boolean): void;
    uncheck(bSilent?: boolean): void;
}

export declare class Message {
    constructor(
        container: string | HTMLElement,
        options: {
            type: "error" | "warning" | "info" | "success";
            title?: string;
            text?: string;
            duration?: number;
            closeButton?: boolean;
            autoClose?: boolean;
            closeOnClickOutside?: boolean;
        },
    );
    show(text?: string, title?: string): Message;
    close(): void;
}

export declare const Theme: {
    addStylesForComponents(theme: any): string;
    fixThemeForIE(theme: any): any;
};
