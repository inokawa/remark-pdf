import { describe, it, expect } from "vitest";
import * as fs from "fs/promises";
import path from "path";
import { inflateSync } from "node:zlib";
import { unified } from "unified";
import markdown from "remark-parse";
import gfm from "remark-gfm";
import frontmatter from "remark-frontmatter";
import math from "remark-math";
import pdf, { type PdfOptions } from "./plugin.js";
import { latexPlugin } from "./plugins/latex/index.js";
import { shikiPlugin } from "./plugins/shiki/index.js";
import { mermaidPlugin } from "./plugins/mermaid/index.js";
import { codeToImagePlugin } from "./plugins/code-to-image/index.js";
import {
  toMatchImageSnapshot,
  type MatchImageSnapshotOptions,
} from "jest-image-snapshot";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import type { TextItem } from "pdfjs-dist/types/src/display/api.js";
import { createValidator } from "@typfolio/verapdf-wasm";

const fixturesDir = path.join(__dirname, "../fixtures");

declare module "vitest" {
  interface Matchers<R, T> {
    toMatchImageSnapshot(options?: MatchImageSnapshotOptions): R;
  }
}

expect.extend({ toMatchImageSnapshot });

const pdfjsDir = path.join(__dirname, "../node_modules/pdfjs-dist");

async function* pdfToImage(buffer: Uint8Array): AsyncGenerator<Buffer> {
  const pdf = await pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    standardFontDataUrl: `${pdfjsDir}/standard_fonts/`,
    wasmUrl: `${pdfjsDir}/wasm/`,
    cMapUrl: `${pdfjsDir}/cmaps/`,
  }).promise;
  // not typed by pdf.js, a canvas of @napi-rs/canvas on Node.js
  const canvasFactory = pdf.canvasFactory as {
    create(
      width: number,
      height: number,
    ): {
      canvas: HTMLCanvasElement & { toBuffer(type: "image/png"): Buffer };
    };
  };
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: 1 });
    const { canvas } = canvasFactory.create(viewport.width, viewport.height);
    await page.render({ canvas, viewport }).promise;
    yield canvas.toBuffer("image/png");
  }
}

const getPdfText = async (buffer: Uint8Array): Promise<string> => {
  // pdfjs may detach the given buffer, so pass a copy
  const pdf = await pdfjsLib.getDocument({ data: buffer.slice() }).promise;
  return (
    await Promise.all(
      Array.from({ length: pdf.numPages }).map(async (_, i) => {
        const page = await pdf.getPage(i + 1);
        const content = await page.getTextContent();
        return content.items
          .filter((i) => "str" in i)
          .map((i) => i.str + (i.hasEOL ? "\n" : ""))
          .join("");
      }),
    )
  ).join("\n");
};

// Links per page, with internal ones resolved to the page and top of their
// destinations
const getPdfLinks = async (buffer: Uint8Array): Promise<string[][]> => {
  const pdf = await pdfjsLib.getDocument({ data: buffer.slice() }).promise;
  return Promise.all(
    Array.from({ length: pdf.numPages }).map(async (_, i) => {
      const page = await pdf.getPage(i + 1);
      const annotations = await page.getAnnotations();
      return Promise.all(
        annotations
          .filter((a) => a.subtype === "Link")
          .map(async (a) => {
            if (a.url) {
              return a.url as string;
            }
            const dest =
              typeof a.dest === "string"
                ? await pdf.getDestination(a.dest)
                : a.dest;
            if (!dest) {
              return `#${a.dest} (missing)`;
            }
            const pageIndex = await pdf.getPageIndex(dest[0]);
            return `#${a.dest} -> page ${pageIndex + 1}, top ${Math.round(dest[3])}`;
          }),
      );
    }),
  );
};

// The structure tree of each page: `#` is content, however many pieces of it,
// and `{}` the text of MathML
const getPdfStructure = async (buffer: Uint8Array): Promise<string[]> => {
  const pdf = await pdfjsLib.getDocument({ data: buffer.slice() }).promise;
  type Node = {
    role?: string;
    alt?: string;
    mathML?: string;
    type?: string;
    children?: Node[];
  };
  const toString = (node: Node): string =>
    (node.role
      ? node.role +
        (node.alt ? `[${node.alt}]` : "") +
        (node.mathML ? `{${node.mathML.replace(/<[^>]*>|\s/g, "")}}` : "")
      : node.type === "content"
        ? "#"
        : node.type) +
    (node.children?.length
      ? "(" +
        node.children
          .map(toString)
          .filter((child, i, all) => child !== "#" || all[i - 1] !== "#")
          .join(" ") +
        ")"
      : "");
  return Promise.all(
    Array.from({ length: pdf.numPages }).map(async (_, i) => {
      const page = await pdf.getPage(i + 1);
      return toString((await page.getStructTree()) as Node);
    }),
  );
};

// The attributes of the structure elements as written, which pdf.js doesn't
// read all of
const getPdfAttributes = (buffer: Uint8Array): string[] =>
  Array.from(
    Buffer.from(buffer)
      .toString("latin1")
      .replace(
        /stream\r?\n([\s\S]*?)\r?\nendstream/g,
        (stream, data: string) => {
          try {
            return inflateSync(Buffer.from(data, "latin1")).toString("latin1");
          } catch {
            return stream;
          }
        },
      )
      .matchAll(/\/S \/(\w+)\n((?:\/Alt .*\n)?\/(?:A <<[^>]*>>|ID .*))\n/g),
    ([, type, attributes]) =>
      `${type} ${attributes!.replace(/\s+/g, " ").replace(/\.\d+/g, "")}`,
  );

const getPdfOutline = async (buffer: Uint8Array): Promise<string[]> => {
  const pdf = await pdfjsLib.getDocument({ data: buffer.slice() }).promise;
  const lines: string[] = [];
  const walk = async (
    items: Awaited<ReturnType<typeof pdf.getOutline>>,
    indent: string,
  ): Promise<void> => {
    for (const item of items ?? []) {
      const dest = item.dest as unknown[];
      const pageIndex = await pdf.getPageIndex(dest[0] as never);
      const [left, top] = (dest.slice(2, 4) as number[]).map(Math.round);
      lines.push(
        `${indent}${item.title} -> page ${pageIndex + 1}, left ${left}, top ${top}${item.count! > 0 ? ", expanded" : ""}`,
      );
      await walk(item.items, indent + "  ");
    }
  };
  await walk(await pdf.getOutline(), "");
  return lines;
};

const getPdfPageLabels = async (
  buffer: Uint8Array,
): Promise<string[] | null> => {
  const pdf = await pdfjsLib.getDocument({ data: buffer.slice() }).promise;
  return pdf.getPageLabels();
};

