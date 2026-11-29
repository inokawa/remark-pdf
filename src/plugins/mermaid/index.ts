import { render } from "pele";
import { visit } from "unist-util-visit";
import type { RemarkPdfPlugin } from "../../mdast-util-to-pdf";
import { warnOnce } from "../../utils";

// NUL can't be in urls of Markdown, so the keys don't conflict with images in the document.
const PREFIX = "\0mermaid\0";

/**
 * A plugin to render Mermaid inside "code" nodes with "mermaid" language, with
 * [pele](https://github.com/obsidianmd/pele), as vector graphics in the fonts
 * of the document.
 */
export const mermaidPlugin = (): RemarkPdfPlugin => {
  return async ({ root, images, readImage }) => {
    const sources = new Set<string>();
    visit(root, "code", (node) => {
      if (node.lang === "mermaid") {
        sources.add(node.value);
      }
    });
    for (const source of sources) {
      try {
        let svg = render(source).svg;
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
        const image = await readImage(new TextEncoder().encode(svg), source);
        if (image) {
          images.set(PREFIX + source, image);
        }
      } catch (e) {
        warnOnce(`Failed to render mermaid: ${e}`);
      }
    }

    return {
      code: (node) => {
        const src = PREFIX + node.value;
        return node.lang === "mermaid" && images.has(src)
          ? {
              type: "element",
              tagName: "div",
              properties: {},
              children: [
                {
                  type: "element",
                  tagName: "img",
                  properties: { src },
                  children: [],
                },
              ],
            }
          : null;
      },
    };
  };
};
