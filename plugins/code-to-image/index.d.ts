import { RemarkPdfPlugin } from '../../mdast-util-to-pdf.js';
import type * as mdast from "mdast";
type ImageSource = ArrayBuffer | Uint8Array;
export interface CodeToImagePluginOptions {
    /**
     * A function to render a "code" node to image data, such as PNG and SVG.
     * Images other than PNG, JPEG and SVG are converted with `toPng` of `image` option, like images in the document.
     * Return the image with its `alt` text for screen readers to read it.
     * Return `null` to leave the node to other plugins, for example when its language is not the target.
     */
    render: (node: mdast.Code) => Rendered | null | undefined | Promise<Rendered | null | undefined>;
}
type Rendered = ImageSource | {
    image: ImageSource;
    alt?: string;
};
/**
 * A plugin to render "code" nodes as images, such as diagrams and charts written in their own languages.
 */
export declare const codeToImagePlugin: ({ render, }: CodeToImagePluginOptions) => RemarkPdfPlugin;
export {};