// The characters as written, in their order: pdf.js adds none where words are
// apart
const getPdfCharacters = async (buffer: Uint8Array): Promise<string[]> => {
  const pdf = await pdfjsLib.getDocument({ data: buffer.slice() }).promise;
  return Promise.all(
    Array.from({ length: pdf.numPages }).map(async (_, i) => {
      const ops = await (await pdf.getPage(i + 1)).getOperatorList();
      return ops.fnArray
        .flatMap((fn, k) =>
          fn === pdfjsLib.OPS.showText
            ? (ops.argsArray[k][0] as ({ unicode: string } | number)[])
            : [],
        )
        .map((glyph) => (typeof glyph === "number" ? "" : glyph.unicode))
        .join("");
    }),
  );
};

// glyphs as wide as their fonts make them
const getPdfTextRight = async (buffer: Uint8Array): Promise<number> => {
  const pdf = await pdfjsLib.getDocument({ data: buffer.slice() }).promise;
  let right = 0;
  for (let i = 1; i <= pdf.numPages; i++) {
    const ops = await (await pdf.getPage(i)).getOperatorList();
    let x = 0;
    let size = 0;
    let spacing = 0;
    ops.fnArray.forEach((fn, k) => {
      const args = ops.argsArray[k];
      if (fn === pdfjsLib.OPS.setTextMatrix) {
        x = args[0][4];
      } else if (fn === pdfjsLib.OPS.setFont) {
        size = args[1];
      } else if (fn === pdfjsLib.OPS.setCharSpacing) {
        spacing = args[0];
      } else if (fn === pdfjsLib.OPS.restore) {
        spacing = 0;
      } else if (fn === pdfjsLib.OPS.showText) {
        const width = (args[0] as ({ width: number } | number)[]).reduce(
          (acc: number, g) =>
            acc +
            (typeof g === "number" ? -g : g.width + (spacing / size) * 1000),
          0,
        );
        right = Math.max(right, x + (width / 1000) * size);
      }
    });
  }
  return right;
};

const getPdfMarkedContents = async (buffer: Uint8Array): Promise<string[]> => {
  const pdf = await pdfjsLib.getDocument({ data: buffer.slice() }).promise;
  const tags: string[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const ops = await (await pdf.getPage(i)).getOperatorList();
    ops.fnArray.forEach((fn, k) => {
      if (fn === pdfjsLib.OPS.beginMarkedContent) {
        tags.push(ops.argsArray[k][0].name);
      }
    });
  }
  return tags;
};

const dummyImage = async (): Promise<ArrayBuffer> => {
  const img = await fs.readFile(path.join(fixturesDir, "images/img.png"));

  return img.buffer;
};

