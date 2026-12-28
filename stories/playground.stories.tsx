import React, { useEffect, useMemo, useState } from "react";
import type { StoryObj } from "@storybook/react-vite";
import { unified } from "unified";
import markdown from "remark-parse";
import gfm from "remark-gfm";
import frontmatter from "remark-frontmatter";
import math from "remark-math";
import { saveAs } from "file-saver";
import debounce from "lodash.debounce";
import EditorImpl from "react-simple-code-editor";
import hljs from "highlight.js/lib/core";
import markdownLang from "highlight.js/lib/languages/markdown";
import "highlight.js/styles/github.css";
import pdf, { type PdfOptions } from "../src";
import { latexPlugin } from "../src/plugins/latex";
import { shikiPlugin } from "../src/plugins/shiki";
import { mermaidPlugin } from "../src/plugins/mermaid";
// @ts-expect-error no type definition
import readmeMd from "../README.md?raw";
// @ts-expect-error no type definition
import coverMd from "../fixtures/cover.md?raw";
// @ts-expect-error no type definition
import codeTs from "../src/mdast-util-to-pdf.ts?raw";
// @ts-expect-error no type definition
import latexMd from "../fixtures/latex.md?raw";
// @ts-expect-error no type definition
import mermaidMd from "../fixtures/mermaid.md?raw";

hljs.registerLanguage("markdown", markdownLang);

// react-simple-code-editor is CJS with `exports.default`, which Rolldown's interop gives as the module object
const Editor = ((EditorImpl as unknown as { default?: typeof EditorImpl })
  .default ?? EditorImpl) as typeof EditorImpl;

const plugins = [
  latexPlugin(),
  mermaidPlugin(),
  shikiPlugin({ theme: "everforest-dark" }),
];

const toPdf = async (text: string, options: PdfOptions) => {
  const file = await unified()
    .use(markdown)
    .use(gfm)
    .use(frontmatter)
    .use(math)
    .use(pdf, {
      ...options,
      image: true,
      plugins,
      styles: { head1: { fontSize: 24 } },
    })
    .process(text);
  for (const message of file.messages) {
    console.warn(String(message));
  }
  return new Blob([file.value as BlobPart], { type: "application/pdf" });
};

// A0-A10, B0-B10 and C0-C10
const SIZES = ["A", "B", "C"].flatMap((s) =>
  Array.from({ length: 11 }, (_, i) => s + i),
);

const MARGINS = ["top", "bottom", "left", "right"] as const;

// the standard fonts for text, which aren't embedded
const STANDARD_FONTS = ["Helvetica", "Times", "Courier"] as const;

const STANDARDS: NonNullable<PdfOptions["standards"]> = [
  "PDF/A-2a",
  "PDF/A-3a",
  "PDF/UA-1",
];

const LANGS = ["en", "ja", "zh", "ko", "fr", "de", "es", "ar"] as const;

export default {
  title: "Playground",
};

