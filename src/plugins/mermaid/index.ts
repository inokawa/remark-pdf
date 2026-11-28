import { renderMermaidSVG } from "beautiful-mermaid";
import { visit } from "unist-util-visit";
import type { RemarkPdfPlugin } from "../../mdast-util-to-pdf";
import { warnOnce } from "../../utils";

const mixColors = (a: string, percent: number, b: string): string =>
  "#" +
  [1, 3, 5]
    .map((i) =>
      Math.round(
        (parseInt(a.slice(i, i + 2), 16) * percent +
          parseInt(b.slice(i, i + 2), 16) * (100 - percent)) /
          100,
      )
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");

// svg-to-pdfkit reads neither custom properties, color-mix() nor
// orient="auto-start-reverse"
const toPdfkitSvg = (svg: string): string => {
  const properties = new Map(
    Array.from(svg.matchAll(/(--[\w-]+):\s*([^;"]+)/g), (m) => [
      m[1]!,
      m[2]!.trim(),
    ]),
  );
  for (let prev = ""; prev !== svg;) {
    prev = svg;
    svg = svg
      .replace(
        /var\((--[\w-]+)(?:,\s*([^()]*))?\)/g,
        (m, name: string, fallback?: string) =>
          properties.get(name) ?? fallback ?? m,
      )
      .replace(
        /color-mix\(in srgb, (#\w{6}) (\d+)%, (#\w{6})(?: \d+%)?\)/g,
        (_, a: string, percent: string, b: string) => mixColors(a, +percent, b),
      );
  }
  // a copy for the start of lines, turned half round within the box
  // svg-to-pdfkit clips markers to
  return svg
    .replace(
      /<marker id="([^"]*)" markerWidth="([\d.]+)" markerHeight="([\d.]+)" refX="([\d.]+)" refY="([\d.]+)" orient="auto-start-reverse">([\s\S]*?)<\/marker>/g,
      (
        marker,
        id: string,
        w: string,
        h: string,
        x: string,
        y: string,
        body: string,
      ) =>
        marker.replace("auto-start-reverse", "auto") +
        `<marker id="${id}-start" markerWidth="${w}" markerHeight="${h}" refX="${+w - +x}" refY="${+h - +y}" orient="auto">` +
        `<g transform="rotate(180 ${+w / 2} ${+h / 2})">${body}</g></marker>`,
    )
    .replace(
      /marker-start="url\(#([^)]*)\)"/g,
      'marker-start="url(#$1-start)"',
    );
};

// NUL can't be in urls of Markdown, so the keys don't conflict with images in the document.
const PREFIX = "\0mermaid\0";

/**
 * A plugin to render Mermaid inside "code" nodes with "mermaid" language, with
 * [beautiful-mermaid](https://github.com/lukilabs/beautiful-mermaid).
 *
 * Flowcharts, state diagrams, sequence diagrams, class diagrams, ER diagrams
 * and XY charts are drawn as vector graphics in the fonts of the document.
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
        const svg = toPdfkitSvg(renderMermaidSVG(source));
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
