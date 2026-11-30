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
type ComputedStyle = Style & {
    readonly fontSize: number;
};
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
    height: number;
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
interface TextFormat {
    readonly font: Font;
    readonly fontSize: number;
    readonly color: string;
    readonly decorations: readonly ("underline" | "line-through")[];
}
interface TextBox extends Pick<Rect, "x" | "y"> {
    readonly type: "text";
    readonly text: string;
    readonly format: TextFormat;
    readonly node?: TNode;
}
interface ImageBox extends Rect {
    readonly type: "image";
    readonly src: string;
    readonly node: TNode;
}
interface AnchorBox extends Pick<Rect, "x" | "y" | "height"> {
    readonly type: "anchor";
    readonly outline?: {
        readonly level: number;
        readonly title: string;
    };
    readonly id?: string;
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
type FlowBox = BlockBox | LineBox | AnchorBox | ({
    readonly type: "pagebreak";
} & Pick<Rect, "y" | "height">);
export type Box = FlowBox | LineChild;
type Anchor = Pick<AnchorBox, "outline" | "id">;
interface Marker {
    readonly item: TNode;
    readonly text: string;
    readonly format: TextFormat;
    readonly x: number;
    readonly height: number;
    readonly lineHeight: number;
}
interface Lead {
    markers: Marker[];
    anchors: Anchor[];
}
interface LayoutOptions {
    readonly isPageBreak: (node: TNode) => boolean;
    readonly font: (style: Style) => Font;
    readonly lineHeight: (font: Font, fontSize: number) => number;
    readonly textHeight: (font: Font, fontSize: number) => number;
    readonly textWidth: (text: string, font: Font, fontSize: number) => number;
    readonly imageSize: (src: string) => {
        readonly width: number;
        readonly height: number;
    };
    readonly maxImageHeight: number;
}
export declare const layoutBlock: (node: TNode, x: number, y: number, width: number, opts: LayoutOptions, style?: ComputedStyle, lead?: Lead) => BlockBox;
export interface Slice {
    readonly boxes: readonly FlowBox[];
    readonly frames: readonly FramedBox[];
    readonly offsetY: number;
    readonly top: number;
    readonly height: number;
    readonly repeated: boolean;
}
export type Page = readonly Slice[];
export declare const paginate: (root: BlockBox, contentHeight: number, contentTop: number, keepWithNext: (node: TNode) => boolean) => readonly Page[];
export {};