describe("e2e", () => {
  const processor = (options: PdfOptions = {}) => {
    return unified()
      .use(markdown)
      .use(gfm)
      .use(frontmatter, ["yaml", "toml"])
      .use(math)
      .use(pdf, {
        image: { load: dummyImage },
        // the fixtures place their page breaks by it
        margin: 40,
        ...options,
      });
  };

  it("article", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "article.md"));
    const file = await processor().process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
    expect(await getPdfStructure(generated)).toMatchSnapshot();
  });

  it("lorem", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "lorem.md"));
    const file = await processor().process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("page sizes", async () => {
    for (const size of ["LETTER", [200, 100]] satisfies PdfOptions["size"][]) {
      // with the default margin, of the size
      const doc = await processor({ size, margin: undefined }).process("a");
      const generated = doc.value as Uint8Array;
      for await (const page of await pdfToImage(generated)) {
        expect(page).toMatchImageSnapshot();
      }
    }
  });

  it("headings by the font size", async () => {
    const doc = await processor({
      styles: { default: { fontSize: 24 } },
      size: "A6",
    }).process("# Heading 1\n\ntext\n\n###### Heading 6\n\ntext");
    for await (const page of await pdfToImage(doc.value as Uint8Array)) {
      expect(page).toMatchImageSnapshot();
    }
  });

  it("lorem spacing", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "lorem.md"));
    const file = await processor({ spacing: 1 }).process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("makurano", async () => {
    const font = await fs.readFile(
      path.join(fixturesDir, "fonts/ipaexg00401/ipaexg.ttf"),
    );
    const md = await fs.readFile(path.join(fixturesDir, "makurano.md"));
    const file = await processor({
      fonts: [{ name: "ipa", normal: font }],
    }).process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("break", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "break.md"));
    const file = await processor().process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("break with thematicBreak line", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "break.md"));
    const file = await processor({ thematicBreak: "line" }).process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("footnotes", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "footnotes.md"));
    // small enough for the notes to be split across the pages
    const file = await processor({ size: "A7" }).process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
    expect(await getPdfLinks(generated)).toMatchSnapshot();
    expect(await getPdfStructure(generated)).toMatchSnapshot();
    expect(await getPdfOutline(generated)).toMatchSnapshot();
  });

  it("footnotes as endnotes", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "footnotes.md"));
    const file = await processor({ footnotes: "endnote" }).process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
    expect(await getPdfLinks(generated)).toMatchSnapshot();
    expect(await getPdfStructure(generated)).toMatchSnapshot();
  });

  describe("font fallback", () => {
    const ipa = "ipaexg00401/ipaexg.ttf";
    const hebrew = "NotoSansHebrew/NotoSansHebrew-Regular.ttf";
    it.each([
      ["standard", ["Helvetica"]],
      ["custom", [ipa]],
      ["standard to custom", ["Helvetica", ipa, hebrew, "Courier"]],
      // not to Symbol, which has other characters at the codes of letters
      ["custom to standard", [hebrew, "Symbol", "Helvetica"]],
    ] as const)("%s", async (_, fonts) => {
      const md = await fs.readFile(path.join(fixturesDir, "font-fallback.md"));
      const svg = await fs.readFile(path.join(fixturesDir, "images/text.svg"));
      const readFont = (font: string) =>
        fs.readFile(path.join(fixturesDir, "fonts", font));
      const file = await processor({
        fonts: await Promise.all(
          fonts.map(async (font) =>
            font === ipa || font === hebrew
              ? {
                  name: font,
                  normal: await readFont(font),
                  // a bold without most characters of the normal
                  bold: font === ipa ? await readFont(hebrew) : undefined,
                }
              : font,
          ),
        ),
        styles: { code: { font: "Courier" }, inlineCode: { font: "Courier" } },
        pageNumbers: true,
        image: { load: async () => svg },
      }).process(md);
      const generated = file.value as Uint8Array;
      for await (const page of await pdfToImage(generated)) {
        expect(page).toMatchImageSnapshot();
      }
      expect(await getPdfText(generated)).toMatchSnapshot();
      expect(file.messages.map((m) => m.reason)).toMatchSnapshot();
    });
  });

  it("heading", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "heading.md"));
    const file = await processor().process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("paragraph", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "paragraph.md"));
    const file = await processor().process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("decoration", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "decoration.md"));
    const file = await processor().process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("link", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "link.md"));
    const file = await processor().process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfLinks(generated)).toEqual([
      [
        "https://github.com/",
        "#header -> page 1, top 802",
        "https://example.com/",
        "https://example.com/blocks",
        "https://example.com/blocks",
      ],
    ]);
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("link heading", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "link-heading.md"));
    const file = await processor().process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
    expect(await getPdfLinks(generated)).toMatchSnapshot();
  });

  it("quotes in quotes", async () => {
    // in a section, as tagged PDF has no quote right in a quote
    const file = await processor().process("> a\n>\n> > b");
    expect(await getPdfStructure(file.value as Uint8Array)).toEqual([
      "Root(Document(BlockQuote(P(#) Sect(BlockQuote(P(#))))))",
    ]);
  });

  it("footnote references in links", async () => {
    // in a reference, as tagged PDF has no link right in a link
    const file = await processor().process(
      "[a[^1]](https://example.com)\n\n[^1]: b",
    );
    expect(await getPdfStructure(file.value as Uint8Array)).toEqual([
      "Root(Document(P(Link(# Reference(Link(# annotation)) annotation)) Note(Lbl(#) P(#))))",
    ]);
  });

  it("tables with empty cells", async () => {
    // every row has all its cells
    const file = await processor().process(
      "| a | b |\n| - | - |\n| x |\n|  |  |",
    );
    expect(await getPdfStructure(file.value as Uint8Array)).toEqual([
      "Root(Document(Table(TR(TH(#) TH(#)) TR(TD(#) TD) TR(TD TD))))",
    ]);
  });

  it("link descriptions", async () => {
    // the text of the link, the alt of its image, or else the url
    const file = await processor().process(
      "[a](https://example.com/a) [![alt](img.png)](https://example.com/b) [![](img.png)](https://example.com/c)",
    );
    const pdf = await pdfjsLib.getDocument({
      data: (file.value as Uint8Array).slice(),
    }).promise;
    const annotations = await (await pdf.getPage(1)).getAnnotations();
    expect(annotations.map((a) => a.contentsObj.str)).toEqual([
      "a",
      "alt",
      "https://example.com/c",
    ]);
  });

  it("table borders", async () => {
    // decoration, which isn't content of the document
    const file = await processor().process("| a |\n| - |");
    expect(await getPdfMarkedContents(file.value as Uint8Array)).toEqual([
      "Artifact",
    ]);
  });

  it("images without alt", async () => {
    // decoration, which isn't in the structure, with a warning in case it isn't
    const file = await processor().process("![](img.png)");
    const generated = file.value as Uint8Array;
    expect(await getPdfStructure(generated)).toEqual(["Root"]);
    expect(await getPdfMarkedContents(generated)).toEqual(["Artifact"]);
    expect(file.messages.map(String)).toEqual([
      "1:1: Images without alt text are skipped by screen readers, as decoration: 1",
    ]);
  });

  it("metadata", async () => {
    const file = await processor({
      title: "Title",
      author: "Author",
      lang: "ja",
    }).process("a");
    const pdf = await pdfjsLib.getDocument({ data: file.value as Uint8Array })
      .promise;
    const { info, metadata } = await pdf.getMetadata();
    expect(info).toMatchObject({
      Title: "Title",
      Author: "Author",
      Language: "ja",
      Creator: "remark-pdf",
      Producer: "PDFKit",
    });
    expect(metadata?.get("xmp:creatortool")).toBe("remark-pdf");
    expect(metadata?.get("dc:creator")).toEqual(["Author"]);
    expect(await pdf.getViewerPreferences()).toEqual(
      new Map([["DisplayDocTitle", true]]),
    );

    // an empty title is none
    const untitled = await pdfjsLib.getDocument({
      data: (await processor({ title: "" }).process("a")).value as Uint8Array,
    }).promise;
    expect((await untitled.getMetadata()).info).not.toHaveProperty("Title");
    expect(await untitled.getViewerPreferences()).toBeNull();

    await expect(
      processor({ lang: "in English" }).process("a"),
    ).rejects.toThrow(
      'The lang option isn\'t a language tag such as "en": in English',
    );
  });

  it("PDF/A and PDF/UA declared only for a document that conforms", async () => {
    // declared for a document that conforms to them, or else warned about
    const font = await fs.readFile(
      path.join(fixturesDir, "fonts/ipaexg00401/ipaexg.ttf"),
    );
    const fonts = [{ name: "ipa", normal: font }];
    const declare = async (md: string, options: PdfOptions) => {
      const file = await processor(options).process(md);
      const pdf = await pdfjsLib.getDocument({
        data: (file.value as Uint8Array).slice(),
      }).promise;
      const { metadata } = await pdf.getMetadata();
      return {
        declared: ["pdfaid:part", "pdfaid:conformance", "pdfuaid:part"].map(
          (name) => metadata?.get(name) ?? null,
        ),
        warned: file.messages.map((m) => m.reason),
      };
    };
    expect(await declare("# a", { fonts })).toEqual({
      declared: [null, null, null],
      warned: [],
    });
    expect(
      await declare("# a", {
        standards: ["PDF/A-2a", "PDF/UA-1"],
        fonts,
        title: "a",
        lang: "en",
      }),
    ).toEqual({ declared: ["2", "A", "1"], warned: [] });
    expect(
      await declare("## a", {
        standards: ["PDF/UA-1", "PDF/A-3a"],
        fonts,
        title: "a",
        lang: "en",
      }),
    ).toEqual({
      declared: ["3", "A", null],
      warned: [
        "Not declared PDF/UA-1: headings don't start at h1 or skip levels",
      ],
    });
    // a heading without content isn't in the structure
    expect(
      await declare("#\n\n## a", {
        standards: ["PDF/UA-1"],
        fonts,
        title: "a",
        lang: "en",
      }),
    ).toEqual({
      declared: [null, null, null],
      warned: [
        "Not declared PDF/UA-1: headings don't start at h1 or skip levels",
      ],
    });
    // declared, as an image may be decoration
    expect(
      await declare("# a\n\n![](a.png) ![](b.png) ![c](c.png)", {
        standards: ["PDF/UA-1"],
        fonts,
        title: "a",
        lang: "en",
      }),
    ).toEqual({
      declared: [null, null, "1"],
      warned: [
        "Images without alt text are skipped by screen readers, as decoration: 2",
      ],
    });
  });

  it("PDF/A and PDF/UA without the options they require", async () => {
    const font = await fs.readFile(
      path.join(fixturesDir, "fonts/ipaexg00401/ipaexg.ttf"),
    );
    const fonts = [{ name: "ipa", normal: font }];
    await expect(
      processor({ standards: ["PDF/A-2a"] }).process("a"),
    ).rejects.toThrow("PDF/A-2a requires custom fonts, which can be embedded");
    await expect(
      processor({
        standards: ["PDF/A-2a", "PDF/UA-1"],
        title: "a",
        lang: "en",
      }).process("a"),
    ).rejects.toThrow(
      "PDF/A-2a and PDF/UA-1 require custom fonts, which can be embedded",
    );
    await expect(
      processor({ standards: ["PDF/UA-1"], fonts, title: "a" }).process("a"),
    ).rejects.toThrow("PDF/UA-1 requires the title and lang options");
    await expect(
      processor({
        standards: ["PDF/UA-1"],
        fonts,
        title: "",
        lang: "en",
      }).process("a"),
    ).rejects.toThrow("PDF/UA-1 requires the title and lang options");
    await expect(
      processor({
        standards: ["pdf/ua-1" as "PDF/UA-1"],
        fonts,
        title: "a",
        lang: "en",
      }).process("a"),
    ).rejects.toThrow(
      "The standards can be PDF/UA-1 and one of PDF/A-2a and PDF/A-3a: pdf/ua-1",
    );
    await expect(
      processor({ standards: ["PDF/A-2a", "PDF/A-3a"], fonts }).process("a"),
    ).rejects.toThrow(
      "The standards can be PDF/UA-1 and one of PDF/A-2a and PDF/A-3a: PDF/A-2a, PDF/A-3a",
    );
  });

  it("outline", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "outline.md"));
    const file = await processor().process(md);
    const generated = file.value as Uint8Array;
    expect(await getPdfOutline(generated)).toMatchSnapshot();
  });

  it("image", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "image.md"));
    const file = await processor().process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("svg", async () => {
    const file = await processor({
      image: {
        load: async () => {
          const img = await fs.readFile(
            path.join(fixturesDir, "images/tiger.svg"),
          );
          return img.buffer;
        },
      },
    }).process(`svg ![tiger](image.svg) test`);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("image load failure", async () => {
    const file = await processor({
      image: {
        load: async () => {
          throw new Error("404");
        },
      },
    }).process(`a ![image](missing.png) b`);
    // the description of the image is kept
    expect(await getPdfText(file.value as Uint8Array)).toBe("a image b");
    expect(file.messages.map(String)).toEqual([
      "1:3-1:24: Failed to load image: missing.png Error: 404",
    ]);
  });

  it("image not enabled", async () => {
    // images are not loaded, keeping their descriptions
    const file = await unified()
      .use(markdown)
      .use(pdf)
      .process(`a ![image](a.png) ![](b.png) b`);
    expect(await getPdfText(file.value as Uint8Array)).toBe("a image b");
  });

  it("unreadable image", async () => {
    const file = await processor({
      image: { load: async () => new Uint8Array([1, 2, 3]) },
    }).process("![a](a.png) b");
    expect(await getPdfText(file.value as Uint8Array)).toBe("a b");
    expect(file.messages).toHaveLength(1);
  });

  it("nodes not supported without plugins", async () => {
    // printed as text or dropped, reported at each node
    const file = await processor().process("---\na: 1\n---\n\n$a$ $b$");
    expect(await getPdfText(file.value as Uint8Array)).toBe("a b");
    expect(file.messages.map(String)).toEqual([
      "1:1-3:4: yaml node is not supported without plugins.",
      "5:1-5:4: inlineMath node is not supported without plugins, falling back to text.",
      "5:5-5:8: inlineMath node is not supported without plugins, falling back to text.",
    ]);
    expect(new Set(file.messages.map((m) => m.source))).toEqual(
      new Set(["remark-pdf"]),
    );
  });

  it("image loaded with file", async () => {
    const files: (string | undefined)[] = [];
    const file = await processor({
      image: {
        // a view of a larger buffer, as Node.js Buffer may be
        load: async (_, file) => {
          files.push(file.path);
          const img = await fs.readFile(
            path.join(fixturesDir, "images/img.png"),
          );
          const pool = new Uint8Array(img.byteLength + 16);
          pool.set(img, 8);
          return pool.subarray(8, 8 + img.byteLength);
        },
      },
    }).process({ path: "/docs/input.md", value: "![a](a.png)" });
    expect(files).toEqual(["/docs/input.md"]);
    const pdf = Buffer.from(file.value as Uint8Array).toString("latin1");
    expect(pdf.match(/\/Subtype \/Image/g)).toHaveLength(1);
  });

  it("image converted to png", async () => {
    // a 1x1 gif
    const gif = Uint8Array.from(
      atob("R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw=="),
      (c) => c.charCodeAt(0),
    );
    const png = await fs.readFile(path.join(fixturesDir, "images/img.png"));
    const without = await processor({
      image: { load: async () => gif },
    }).process("![a](a.gif) b");
    expect(await getPdfText(without.value as Uint8Array)).toBe("a b");

    const converted: { width: number; height: number }[] = [];
    const file = await processor({
      image: {
        load: async () => gif,
        toPng: async ({ width, height }) => {
          converted.push({ width, height });
          // Node.js Buffer as is
          return png;
        },
      },
    }).process("![a](a.gif) b");
    expect(converted).toEqual([{ width: 1, height: 1 }]);
    expect(await getPdfText(file.value as Uint8Array)).toBe("b");
    const pdf = Buffer.from(file.value as Uint8Array).toString("latin1");
    expect(pdf.match(/\/Subtype \/Image/g)).toHaveLength(1);
  });

  it("jpeg with exif orientation", async () => {
    // 40x20 px rotated by 90 degrees, shown as 20x40 px with the blue side up
    const file = await processor({
      image: {
        load: () =>
          fs.readFile(path.join(fixturesDir, "images/orientation6.jpg")),
      },
    }).process("a ![rotated](rotated.jpg) b");
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
  });

  it("list-bullet", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "list-bullet.md"));
    const file = await processor().process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("list-ordered", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "list-ordered.md"));
    const file = await processor().process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("list-task", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "list-task.md"));
    const file = await processor().process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
    expect(await getPdfStructure(generated)).toMatchSnapshot();
  });

  it("code", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "code.md"));
    const file = await processor().process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("frontmatter", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "frontmatter.md"));
    const file = await processor().process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("math", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "math.md"));
    const file = await processor().process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("latex", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "latex.md"));
    const file = await processor().process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("math with latexPlugin", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "math.md"));
    const file = await processor({
      plugins: [latexPlugin()],
      // of math printed as text, not of its images
      styles: { code: { fontSize: 40 } },
    }).process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
    expect(await getPdfStructure(generated)).toMatchSnapshot();
    expect(file.messages.map((m) => m.reason)).toEqual([
      "Failed to render LaTeX, falling back to text: Undefined control sequence \\f",
      "Failed to render LaTeX, falling back to text: Misplaced &",
    ]);
  });

  it("latex with latexPlugin", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "latex.md"));
    const file = await processor({ plugins: [latexPlugin()] }).process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    // math is drawn as paths, not as text
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("plugins in their order", async () => {
    // each leaves the nodes it doesn't render to the next, and the last to
    // remark-pdf
    const file = await processor({
      plugins: [
        async () => ({
          code: (node, ctx) =>
            node.lang === "a"
              ? {
                  type: "element",
                  tagName: "p",
                  properties: {},
                  children: ctx.render([{ type: "text", value: "first" }]),
                }
              : null,
        }),
        async () => ({
          code: (node, ctx) =>
            node.lang === "a" || node.lang === "b"
              ? {
                  type: "element",
                  tagName: "p",
                  properties: {},
                  children: ctx.render([{ type: "text", value: "second" }]),
                }
              : null,
        }),
      ],
    }).process("```a\nA\n```\n\n```b\nB\n```\n\n```c\nC\n```");
    expect(await getPdfText(file.value as Uint8Array)).toBe("first\nsecond\nC");
  });

  it("images set by plugins", async () => {
    // drawn instead of loaded, at their size
    const file = await processor({
      image: {
        load: async () => {
          throw new Error("404");
        },
      },
      plugins: [
        async ({ images }) => {
          images.set("a.svg", {
            type: "svg",
            data: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="blue"/></svg>',
            width: 200,
            height: 50,
          });
          return {};
        },
      ],
    }).process("a ![a](a.svg) b");
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
  });

  it("images in svg only of data URIs", async () => {
    const png = path.join(fixturesDir, "images/img.png");
    const data = (await fs.readFile(png)).toString("base64");
    const file = await processor({
      plugins: [
        async ({ images }) => {
          images.set("a.svg", {
            type: "svg",
            data: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><image href="${png}" width="50" height="50"/><image href="data:image/png;base64,${data}" width="50" height="50"/></svg>`,
            width: 100,
            height: 100,
          });
          return {};
        },
      ],
    }).process("![a](a.svg)");
    const pdfDoc = await pdfjsLib.getDocument({
      data: (file.value as Uint8Array).slice(),
    }).promise;
    const { fnArray } = await (await pdfDoc.getPage(1)).getOperatorList();
    // not the file at the path
    expect(
      fnArray.filter((fn) => fn === pdfjsLib.OPS.paintImageXObject),
    ).toHaveLength(1);
  });

  it("images set by plugins at urls html encodes", async () => {
    // keyed by the url of the markdown, which hast percent-encodes
    const file = await processor({
      image: {
        load: async () => {
          throw new Error("404");
        },
      },
      plugins: [
        async ({ images }) => {
          images.set("図 1.svg", {
            type: "svg",
            data: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="blue"/></svg>',
            width: 200,
            height: 50,
          });
          return {};
        },
      ],
    }).process("a ![alt](<図 1.svg>) b");
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("html", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "html.md"));
    const file = await processor({
      fonts: ["Helvetica", "Courier"],
      styles: { inlineCode: { color: "red" } },
    }).process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
    expect(await getPdfOutline(generated)).toMatchSnapshot();
    expect(await getPdfLinks(generated)).toMatchSnapshot();
  });

  it("cover", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "cover.md"));
    const file = await processor({
      fonts: [
        "Helvetica",
        {
          name: "IPAex",
          normal: await fs.readFile(
            path.join(fixturesDir, "fonts/ipaexg00401/ipaexg.ttf"),
          ),
        },
      ],
    }).process(md);
    for await (const page of await pdfToImage(file.value as Uint8Array)) {
      expect(page).toMatchImageSnapshot();
    }
  });

  it("margins at the top of pages", async () => {
    // the headings' own are only between blocks, and those written are kept
    const file = await processor().process(
      [
        "# a",
        '<p style="break-after: page">text</p>',
        "# b",
        "text",
        '<div style="break-before: page; margin-top: 12pt">',
        "# c",
        "</div>",
        '<div style="break-before: page; margin-trim: block-start"><div style="margin-top: 12pt">',
        "# d",
        "</div></div>",
        "[a](#a) [b](#b) [c](#c) [d](#d)",
      ].join("\n\n"),
    );
    expect((await getPdfLinks(file.value as Uint8Array)).at(-1)).toEqual([
      "#a -> page 1, top 802",
      "#b -> page 2, top 802",
      "#c -> page 3, top 790",
      "#d -> page 4, top 802",
    ]);
  });

  it("cover with toc and page numbers", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "cover-toc.md"));
    const file = await processor({
      cover: true,
      toc: { title: "Contents" },
      pageNumbers: true,
      // the cover page ends with a page break also then
      thematicBreak: "line",
    }).process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
    expect(await getPdfOutline(generated)).toMatchSnapshot();
    expect(await getPdfStructure(generated)).toMatchSnapshot();
    expect(await getPdfPageLabels(generated)).toEqual(["i", "1", "2"]);
    expect(file.messages).toEqual([]);
  });

  it("cover over pages", async () => {
    const file = await processor({ cover: true, pageNumbers: true }).process(
      "a\n\n".repeat(60) + "---\n\nb\n\n---\n\nc",
    );
    const generated = file.value as Uint8Array;
    const pages = await getPdfCharacters(generated);
    expect(pages.map((page) => page.replace(/a+/, "a"))).toEqual([
      "a",
      "a",
      "b1",
      "c2",
    ]);
    expect(await getPdfPageLabels(generated)).toEqual(["i", "ii", "1", "2"]);
  });

  it("cover without a thematic break after it", async () => {
    for (const md of ["# a", "<div>\n\na\n\n---\n\nb\n\n</div>"]) {
      const file = await processor({ cover: true, pageNumbers: true }).process(
        md,
      );
      expect(file.messages.map(({ reason }) => reason)).toEqual([
        "No cover page because there is no thematicBreak after it.",
      ]);
      expect((await getPdfCharacters(file.value as Uint8Array))[0]).toBe("a1");
    }
  });

  it("background at a page break", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "background-break.md"));
    const file = await processor().process(md);
    for await (const page of await pdfToImage(file.value as Uint8Array)) {
      expect(page).toMatchImageSnapshot();
    }
  });

  it("box edges at line breaks", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "box-edges.md"));
    const file = await processor({ size: "A6" }).process(md);
    for await (const page of await pdfToImage(file.value as Uint8Array)) {
      expect(page).toMatchImageSnapshot();
    }
  });
  it("box widths", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "box-widths.md"));
    const file = await processor({
      size: "A6",
      image: { load: dummyImage },
    }).process(md);
    for await (const page of await pdfToImage(file.value as Uint8Array)) {
      expect(page).toMatchImageSnapshot();
    }
  });
  it("table borders", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "table-borders.md"));
    const file = await processor({ size: "A6" }).process(md);
    for await (const page of await pdfToImage(file.value as Uint8Array)) {
      expect(page).toMatchImageSnapshot();
    }
  });
  it("large text in a line", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "line-large.md"));
    const file = await processor({ size: "A6" }).process(md);
    for await (const page of await pdfToImage(file.value as Uint8Array)) {
      expect(page).toMatchImageSnapshot();
    }
  });
  it("box at a page break", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "box-break.md"));
    const file = await processor({ size: "A7" }).process(md);
    for await (const page of await pdfToImage(file.value as Uint8Array)) {
      expect(page).toMatchImageSnapshot();
    }
  });

  it("tag", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "tag.md"));
    const file = await processor().process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("box heights", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "box-heights.md"));
    const file = await processor({ size: "A6" }).process(md);
    for await (const page of await pdfToImage(file.value as Uint8Array)) {
      expect(page).toMatchImageSnapshot();
    }
  });

  it("text-emojis", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "text-emojis.md"));
    const file = await processor({
      textStyle: [[/\p{Extended_Pictographic}/gu, { fontSize: 0 }]],
    }).process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("line layout", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "line-layout.md"));
    const file = await processor().process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfLinks(generated)).toEqual([
      ["https://example.com/"],
      [],
    ]);
    expect(await getPdfText(generated)).toMatchSnapshot();
    // the text, also spaces at the end of lines, within the right margin of
    // the A4 page, the default margin
    expect(await getPdfTextRight(generated)).toBeLessThanOrEqual(595.28 - 40);
    // an image drawn many times is embedded once
    expect(
      Buffer.from(generated)
        .toString("latin1")
        .match(/\/Subtype \/Image/g),
    ).toHaveLength(1);
  });

  it("list layout", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "list-layout.md"));
    const file = await processor().process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("table layout", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "table-layout.md"));
    const file = await processor().process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("table row taller than a page", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "table-row.md"));
    const file = await processor().process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("table header at a page break", async () => {
    const md = await fs.readFile(
      path.join(fixturesDir, "table-header-break.md"),
    );
    const file = await processor({
      // the fixture places the break by its number of paragraphs
      spacing: 0,
    }).process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("table head repeated on the pages of its body", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "table-pages.md"));
    const file = await processor().process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
    // the repeated head is no content of the table, nor a link
    expect(await getPdfStructure(generated)).toMatchSnapshot();
    expect(await getPdfLinks(generated)).toEqual([
      ["https://example.com/"],
      [],
    ]);
  });

  it("table head repeated without the marker of its item", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "table-in-list.md"));
    const file = await processor().process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
    expect(await getPdfStructure(generated)).toMatchSnapshot();
  });

  it("image with what it stays with", async () => {
    // as high as a page with what asks to stay with it
    const pagesOf = async (md: string): Promise<string[]> => {
      const file = await processor({
        size: "A7",
        image: { load: dummyImage },
      }).process(md);
      return getPdfCharacters(file.value as Uint8Array);
    };
    const image = '<img src="a.png" style="width: 100pt; height: 900pt">';
    expect(await pagesOf(`# a\n\n${image}`)).toEqual(["a"]);
    expect(
      await pagesOf(`a\n\n<p style="break-before: avoid">${image}</p>`),
    ).toEqual(["a"]);
    // with a page of its own if nothing does
    expect(await pagesOf(`a\n\n${image}`)).toEqual(["a", ""]);
  });
  it("empty heading at a page break", async () => {
    // A7 without margins is 298pt high; what is before it isn't kept with it
    const file = await processor({ size: "A7", margin: 0 }).process(
      '<div style="height: 250pt; margin: 0">a</div>\n\n<p style="margin: 0">b</p>\n\n#\n\nc<br>d<br>e',
    );
    expect(await getPdfCharacters(file.value as Uint8Array)).toEqual([
      "ab",
      "c d e",
    ]);
    // nor is a page left with nothing but it
    const headings = await processor({ size: "A7", margin: 0 }).process(
      `#\n\n${"# a\n\n".repeat(20)}`,
    );
    expect((await getPdfCharacters(headings.value as Uint8Array))[0]).not.toBe(
      "",
    );
  });
  it("heading at a page break", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "heading-break.md"));
    const file = await processor({
      // the fixture places the break by its number of paragraphs
      spacing: 0,
    }).process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("toc", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "toc.md"));
    const file = await processor({
      toc: { title: "Contents", depth: 4 },
      pageNumbers: true,
      // small, for the table of contents to take pages
      size: "A7",
    }).process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
    expect(await getPdfLinks(generated)).toMatchSnapshot();
    expect(await getPdfStructure(generated)).toMatchSnapshot();
    expect(await getPdfOutline(generated)).toMatchSnapshot();
    // each entry's number is the page its link goes to, as that page's says
    const pdf = await pdfjsLib.getDocument({ data: generated.slice() }).promise;
    const numbersOf = async (page: number): Promise<TextItem[]> =>
      (await (await pdf.getPage(page)).getTextContent()).items.filter(
        (item): item is TextItem => "str" in item && /^\d+$/.test(item.str),
      );
    const entries: (string | undefined)[][] = [];
    // the pages before the first heading
    let end = Infinity;
    for (let i = 1; i < end; i++) {
      const numbers = await numbersOf(i);
      // the last link of an entry is on its last line, with the number
      const links = new Map(
        (await (await pdf.getPage(i)).getAnnotations()).map(
          ({ dest, rect }) => [dest, rect],
        ),
      );
      for (const [dest, [, bottom, , top]] of links) {
        const [ref] = (await pdf.getDestination(dest))!;
        const page = (await pdf.getPageIndex(ref)) + 1;
        end = Math.min(end, page);
        entries.push([
          numbers.find(
            ({ transform }) => transform[5] >= bottom && transform[5] < top,
          )?.str,
          String(page),
          (await numbersOf(page)).at(-1)?.str,
        ]);
      }
    }
    expect(entries).toHaveLength(9);
    for (const [printed, page, footer] of entries) {
      expect(printed).toBe(page);
      expect(footer).toBe(page);
    }
  });

  it("heading pages", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "heading-pages.md"));
    const file = await processor().process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
    expect(await getPdfOutline(generated)).toMatchSnapshot();
  });

  it("large font", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "list-fonts.md"));
    const file = await processor({
      styles: { default: { fontSize: 40 } },
    }).process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("colors", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "colors.md"));
    const file = await processor({
      thematicBreak: "line",
      textStyle: [
        [/a/g, { color: "rgba(255, 0, 0, 0.5)" }],
        [/b/g, { color: "hsl(120, 100%, 25%)" }],
        [/c/g, { color: "#0000ff80" }],
        [/d/g, { color: "transparent" }],
        [/e/g, { color: "#ff0000" }],
      ],
      styles: {
        default: { color: "#008000" },
        link: { color: "rgba(0, 0, 255, 0.3)" },
        inlineCode: { color: "currentColor" },
      },
    }).process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("font faces", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "font-faces.md"));
    const file = await processor({
      fonts: [
        {
          name: '"a", b',
          normal: await fs.readFile(
            path.join(fixturesDir, "fonts/ipaexg00401/ipaexg.ttf"),
          ),
        },
      ],
      styles: { default: { font: '"a", b' } },
    }).process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("fonts not registered", async () => {
    const file = await processor({
      fonts: ["Helvetica", "Courier"],
      styles: {
        default: { font: "Courier" },
        head1: { font: "Unknown" },
        blockquote: { font: "Unknown" },
      },
    }).process("# a\n\nb\n\n> 1000000. c\n> 1. d");
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("list markers in the font of the list", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "list-fonts.md"));
    const file = await processor({
      fonts: ["Helvetica", "Courier"],
      styles: {
        default: { font: "Courier" },
        blockquote: { font: "Helvetica", fontSize: 24, bold: true },
      },
    }).process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("svg sizes", async () => {
    // drawn at the size of the layout, not at their width and height in px,
    // keeping their own preserveAspectRatio, and shrunk to a page with
    // what stays on it
    const svgs: Record<string, string> = {
      "tall.svg":
        '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="2000"><rect width="200" height="2000" fill="red"/><rect width="100" height="100" fill="blue"/></svg>',
      "none.svg":
        '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100" viewBox="0 0 100 100" aria-label="a > b" preserveAspectRatio="none"><circle cx="50" cy="50" r="50" fill="blue"/></svg>',
      "page.svg":
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 2000"><rect width="50" height="2000" fill="red"/></svg>',
    };
    const file = await processor({
      image: {
        load: async (url) => new TextEncoder().encode(svgs[url]).buffer,
      },
    }).process(
      "a ![tall](tall.svg) b\n\n![stretched](none.svg)\n\nc ![page](page.svg) d\n\n# with its image\n\n![tall](tall.svg)\n\n# with its table\n\n| a | b |\n|--|--|\n| c | ![tall](tall.svg) |\n| d | e |",
    );
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("toc with text styles", async () => {
    const file = await processor({
      toc: true,
      textStyle: [[/\d/g, { color: "#ff0000" }]],
    }).process("# a");
    // the entry and its page number
    expect((await getPdfCharacters(file.value as Uint8Array))[0]).toBe("a2");
  });

  it("decorations propagated, as CSS does", async () => {
    // an inner declaration adds to the outer ones, each in its own color
    const file = await processor({
      styles: { default: { underline: true }, link: { underline: false } },
      textStyle: [[/c/g, { color: "#ff0000", strike: true }]],
    }).process("a [b](https://example.com) c");
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("nested decorations", async () => {
    // both the link's underline and the strike
    const file = await processor().process(
      "[~~a~~](https://example.com) ~~[b](https://example.com)~~",
    );
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
  });

  it("soft hyphens", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "soft-hyphens.md"));
    const file = await processor({ size: "A7", margin: 5 }).process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
    // the hyphens the layout adds aren't text of the document
    expect(await getPdfMarkedContents(generated)).toContain("Artifact");
  });

  it("code styles", async () => {
    // inlineCode applies to code outside code blocks only
    const file = await processor({
      fonts: [
        "Helvetica",
        {
          name: "ipa",
          normal: await fs.readFile(
            path.join(fixturesDir, "fonts/ipaexg00401/ipaexg.ttf"),
          ),
        },
      ],
      styles: {
        inlineCode: { font: "ipa", color: "#ff0000", bold: true, fontSize: 24 },
      },
    }).process("- a `b` c\n\n```\nd\n```");
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("text styles", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "text-styles.md"));
    const file = await processor({
      // each character takes every style matching it, later ones on top;
      // also of regexps not global or matching nothing, and only text of
      // the markdown, not the line breaks between elements
      textStyle: [
        [/b/, { color: "#ff0000" }],
        [/x*/g, { color: "#00ff00" }],
        [/abcd/g, { color: "#ff0000" }],
        [/bc/g, { bold: true }],
        [/cde/g, { color: "#0000ff" }],
        [/\s/g, { color: "red", fontSize: 16 }],
      ],
    }).process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("right to left", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "rtl.md"));
    const file = await processor({
      fonts: [
        {
          name: "he",
          normal: await fs.readFile(
            path.join(
              fixturesDir,
              "fonts/NotoSansHebrew/NotoSansHebrew-Regular.ttf",
            ),
          ),
        },
        "Helvetica",
      ],
    }).process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
    // a link rectangle for each part of a link split by right to left text
    expect(await getPdfLinks(generated)).toMatchSnapshot();
  });

  it("list spacing", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "list-spacing.md"));
    const file = await processor({ spacing: 20 }).process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("right to left lines that wrap", async () => {
    // every line from the right, also where its last space is dropped.
    // Words of three Hebrew letters, all different.
    const text = Array.from({ length: 40 }, (_, i) =>
      [i % 22, (i + 7) % 22, Math.floor(i / 22)]
        .map((k) => String.fromCodePoint(0x05d0 + k))
        .join(""),
    ).join(" ");
    const file = await processor({
      fonts: [
        {
          name: "he",
          normal: await fs.readFile(
            path.join(
              fixturesDir,
              "fonts/NotoSansHebrew/NotoSansHebrew-Regular.ttf",
            ),
          ),
        },
      ],
    }).process(text);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("line mix", async () => {
    // lines of soft hyphens, characters outside the basic plane, images
    // and links across elements
    const md = await fs.readFile(path.join(fixturesDir, "line-mix.md"));
    const file = await processor({
      size: "A7",
      margin: 10,
      fonts: [
        {
          name: "ipa",
          normal: await fs.readFile(
            path.join(fixturesDir, "fonts/ipaexg00401/ipaexg.ttf"),
          ),
        },
      ],
    }).process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
    expect(await getPdfLinks(generated)).toMatchSnapshot();
  });

  it("code with shiki", async () => {
    // the theme's background on every page a block spans, and a language
    // shiki doesn't know as plain code
    const md = await fs.readFile(path.join(fixturesDir, "code.md"));
    const file = await processor({
      plugins: [shikiPlugin({ theme: "dark-plus" })],
    }).process(md);
    expect(file.messages.map((m) => m.reason)).toEqual([
      expect.stringContaining("`unknown`"),
    ]);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  it("code with shiki of styles", async () => {
    // monokai has italic underlined tokens, vitesse-light colors with alpha,
    // and textStyle applies to tokens
    for (const theme of ["monokai", "vitesse-light"] as const) {
      const file = await processor({
        plugins: [shikiPlugin({ theme })],
        textStyle: [[/Child/, { color: "#ff0000" }]],
      }).process("```ts\nclass Child extends Parent {\n  `a${b}`;\n}\n```");
      for await (const page of await pdfToImage(
        Buffer.from(file.value as Uint8Array),
      )) {
        expect(page).toMatchImageSnapshot();
      }
    }
  });

  it("text of svg in fonts", async () => {
    // in the first font of its list that is in fonts, or else in the first of
    // fonts, with the faces of that font
    const font = await fs.readFile(
      path.join(fixturesDir, "fonts/ipaexg00401/ipaexg.ttf"),
    );
    const file = await processor({
      fonts: ["Courier", { name: "ipa", normal: font }],
      styles: { default: { font: "ipa" } },
      image: {
        load: async () =>
          new TextEncoder().encode(
            '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100">' +
              '<text x="0" y="20" font-family="Inter, sans-serif">default</text>' +
              '<text x="0" y="50" font-family="\'No Such\', Courier, monospace">courier</text>' +
              '<text x="0" y="80" font-family="Courier" font-weight="bold">bold</text>' +
              "</svg>",
          ),
      },
    }).process("![a](a.svg)");
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  describe("code to image", () => {
    const svg = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="blue"/><text x="2" y="15">svg</text></svg>',
    );
    const png = () => fs.readFile(path.join(fixturesDir, "images/img.png"));
    // a 1x1 gif
    const gif = Uint8Array.from(
      atob("R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw=="),
      (c) => c.charCodeAt(0),
    );
    const countImages = (doc: Uint8Array) =>
      Buffer.from(doc)
        .toString("latin1")
        .match(/\/Subtype \/Image/g)?.length ?? 0;

    it("renders code in the language as svg", async () => {
      const rendered: string[] = [];
      const file = await processor({
        plugins: [
          codeToImagePlugin({
            render: ({ lang, value }) => {
              if (lang !== "diagram") return null;
              rendered.push(value);
              return svg;
            },
          }),
        ],
      }).process(
        "```diagram\na -> b\n```\n\n```diagram\na -> b\n```\n\n```js\nconst a = 1;\n```",
      );
      const generated = file.value as Uint8Array;
      // Same code is rendered once
      expect(rendered).toEqual(["a -> b"]);
      const text = await getPdfText(generated);
      expect(text.match(/svg/g)).toHaveLength(2);
      expect(text).not.toContain("a -> b");
      expect(text).toContain("const a = 1;");
      for await (const page of await pdfToImage(generated)) {
        expect(page).toMatchImageSnapshot();
      }
    });

    it("embeds png", async () => {
      const buf = await png();
      const file = await processor({
        plugins: [
          codeToImagePlugin({
            // A view of a larger buffer, like Buffer of Node.js
            render: () => Buffer.concat([Buffer.alloc(8), buf]).subarray(8),
          }),
        ],
      }).process("```diagram\na\n```");
      const generated = file.value as Uint8Array;
      expect(countImages(generated)).toBe(1);
      expect(await getPdfText(generated)).toBe("");
    });

    it("with alt", async () => {
      const image = await png();
      const file = await processor({
        plugins: [
          codeToImagePlugin({ render: ({ value }) => ({ image, alt: value }) }),
        ],
      }).process("```diagram\na\n```");
      expect(await getPdfStructure(file.value as Uint8Array)).toEqual([
        "Root(Document(P(Figure[a](#))))",
      ]);
    });

    it("falls back to code if it can't be embedded", async () => {
      for (const render of [
        // gif without toPng
        () => gif,
        () => {
          throw new Error("syntax error");
        },
        () => new TextEncoder().encode("not an image"),
      ]) {
        const file = await processor({
          plugins: [codeToImagePlugin({ render })],
        }).process("```diagram\na -> b\n```");
        expect(file.messages).toHaveLength(1);
        const generated = file.value as Uint8Array;
        expect(countImages(generated)).toBe(0);
        expect(await getPdfText(generated)).toBe("a -> b");
      }
    });

    it("leaves code to the next plugins", async () => {
      const file = await processor({
        image: { toPng: png },
        plugins: [
          codeToImagePlugin({
            render: ({ lang }) => (lang === "a" ? svg : null),
          }),
          codeToImagePlugin({
            render: ({ lang }) => (lang === "b" ? gif : null),
          }),
          shikiPlugin({ theme: "dark-plus" }),
        ],
      }).process("```a\nx\n```\n\n```b\nx\n```\n\n```js\nx\n```");
      const generated = file.value as Uint8Array;
      // Only the code in "a" is svg, though the code in "b" is the same,
      // and the code in "b" is converted with toPng
      expect(countImages(generated)).toBe(1);
      expect(await getPdfText(generated)).toBe("svg\nx");
      // Highlighted by shiki
      const pdf = await pdfjsLib.getDocument({ data: generated.slice() })
        .promise;
      const { fnArray, argsArray } = await (
        await pdf.getPage(1)
      ).getOperatorList();
      expect(
        argsArray.filter((_, i) => fnArray[i] === pdfjsLib.OPS.setFillRGBColor),
      ).toContainEqual(["#9cdcfe"]);
    });
  });

  it("mermaid", async () => {
    const md = await fs.readFile(path.join(fixturesDir, "mermaid.md"));
    const file = await processor({ plugins: [mermaidPlugin()] }).process(md);
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
    expect(await getPdfStructure(generated)).toMatchSnapshot();
  });

  it("mermaid in a tight list", async () => {
    // a block, which a tight list item doesn't unwrap as a p
    const file = await processor({ plugins: [mermaidPlugin()] }).process(
      "- item\n  ```mermaid\n  graph LR\n    A --> B\n  ```\n- next",
    );
    const generated = file.value as Uint8Array;
    for await (const page of await pdfToImage(generated)) {
      expect(page).toMatchImageSnapshot();
    }
    expect(await getPdfText(generated)).toMatchSnapshot();
  });

  describe("accessibility", () => {
    const generate = async (options: PdfOptions): Promise<Uint8Array> =>
      (
        await processor({
          toc: true,
          pageNumbers: true,
          // small, for text and tables to break
          size: "A7",
          plugins: [latexPlugin(), mermaidPlugin()],
          ...options,
        }).process(
          await fs.readFile(path.join(fixturesDir, "accessibility.md")),
        )
      ).value as Uint8Array;
    const validator = fs
      .readFile(require.resolve("@typfolio/verapdf-wasm/verapdf.wasm"))
      .then((wasm) => createValidator({ wasm }));

    it("Tagged PDF without options", async () => {
      const generated = await generate({});
      expect(await getPdfStructure(generated)).toMatchSnapshot();
      expect(getPdfAttributes(generated)).toMatchSnapshot();
      expect(await getPdfCharacters(generated)).toMatchSnapshot();
      // short of PDF/UA-1 only by what options give
      expect(
        (await validator)
          .validate(generated, { flavour: "ua1" })
          .failedRules.map((rule) => rule.message),
      ).toMatchSnapshot();
    }, 60000);

    it("PDF/A-2a, PDF/A-3a and PDF/UA-1 with standards", async () => {
      const options: PdfOptions = {
        title: "Title",
        author: "Author",
        lang: "en",
        fonts: [
          {
            name: "ipa",
            normal: await fs.readFile(
              path.join(fixturesDir, "fonts/ipaexg00401/ipaexg.ttf"),
            ),
          },
        ],
      };
      // what they declare, they conform to
      for (const [standards, flavours] of [
        [
          ["PDF/A-2a", "PDF/UA-1"],
          ["2a", "ua1"],
        ],
        [
          ["PDF/A-3a", "PDF/UA-1"],
          ["3a", "ua1"],
        ],
      ] as const) {
        const declared = await generate({
          ...options,
          standards: [...standards],
        });
        expect(
          (await validator)
            .validateDeclared(declared)
            .map(({ flavour, failedRules }) => [
              flavour,
              failedRules.map((rule) => rule.message),
            ]),
        ).toEqual(flavours.map((flavour) => [flavour, []]));
      }
    }, 60000);
  });
});
