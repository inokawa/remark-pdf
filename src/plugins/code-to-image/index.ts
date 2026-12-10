import type * as mdast from "mdast";
import { visit } from "unist-util-visit";
import type { RemarkPdfPlugin } from "../../mdast-util-to-pdf.js";
import { warn } from "../../utils.js";
import { BLOCK_CLASS } from "../../styles.js";

type ImageSource = ArrayBuffer | Uint8Array;

export interface CodeToImagePluginOptions {
  /**
   * A function to render a "code" node to image data, such as PNG and SVG.
   * Images other than PNG, JPEG and SVG are converted with `toPng` of `image` option, like images in the document.
   * Return the image with its `alt` text for screen readers to read it.
   * Return `null` to leave the node to other plugins, for example when its language is not the target.
   */
  render: (
    node: mdast.Code,
  ) => Rendered | null | undefined | Promise<Rendered | null | undefined>;
}

type Rendered = ImageSource | { image: ImageSource; alt?: string };

let instanceCount = 0;

/**
 * A plugin to render "code" nodes as images, such as diagrams and charts written in their own languages.
 */
export const codeToImagePlugin = ({
  render,
}: CodeToImagePluginOptions): RemarkPdfPlugin => {
  // NUL can't be in urls of Markdown, so the keys don't conflict with images in the document.
  const prefix = `\0code-to-image-${instanceCount++}\0`;
  const keyOf = ({ lang, meta, value }: mdast.Code): string =>
    prefix + JSON.stringify([lang, meta, value]);

  return async ({ root, file, images, readImage }) => {
    const alts = new Map<string, string | undefined>();
    const promises: Promise<void>[] = [];
    visit(root, "code", (node) => {
      const key = keyOf(node);
      if (images.has(key)) {
        return;
      }
      images.set(key, null);

      promises.push(
        (async () => {
          const name = `${node.lang ?? ""} code`;
          let rendered: Rendered | null | undefined;
          try {
            rendered = await render(node);
          } catch (e) {
            warn(file, `Failed to render ${name}: ${e}`, node);
            return;
          }
          if (rendered == null) {
            return;
          }
          const { image: source, alt } =
            "image" in rendered ? rendered : { image: rendered };
          const image = await readImage(source, name);
          if (image) {
            images.set(key, image);
            alts.set(key, alt);
          }
        })(),
      );
    });

    await Promise.all(promises);

    return {
      code: (node, ctx) => {
        const key = keyOf(node);
        if (!images.get(key)) {
          return null;
        }
        // a block, which a tight list item doesn't unwrap as a p
        return {
          type: "element",
          tagName: "div",
          properties: { className: [BLOCK_CLASS] },
          children: ctx.render([
            { type: "image", url: key, alt: alts.get(key) },
          ]),
        };
      },
    };
  };
};
