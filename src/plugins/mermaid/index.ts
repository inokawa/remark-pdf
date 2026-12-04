import { parse, render } from "pele";
import type { RemarkPdfPlugin } from "../../mdast-util-to-pdf";
import { codeToImagePlugin } from "../code-to-image";

/**
 * A plugin to render Mermaid inside "code" nodes with "mermaid" language, with [pele](https://github.com/obsidianmd/pele), as vector graphics in the fonts of the document.
 */
export const mermaidPlugin = (): RemarkPdfPlugin =>
  codeToImagePlugin({
    render: ({ lang, value }) => {
      if (lang !== "mermaid") return null;
      const diagram = parse(value);
      let svg = render(diagram).svg;
      // svg-to-pdfkit doesn't read custom properties.
      // They are in tags, so leave texts as they are, which may contain the same characters.
      const tags = /<[^<>]*>/g;
      const properties = new Map(
        Array.from(
          svg
            .match(tags)!
            .join("")
            .matchAll(/(--[\w-]+):([^;"]+)/g),
          (m) => [m[1]!, m[2]!],
        ),
      );
      for (let prev = ""; prev !== svg;) {
        prev = svg;
        svg = svg.replace(tags, (tag) =>
          tag.replace(
            /var\((--[\w-]+)(?:,([^()]*))?\)/g,
            (m, name: string, fallback?: string) =>
              properties.get(name) ?? fallback ?? m,
          ),
        );
      }
      return {
        image: new TextEncoder().encode(svg),
        // the text Mermaid has for screen readers, which not every diagram does
        alt:
          ("accDescr" in diagram && diagram.accDescr) ||
          ("accTitle" in diagram && diagram.accTitle) ||
          diagram.title,
      };
    },
  });
