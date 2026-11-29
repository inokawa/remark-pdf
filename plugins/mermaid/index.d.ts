import { RemarkPdfPlugin } from '../../mdast-util-to-pdf';
/**
 * A plugin to render Mermaid inside "code" nodes with "mermaid" language, with
 * [pele](https://github.com/obsidianmd/pele), as vector graphics in the fonts
 * of the document.
 */
export declare const mermaidPlugin: () => RemarkPdfPlugin;