const Controls = ({
  value: o,
  onChange,
  className,
}: {
  value: PdfOptions;
  onChange: (o: PdfOptions) => void;
  className: string;
}) => {
  const margin = typeof o.margin === "number" ? {} : o.margin;
  const toc = typeof o.toc === "object" ? o.toc : undefined;
  const font = o.fonts?.[0];
  return (
    <div
      className={className}
      style={{
        display: "grid",
        gridTemplateColumns: "auto 6em",
        alignContent: "start",
        gap: 4,
        padding: 4,
        overflowY: "auto",
      }}
    >
      <label>title</label>
      <input
        value={o.title ?? ""}
        onChange={(e) => onChange({ ...o, title: e.target.value || undefined })}
      />
      <label>author</label>
      <input
        value={o.author ?? ""}
        onChange={(e) =>
          onChange({ ...o, author: e.target.value || undefined })
        }
      />
      <label>lang</label>
      <select
        value={o.lang ?? ""}
        onChange={(e) => onChange({ ...o, lang: e.target.value || undefined })}
      >
        <option value="">(none)</option>
        {LANGS.map((k) => (
          <option key={k}>{k}</option>
        ))}
      </select>
      <label>font</label>
      <select
        value={typeof font === "object" ? "" : (font ?? "Helvetica")}
        onChange={(e) =>
          onChange({
            ...o,
            fonts: [e.target.value as (typeof STANDARD_FONTS)[number]],
          })
        }
      >
        {typeof font === "object" && <option value="">{font.name}</option>}
        {STANDARD_FONTS.map((k) => (
          <option key={k}>{k}</option>
        ))}
      </select>
      {/* a custom font, which is embedded as the standards require */}
      <input
        type="file"
        accept=".ttf,.otf"
        style={{ gridColumn: "span 2" }}
        onChange={async (e) => {
          const input = e.target;
          const file = input.files?.[0];
          // so that the same file can be chosen again
          input.value = "";
          if (file) {
            onChange({
              ...o,
              fonts: [{ name: file.name, normal: await file.arrayBuffer() }],
            });
          }
        }}
      />
      <label style={{ gridColumn: "span 2" }}>standards</label>
      {STANDARDS.map((k) => (
        <label key={k} style={{ gridColumn: "span 2", paddingLeft: "1em" }}>
          <input
            type="checkbox"
            checked={!!o.standards?.includes(k)}
            onChange={(e) =>
              onChange({
                ...o,
                standards: e.target.checked
                  ? [...(o.standards ?? []), k]
                  : o.standards?.filter((s) => s !== k),
              })
            }
          />
          {k}
        </label>
      ))}
      <div style={{ gridColumn: "span 2", height: 12 }} />
      <label>size</label>
      <select
        value={o.size ?? "A4"}
        onChange={(e) =>
          onChange({ ...o, size: e.target.value as PdfOptions["size"] })
        }
      >
        {SIZES.map((k) => (
          <option key={k}>{k}</option>
        ))}
      </select>
      <label>orientation</label>
      <select
        value={o.orientation ?? "portrait"}
        onChange={(e) =>
          onChange({
            ...o,
            orientation: e.target.value as PdfOptions["orientation"],
          })
        }
      >
        <option>portrait</option>
        <option>landscape</option>
      </select>
      <label style={{ gridColumn: "span 2" }}>margin (pt)</label>
      {MARGINS.map((k) => (
        <React.Fragment key={k}>
          <label style={{ paddingLeft: "1em" }}>{k}</label>
          <input
            type="number"
            min={0}
            value={margin?.[k] ?? 40}
            onChange={(e) =>
              onChange({
                ...o,
                margin: { ...margin, [k]: e.target.valueAsNumber || 0 },
              })
            }
          />
        </React.Fragment>
      ))}
      <label>spacing (pt)</label>
      <input
        type="number"
        min={0}
        value={o.spacing ?? 0}
        onChange={(e) =>
          onChange({ ...o, spacing: e.target.valueAsNumber || 0 })
        }
      />
      <label>thematicBreak</label>
      <select
        value={o.thematicBreak ?? "pagebreak"}
        onChange={(e) =>
          onChange({
            ...o,
            thematicBreak: e.target.value as PdfOptions["thematicBreak"],
          })
        }
      >
        <option>pagebreak</option>
        <option>line</option>
      </select>
      <label>footnotes</label>
      <select
        value={o.footnotes ?? "footnote"}
        onChange={(e) =>
          onChange({
            ...o,
            footnotes: e.target.value as PdfOptions["footnotes"],
          })
        }
      >
        <option>footnote</option>
        <option>endnote</option>
      </select>
      <label style={{ gridColumn: "span 2" }}>
        <input
          type="checkbox"
          checked={!!o.pageNumbers}
          onChange={(e) => onChange({ ...o, pageNumbers: e.target.checked })}
        />
        pageNumbers
      </label>
      <label style={{ gridColumn: "span 2" }}>
        <input
          type="checkbox"
          checked={!!toc}
          onChange={(e) =>
            onChange({ ...o, toc: e.target.checked ? {} : undefined })
          }
        />
        toc
      </label>
      <label style={{ paddingLeft: "1em" }}>title</label>
      <input
        disabled={!toc}
        value={toc?.title ?? ""}
        onChange={(e) =>
          onChange({
            ...o,
            toc: { ...toc, title: e.target.value || undefined },
          })
        }
      />
      <label style={{ paddingLeft: "1em" }}>depth</label>
      <select
        disabled={!toc}
        value={toc?.depth ?? 3}
        onChange={(e) =>
          onChange({
            ...o,
            toc: {
              ...toc,
              depth: Number(e.target.value) as NonNullable<typeof toc>["depth"],
            },
          })
        }
      >
        {[1, 2, 3, 4, 5, 6].map((k) => (
          <option key={k}>{k}</option>
        ))}
      </select>
    </div>
  );
};

