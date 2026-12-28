import { Color, ComputedStyle, ElementNode, Side, TextNode } from './tree.js';
interface Rect {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}
type Borders = Record<Side, number>;
export interface FramedRect extends Rect {
    readonly node: ElementNode;
    readonly borders: Readonly<Borders>;
}
interface BlockBox extends FramedRect {
    readonly type: "block";
    readonly children: readonly FlowBox[];
    readonly fill?: number;
    readonly keptTop?: number;
    readonly kept?: boolean;
}
export interface Font {
    readonly name: string;
    readonly bold: boolean;
    readonly italic: boolean;
}
export interface PrintedText {
    readonly text: string;
    readonly font: Font;
}
interface Decoration {
    readonly line: "underline" | "strike";
    readonly y: number;
    readonly thickness: number;
    readonly color: Color;
}
interface TextFormat {
    readonly font: Font;
    readonly fontSize: number;
    readonly color: Color;
    readonly letterSpacing?: number;
    readonly decorations?: readonly Decoration[];
}
export interface TextBox extends Omit<Rect, "height"> {
    readonly type: "text";
    readonly text: string;
    readonly format: TextFormat;
    readonly node?: TextNode;
    readonly spaced?: boolean;
    readonly stretch?: number;
}
interface ImageBox extends Rect {
    readonly type: "image";
    readonly node: ElementNode;
}
interface AnchorBox extends Pick<Rect, "x" | "y"> {
    readonly type: "anchor";
    readonly node: ElementNode;
}
interface LinkBox extends Rect {
    readonly type: "link";
    readonly link: ElementNode;
}
interface FrameBox extends FramedRect {
    readonly type: "frame";
}
type LineChild = TextBox | ImageBox | AnchorBox | LinkBox | FrameBox;
interface LineBox extends Pick<Rect, "y" | "height"> {
    readonly beside?: boolean;
    readonly type: "line";
    readonly children: readonly LineChild[];
    readonly kept?: boolean;
    readonly calls?: number;
}
type FlowBox = BlockBox | LineBox;
export type Box = FlowBox | LineChild;
type Flows = readonly [
    root: BlockBox,
    footnoteArea: BlockBox,
    ...footnotes: BlockBox[]
];
interface LayoutOptions {
    readonly isAnchor: (node: ElementNode) => boolean;
    readonly font: (style: ComputedStyle) => Font;
    readonly toPrinted: (style: ComputedStyle, text: string) => PrintedText;
    readonly metrics: (font: Font, fontSize: number) => {
        readonly ascent: number;
        readonly descent: number;
        readonly lineHeight: number;
        readonly underline: number;
        readonly strike: number;
        readonly thickness: number;
    };
    readonly textWidth: (text: string, font: Font, fontSize: number, letterSpacing?: number) => number;
    readonly imageSize: (node: ElementNode, fontSize: number) => {
        readonly width: number;
        readonly height: number;
        readonly descent: number;
    };
}
export declare const layout: (root: ElementNode, footnoteArea: ElementNode, x: number, y: number, width: number, pageHeight: number, { isAnchor, font: resolveFont, toPrinted, metrics: resolveMetrics, textWidth: resolveTextWidth, imageSize, }: LayoutOptions) => Flows;
export declare const CONTROLS: RegExp;
interface Slice {
    readonly boxes: readonly FlowBox[];
    readonly frames: readonly {
        box: BlockBox;
        continues: boolean;
    }[];
    readonly offsetY: number;
    readonly top: number;
    readonly height: number;
    readonly repeated: boolean;
}
export type Page = readonly Slice[];
export declare const paginate: ([root, footnoteArea, ...footnotes]: Flows, contentHeight: number) => readonly Page[];
export {};
