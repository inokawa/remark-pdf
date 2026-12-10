import { parse, render } from "pele";
import type { RemarkPdfPlugin } from "../../mdast-util-to-pdf.js";
import { codeToImagePlugin } from "../code-to-image/index.js";

/**
 * A plugin to render Mermaid inside "code" nodes with "mermaid" language, with [pele](https://github.com/obsidianmd/pele), as vector graphics in the fonts of the document.
 */
export const mermaidPlugin = (): RemarkPdfPlugin =>
  codeToImagePlugin({
    render: ({ lang, value }) => {
      if (lang !== "mermaid") return null;
      const diagram = parse(value);
      const svg = render(diagram).svg;
      // svg-to-pdfkit doesn't read custom properties.
      const properties = new Map<string, string>();
      const substitute = (text: string) =>
        text.replace(
          /var\((--[\w-]+)(?:,([^()]*))?\)/g,
          (m, name: string, fallback?: string) =>
            properties.get(name) ?? fallback ?? m,
        );
      // They are declared in style attributes, whereas other attributes may have texts of the diagram.
      // Values refer only to the properties before them, so they can't refer to themselves.
      for (const [, style] of svg.matchAll(/\sstyle="([^"]*)"/g)) {
        for (const [, name, value] of style!.matchAll(/(--[\w-]+):([^;]*)/g)) {
          properties.set(name!, substitute(value!));
        }
      }
      return {
        // They are in tags, so leave texts as they are, which may contain the same characters.
        image: new TextEncoder().encode(svg.replace(/<[^<>]*>/g, substitute)),
        // the text Mermaid has for screen readers, which not every diagram does
        alt:
          ("accDescr" in diagram && diagram.accDescr) ||
          ("accTitle" in diagram && diagram.accTitle) ||
          diagram.title,
      };
    },
  });