const MarkdownEditor = ({
  initialValue,
  onChange,
  className,
}: {
  initialValue: string;
  onChange: (text: string) => void;
  className: string;
}) => {
  const [code, setCode] = useState(initialValue);
  return (
    <div
      className={className}
      style={{
        flex: 1,
        minWidth: 0,
        overflowY: "auto",
        border: "1px solid #767676",
      }}
    >
      <Editor
        value={code}
        onValueChange={(code) => {
          setCode(code);
          onChange(code);
        }}
        highlight={(code) =>
          hljs.highlight(code, { language: "markdown" }).value
        }
        style={{ fontFamily: '"Menlo", "Fira Code", monospace', fontSize: 12 }}
      />
    </div>
  );
};

const Preview = ({ data }: { data: Blob }) => {
  const url = useMemo(() => URL.createObjectURL(data), [data]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);

  return <iframe src={`${url}#toolbar=0`} style={{ flex: 1, minWidth: 0 }} />;
};

const Component = ({
  text: initialText,
  fonts,
}: {
  text: string;
  fonts?: PdfOptions["fonts"];
}) => {
  const [text, setText] = useState(initialText);
  const [options, setOptions] = useState<PdfOptions>({
    title: "example",
    spacing: 4,
    fonts,
  });
  const [data, setData] = useState<Blob | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [pane, setPane] = useState("preview");

  const render = useMemo(
    () =>
      debounce(async (text: string, options: PdfOptions) => {
        try {
          setData(await toPdf(text, options));
          setError(null);
        } catch (e) {
          setError(e);
        }
      }, 1000),
    [],
  );
  useEffect(() => {
    render(text, options);
  }, [text, options]);
  useEffect(() => {
    // Render immediately on mount
    render.flush();
  }, []);

  return (
    <div
      style={{
        width: "100vw",
        height: "100vh",
        display: "flex",
        flexDirection: "column",
        fontSize: "10.5pt",
      }}
    >
      <style>{`
        @media (max-width: 768px) {
          .pane:not(.active) { position: absolute; inset: 0; visibility: hidden; }
          .download { display: none; }
        }
        @media (min-width: 769px) {
          .pane-select { display: none; }
        }
      `}</style>
      <div>
        <select
          className="pane-select"
          value={pane}
          onChange={(e) => setPane(e.target.value)}
        >
          <option>markdown</option>
          <option>preview</option>
          <option>options</option>
        </select>{" "}
        <button
          className="download"
          disabled={!options.title}
          onClick={async () => {
            saveAs(await toPdf(text, options), `${options.title}.pdf`);
          }}
        >
          {"download pdf"}
        </button>
      </div>
      <div
        style={{ flex: 1, display: "flex", minHeight: 0, position: "relative" }}
      >
        <MarkdownEditor
          className={pane === "markdown" ? "pane active" : "pane"}
          initialValue={initialText}
          onChange={setText}
        />
        <div
          className={pane === "preview" ? "pane active" : "pane"}
          style={{ flex: 1, minWidth: 0, display: "flex" }}
        >
          {error ? (
            <div style={{ flex: 1, color: "red" }}>{String(error)}</div>
          ) : data ? (
            <Preview data={data} />
          ) : (
            <div style={{ flex: 1, textAlign: "center" }}>rendering...</div>
          )}
        </div>
        <Controls
          className={pane === "options" ? "pane active" : "pane"}
          value={options}
          onChange={setOptions}
        />
      </div>
    </div>
  );
};

export const Readme: StoryObj = {
  render: () => <Component text={readmeMd} />,
};

export const Cover: StoryObj = {
  loaders: [
    async () => ({
      font: await (await fetch("ipaexg00401/ipaexg.ttf")).arrayBuffer(),
    }),
  ],
  render: (_, { loaded }) => (
    <Component
      text={coverMd}
      // for the Japanese page
      fonts={["Helvetica", { name: "IPAex", normal: loaded.font }]}
    />
  ),
};

export const Code: StoryObj = {
  render: () => <Component text={"```ts\n" + codeTs + "\n```"} />,
};

export const Latex: StoryObj = {
  render: () => <Component text={latexMd} />,
};

export const Mermaid: StoryObj = {
  render: () => <Component text={mermaidMd} />,
};
