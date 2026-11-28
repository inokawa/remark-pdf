import type * as hast from "hast";
import {
  createHighlighter,
  type BundledLanguage,
  type BundledTheme,
  type Highlighter,
} from "shiki";
import { visit } from "unist-util-visit";
import type { RemarkPdfPlugin } from "../../mdast-util-to-pdf";
import { warnOnce } from "../../utils";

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

  return async ({ root }) => {
    const langs = new Set<string>();
    visit(root, "code", ({ lang }) => {
      if (lang) {
        langs.add(lang);
      }
    });
    const loaded = await (highlighter ??= createHighlighter({
      themes: [theme],
      langs: [],
    }));
    await Promise.all(
      Array.from(langs, async (lang) => {
        try {
          await loaded.loadLanguage(lang as BundledLanguage);
        } catch (e) {
          // falling back to plain code
          warnOnce(String(e));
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
        // the room around the code in the background
        pre.properties["style"] += ";padding:8px";
        return pre;
      },
    };
  };
};
