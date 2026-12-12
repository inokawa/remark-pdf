import type * as hast from "hast";
export interface TextStyle {
    fontSize: number;
    font: string;
    color: string;
    bold: boolean;
    italic: boolean;
    underline: boolean;
    strike: boolean;
}
declare const TEXT_ALIGNS: readonly ["left", "right", "center", "justify", "start"];
type TextAlign = (typeof TEXT_ALIGNS)[number];
export interface Style extends Partial<TextStyle> {
    backgroundColor?: string;
    whiteSpace?: "pre";
    textAlign?: TextAlign;
    listStyleType?: "none";
    flexDirection?: "row";
    alignItems?: "flex-end";
    breakAfter?: "avoid" | "page";
    flexBasis?: number;
    marginTop?: number;
    marginRight?: number;
    marginBottom?: number;
    marginLeft?: number;
    padding?: number;
    paddingLeft?: number;
    borderTopWidth?: number;
    borderRightWidth?: number;
    borderBottomWidth?: number;
    borderLeftWidth?: number;
}
export type ComputedStyle = Readonly<Style & Pick<TextStyle, "font" | "fontSize" | "color">>;
type Attributes = Readonly<Partial<Record<"id" | "role" | "className" | "href" | "src" | "alt" | "width" | "height" | "start" | "dataTitle" | "dataPageOf", string>>>;
export interface ElementNode {
    readonly type: "block" | "inline" | "image" | "break";
    readonly tagName: string;
    readonly properties: Attributes;
    readonly style: ComputedStyle;
    readonly parent?: ElementNode;
    readonly children: Node[];
}
export interface TextNode {
    readonly type: "text";
    readonly text: string;
    readonly style: ComputedStyle;
    readonly parent: ElementNode;
}
export type Node = ElementNode | TextNode;
export declare const elementsOf: (node: ElementNode) => ElementNode[];
export declare const buildTree: (contents: readonly hast.RootContent[], rootStyle: ComputedStyle, styleOf: (element: hast.Element, ancestors: readonly hast.Element[]) => Style, textStyles: readonly (readonly [pattern: RegExp, style: Style])[]) => ElementNode;
export {};
