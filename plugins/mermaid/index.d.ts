import { RemarkPdfPlugin } from '../../mdast-util-to-pdf';
/**
 * A plugin to render Mermaid inside "code" nodes with "mermaid" language, with
 * [beautiful-mermaid](https://github.com/lukilabs/beautiful-mermaid).
 *
 * Flowcharts, state diagrams, sequence diagrams, class diagrams, ER diagrams
 * and XY charts are drawn as vector graphics in the fonts of the document.
 */
export declare const mermaidPlugin: () => RemarkPdfPlugin;
