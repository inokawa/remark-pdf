import type * as hast from "hast";
import type * as mdast from "mdast";
import {
  createHighlighter,
  type BundledLanguage,
  type BundledTheme,
  type Highlighter,
} from "shiki";
import { visit } from "unist-util-visit";
import type { RemarkPdfPlugin } from "../../mdast-util-to-pdf.js";
import { CODE_BLOCK_CLASS } from "../../styles.js";
import { warn } from "../../utils.js";

export interface ShikiPluginOptions {
  /**
   * https://shiki.style/themes
   */
  theme: BundledTheme;
}

/**
 * A plugin to render "code" nodes, with syntax highlighting powered by shiki.
 */
export const shikiPlugin = ({ theme }: ShikiPluginOptions): RemarkPdfPlugin => {
  let highlighter: Promise<Highlighter> | undefined;

  return async ({ root, file }) => {
    const langs = new Map<string, mdast.Code>();
    visit(root, "code", (node) => {
      if (node.lang) {
        langs.set(node.lang, node);
      }
    });
    const loaded = await (highlighter ??= createHighlighter({
      themes: [theme],
      langs: [],
    }));
    await Promise.all(
      Array.from(langs, async ([lang, node]) => {
        try {
          await loaded.loadLanguage(lang as BundledLanguage);
        } catch (e) {
          // falling back to plain code
          warn(file, String(e), node);
        }
      }),
    );

    return {
      code: ({ lang, value }) => {
        if (!lang || !loaded.getLoadedLanguages().includes(lang)) {
          return null;
        }
        const pre = loaded.codeToHast(value, { lang, theme })
          .children[0] as hast.Element;
        pre.properties["className"] = [CODE_BLOCK_CLASS];
        return pre;
      },
    };
  };
};
