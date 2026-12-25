/** The views the native shell can draw. */
export type View =
	| { type: "screen"; background?: string; children: View[] }
	| { type: "stack"; direction: "row" | "column"; gap: number; align?: "start" | "center" | "end"; children: View[] }
	| { type: "spacer" }
	| { type: "image"; source: string; fill?: boolean; label?: string }
	| { type: "text"; style: "title" | "headline" | "body" | "caption"; text: string }
	| { type: "button"; label: string; icon?: Icon; style: "primary" | "plain" | "icon"; action: () => void }
	| { type: "row"; title: string; detail?: string; action: () => void };

export type Icon = "plus" | "back";

export const Screen = (children: View[], background?: string): View => ({ type: "screen", background, children });
export const Column = (gap: number, children: View[], align?: "start" | "center" | "end"): View => ({ type: "stack", direction: "column", gap, align, children });
export const Row = (gap: number, children: View[], align?: "start" | "center" | "end"): View => ({ type: "stack", direction: "row", gap, align, children });
export const Spacer = (): View => ({ type: "spacer" });
/** `fill` covers the space it is given and crops the rest. */
export const Image = (source: string, options: { fill?: boolean; label?: string } = {}): View => ({ type: "image", source, ...options });
export const Text = (style: "title" | "headline" | "body" | "caption", text: string): View => ({ type: "text", style, text });
export const Button = (label: string, action: () => void, style: "primary" | "plain" = "primary"): View => ({ type: "button", label, style, action });
/** A round button with only an icon. Screen readers say the label. */
export const IconButton = (icon: Icon, label: string, action: () => void): View => ({ type: "button", label, icon, style: "icon", action });
export const ListRow = (title: string, detail: string | undefined, action: () => void): View => ({ type: "row", title, detail, action });
