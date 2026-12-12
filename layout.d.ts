import { TNode } from '@native-html/transient-render-engine';
export interface Style {
    fontFamily?: string;
    fontSize?: number;
    fontWeight?: "normal" | "bold" | "100" | "200" | "300" | "400" | "500" | "600" | "700" | "800" | "900";
    fontStyle?: "normal" | "italic";
    color?: string;
    whiteSpace?: "normal" | "pre";
    textAlign?: "auto" | "left" | "right" | "center" | "justify";
    textDecorationLine?: "none" | "underline" | "line-through" | "underline line-through";
    listStyleType?: "disc" | "decimal" | "none" | (string & {});
    flexDirection?: "row" | "column" | "row-reverse" | "column-reverse";
    alignItems?: "flex-end";
    flexGrow?: number;
    flexBasis?: number;
    marginTop?: number;
    marginRight?: number;
    marginBottom?: number;
    marginLeft?: number;
    paddingTop?: number;
    paddingRight?: number;
    paddingBottom?: number;
    paddingLeft?: number;
    borderTopWidth?: number;
    borderRightWidth?: number;
    borderBottomWidth?: number;
    borderLeftWidth?: number;
    borderTopColor?: string;
    borderRightColor?: string;
    borderBottomColor?: string;
    borderLeftColor?: string;
    backgroundColor?: string;
}
interface Rect {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}
type Sides<T> = readonly [top: T, right: T, bottom: T, left: T];
interface Frame {
    readonly background: string | undefined;
    readonly widths: Sides<number>;
    readonly colors: Sides<string>;
}
interface BlockBox extends Rect {
    readonly type: "block";
    readonly children: readonly FlowBox[];
    readonly frame?: Frame;
    readonly row: boolean;
    readonly node: TNode;
}
type FramedBox = BlockBox & {
    readonly frame: Frame;
};
export interface Font {
    readonly name: string;
    readonly bold: boolean;
    readonly italic: boolean;
}
interface Decoration {
    readonly line: "underline" | "line-through";
    readonly y: number;
    readonly thickness: number;
    readonly color: string;
}
interface TextFormat {
    readonly font: Font;
    readonly fontSize: number;
    readonly color: string;
    readonly decorations?: readonly Decoration[];
}
export interface TextBox extends Pick<Rect, "x" | "y"> {
    readonly type: "text";
    readonly text: string;
    readonly format: TextFormat;
    readonly node?: TNode;
    readonly spaceX?: number;
    readonly stretch?: number;
}
interface ImageBox extends Rect {
    readonly type: "image";
    readonly src: string;
    readonly node: TNode;
}
interface AnchorBox extends Pick<Rect, "x" | "y"> {
    readonly type: "anchor";
    readonly node: TNode;
}
interface LinkBox extends Rect {
    readonly type: "link";
    readonly link: TNode;
}
type LineChild = TextBox | ImageBox | AnchorBox | LinkBox;
interface LineBox extends Pick<Rect, "y" | "height"> {
    readonly type: "line";
    readonly children: readonly LineChild[];
}
type FlowBox = BlockBox | LineBox;
export type Box = FlowBox | LineChild;
interface LayoutOptions {
    readonly isAnchor: (node: TNode) => boolean;
    readonly font: (style: Style) => Font;
    readonly metrics: (font: Font, fontSize: number) => {
        readonly ascent: number;
        readonly descent: number;
        readonly lineHeight: number;
        readonly underline: number;
        readonly "line-through": number;
        readonly thickness: number;
    };
    readonly textWidth: (text: string, font: Font, fontSize: number) => number;
    readonly imageSize: (src: string) => {
        readonly width: number;
        readonly height: number;
        readonly descent?: number;
        readonly fontSize?: number;
    };
    readonly keepWithNext: (node: TNode) => boolean;
}
export declare const layout: (root: TNode, x: number, width: number, pageHeight: number, { isAnchor, font: resolveFont, metrics: resolveMetrics, textWidth: resolveTextWidth, imageSize, keepWithNext, }: LayoutOptions) => BlockBox;
interface Slice {
    readonly boxes: readonly FlowBox[];
    readonly frames: readonly FramedBox[];
    readonly offsetY: number;
    readonly top: number;
    readonly height: number;
    readonly repeated: boolean;
}
export type Page = readonly Slice[];
export declare const paginate: (root: BlockBox, contentHeight: number, contentTop: number, isPageBreak: (node: TNode) => boolean, keepWithNext: (node: TNode) => boolean) => readonly Page[];
export {};
