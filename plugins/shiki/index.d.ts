import { BundledTheme } from 'shiki';
import { RemarkPdfPlugin } from '../../mdast-util-to-pdf.js';
export interface ShikiPluginOptions {
    /**
     * https://shiki.style/themes
     */
    theme: BundledTheme;
}
/**
 * A plugin to render "code" nodes, with syntax highlighting powered by shiki.
 */
export declare const shikiPlugin: ({ theme }: ShikiPluginOptions) => RemarkPdfPlugin;
