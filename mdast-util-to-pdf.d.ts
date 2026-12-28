import { VFile } from 'vfile';
import { ToPngFn } from './shared.js';
import { TextStyle } from './tree.js';
import type * as mdast from "mdast";
import type * as hast from "hast";
type StandardFontType = "Courier" | "Helvetica" | "Symbol" | "Times" | "ZapfDingbats";
type FontBuffer = ArrayBuffer | Uint8Array;
/**
 * Custom font definition.
 */
export interface CustomFont {
    name: string;
    normal: FontBuffer;
    bold?: FontBuffer;
    italic?: FontBuffer;
    bolditalic?: FontBuffer;
}
export type TextStyleMatcher = [pattern: RegExp, style: Partial<TextStyle>];
interface StyleOption {
    head1: Partial<TextStyle>;
    head2: Partial<TextStyle>;
    head3: Partial<TextStyle>;
    head4: Partial<TextStyle>;
    head5: Partial<TextStyle>;
    head6: Partial<TextStyle>;
    link: Partial<TextStyle>;
    inlineCode: Partial<TextStyle>;
    code: Partial<TextStyle>;
    blockquote: Partial<TextStyle>;
}
export type PdfImageData = Readonly<{
    width: number;
    height: number;
    descent?: number;
    fontSize?: number;
    mathml?: string;
} & ({
    type: "png" | "jpg";
    data: ArrayBuffer;
} | {
    type: "svg";
    data: string;
})>;
type KnownNodeType = mdast.RootContent["type"];
export type Context = Readonly<{
    render: (nodes: readonly mdast.RootContent[]) => hast.ElementContent[];
}>;
export type NodeBuilder<T extends KnownNodeType> = (node: Extract<mdast.RootContent, {
    type: T;
}>, ctx: Context) => hast.ElementContent | hast.ElementContent[] | null;
export type NodeBuilders = {
    [K in KnownNodeType]?: NodeBuilder<K>;
};
export type WarnFn = (reason: string, node?: mdast.Nodes | hast.Nodes) => void;
export type RemarkPdfPlugin = (ctx: Readonly<{
    root: mdast.Root;
    file: VFile;
    warn: WarnFn;
    images: Map<string, PdfImageData | null>;
    readImage: (data: ArrayBuffer | Uint8Array, name: string) => Promise<PdfImageData | undefined>;
}>) => Promise<NodeBuilders>;
/**
 * How thematic break (`---`) is rendered.
 */
export type ThematicBreakStyle = "line" | "pagebreak";
type LoadFn = (url: string, file: VFile) => Promise<ArrayBuffer | Uint8Array>;
export interface ImageOptions {
    /**
     * A function to resolve image data from url. `file` is the processed file, which can be used to resolve relative urls.
     * @default {@link loadWithFetch}
     */
    load?: LoadFn;
    /**
     * A function to convert images to PNG. Required to embed images other than PNG, JPEG and SVG, such as GIF and WebP.
     * On browser, you can use {@link browserToPng}.
     */
    toPng?: ToPngFn;
}
declare const PDF_A_STANDARDS: readonly ["PDF/A-2a", "PDF/A-3a"];
export type PdfStandard = (typeof PDF_A_STANDARDS)[number] | "PDF/UA-1";
export interface PdfOptions {
    /**
     * Title of the document.
     */
    title?: string;
    /**
     * Author of the document.
     */
    author?: string;
    /**
     * Language of the document, as a BCP 47 language tag (e.g. `"en"`, `"ja"`).
     */
    lang?: string;
    /**
     * Standards to declare the document conforms to, one of PDF/A at most.
     * They require all `fonts` to be custom fonts, and PDF/UA-1 requires `title` and `lang`.
     * PDF/UA-1 isn't declared, with a warning, for headings that don't start at h1 or skip levels.
     */
    standards?: PdfStandard[];
    /**
     * Standard fonts or provided custom fonts.
     * The first is the default. A character that a font doesn't have is printed in the first of the others that has it.
     * @default "Helvetica"
     */
    fonts?: (StandardFontType | CustomFont)[];
    /**
     * Page size: a paper size, or the width and height in pt.
     * https://pdfkit.org/docs/paper_sizes.html
     * @default A4
     */
    size?: [width: number, height: number] | "LETTER" | "LEGAL" | "TABLOID" | "EXECUTIVE" | "FOLIO" | "A0" | "A1" | "A2" | "A3" | "A4" | "A5" | "A6" | "A7" | "A8" | "A9" | "A10" | "B0" | "B1" | "B2" | "B3" | "B4" | "B5" | "B6" | "B7" | "B8" | "B9" | "B10" | "C0" | "C1" | "C2" | "C3" | "C4" | "C5" | "C6" | "C7" | "C8" | "C9" | "C10";
    /**
     * Page margin.
     * @default 2.5 / 21 of the shorter side of the page, which is 2.5cm on A4
     */
    margin?: number | {
        top?: number;
        left?: number;
        bottom?: number;
        right?: number;
    };
    /**
     * Page orientation.
     * @default "portrait"
     */
    orientation?: "portrait" | "landscape";
    /**
     * Print the number of each page at the bottom center, in the default style.
     * @default false
     */
    pageNumbers?: boolean;
    /**
     * Treat the contents before the first thematic break (`---`) as a cover page, followed by a page break.
     * It has no page number, the next page being page 1, and its headings are not listed in the table of contents.
     * @default false
     */
    cover?: boolean;
    /**
     * Put a table of contents at the start, or after the cover page, followed by
     * a page break: the headings down to `depth`, with their page numbers.
     * @default false
     */
    toc?: boolean | {
        title?: string;
        depth?: 1 | 2 | 3 | 4 | 5 | 6;
    };
    /**
     * Spacing between blocks, such as paragraphs.
     * @default half of the default font size
     */
    spacing?: number;
    /**
     * How thematic break (`---`) is rendered.
     * - `"line"`: a horizontal line.
     * - `"pagebreak"`: a page break.
     * @default "pagebreak"
     */
    thematicBreak?: ThematicBreakStyle;
    /**
     * Where footnotes are printed.
     * - `"footnote"`: at the bottom of the page.
     * - `"endnote"`: at the end of the document.
     * @default "footnote"
     */
    footnotes?: "footnote" | "endnote";
    /**
     * Styles that override the defaults.
     */
    styles?: Partial<StyleOption> & {
        default?: Partial<TextStyle>;
    };
    /**
     * An option to find text and apply style (e.g. font to emoji)
     */
    textStyle?: TextStyleMatcher[];
    /**
     * Embed images of `image` / `imageReference` nodes and of html. `png`, `jpg` and `svg` are supported.
     * Images are not embedded if not set.
     */
    image?: boolean | ImageOptions;
    /**
     * Plugins to customize how mdast nodes are compiled.
     */
    plugins?: RemarkPdfPlugin[];
}
export declare function mdastToPdf(root: mdast.Root, { title, author, lang, standards, fonts, size: pageSize, margin, orientation, thematicBreak, footnotes, styles: { default: { fontSize: baseFontSize, color: defaultColor, ...defaultStyle }, ...style }, spacing, image, plugins, textStyle, pageNumbers, toc, cover, }: PdfOptions | undefined, file: VFile): Promise<Uint8Array>;
export {};
