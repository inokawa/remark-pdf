import type * as hast from "hast";
type StructureType = "Document" | "P" | "Code" | "H1" | "H2" | "H3" | "H4" | "H5" | "H6" | "BlockQuote" | "Sect" | "L" | "LI" | "Lbl" | "LBody" | "Table" | "TR" | "TH" | "TD" | "Span" | "Link" | "Figure" | "Formula" | "Note" | "Reference" | "TOC" | "TOCI" | "Caption";
declare module "hast" {
    interface ElementData {
        structure?: StructureType | null;
        marker?: {
            readonly src: string;
            readonly alt: string;
        };
        style?: Style;
    }
}
export interface Tag {
    readonly type: StructureType | "Artifact";
    readonly parent?: Tag;
    readonly children: Tag[];
    readonly alt?: string;
    readonly attributes?: Readonly<Record<string, string>>;
}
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
declare const LIST_STYLE_TYPES: readonly ["none", "disc", "decimal"];
declare const DISPLAYS: readonly ["none", "inline", "block", "list-item", "table", "table-header-group", "table-row-group", "table-footer-group", "table-row", "table-cell"];
declare const VERTICAL_ALIGNS: readonly ["baseline", "super", "sub", "top", "middle", "bottom"];
declare const BREAKS: readonly ["auto", "avoid", "page"];
export declare const SIDES: readonly ["Top", "Right", "Bottom", "Left"];
export type Side = (typeof SIDES)[number];
export interface Style extends Partial<Omit<TextStyle, "fontSize">> {
    fontSize?: number | `${number}em`;
    backgroundColor?: string;
    letterSpacing?: number;
    whiteSpace?: "normal" | "pre";
    textAlign?: (typeof TEXT_ALIGNS)[number];
    listStyleType?: (typeof LIST_STYLE_TYPES)[number];
    display?: (typeof DISPLAYS)[number];
    float?: "footnote";
    verticalAlign?: (typeof VERTICAL_ALIGNS)[number];
    breakBefore?: (typeof BREAKS)[number];
    breakAfter?: (typeof BREAKS)[number];
    width?: number | `${number}%`;
    height?: number;
    marginTop?: number | "auto";
    marginRight?: number | "auto";
    marginBottom?: number | "auto";
    marginLeft?: number | "auto";
    marginTrim?: readonly ("Top" | "Bottom")[];
    marginBreak?: "auto" | "discard";
    padding?: number;
    paddingTop?: number;
    paddingRight?: number;
    paddingBottom?: number;
    paddingLeft?: number;
    borderTopWidth?: number;
    borderRightWidth?: number;
    borderBottomWidth?: number;
    borderLeftWidth?: number;
    borderTopColor?: Color;
    borderRightColor?: Color;
    borderBottomColor?: Color;
    borderLeftColor?: Color;
}
export type StyleOf = (element: hast.Element, ancestors: readonly hast.Element[]) => Style;
export type Styles = Readonly<Record<string, Style | StyleOf>>;
export type Color = readonly [
    color: [red: number, green: number, blue: number] | string,
    opacity: number
];
export type ComputedStyle = Readonly<Omit<Style, "fontSize" | "color" | "backgroundColor"> & Pick<TextStyle, "font" | "fontSize"> & {
    color: Color;
    backgroundColor?: Color;
}>;
type Attributes = Readonly<Partial<Record<"id" | "href" | "src" | "start" | `data${string}`, string>>>;
export interface ElementNode {
    type: "block" | "inline" | "image" | "break" | "float";
    readonly tagName: string;
    readonly properties: Attributes;
    style: ComputedStyle;
    readonly tag: Tag;
    parent?: ElementNode;
    readonly marker?: TextNode | ElementNode;
    readonly children: Node[];
}
export interface TextNode {
    readonly type: "text";
    readonly text: string;
    readonly style: ComputedStyle;
    readonly tag: Tag;
    parent: ElementNode;
}
export type Node = ElementNode | TextNode;
export declare const buildTree: (contents: readonly hast.RootContent[], rootStyle: ComputedStyle, resolveFont: (families: string) => string, styles: Styles, textStyles: readonly (readonly [pattern: RegExp, style: Style])[]) => ElementNode;
export declare const blocksIn: (node: ElementNode) => ElementNode[];
export declare const rowsOf: (node: ElementNode) => ElementNode[][];
export declare const collapseWhiteSpace: (value: string) => string;
export declare const isHidden: (element: hast.Element) => boolean;
export declare const hasBorder: (element: hast.Element) => boolean;
export declare const toColor: (value: string) => Color | undefined;
export {};
