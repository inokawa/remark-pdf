import { describe, it, expect, beforeAll } from "vitest";
import * as fs from "fs/promises";
import path from "path";
import { unified } from "unified";
import markdown from "remark-parse";
import gfm from "remark-gfm";
import frontmatter from "remark-frontmatter";
import math from "remark-math";
import {
  createValidator,
  type Flavour,
  type Validator,
} from "@typfolio/verapdf-wasm";
import pdf from "./plugin";

const fixturesDir = path.join(__dirname, "../fixtures");

describe("veraPDF", () => {
  let validator: Validator;
  const pdfs = new Map<string, Uint8Array>();

  beforeAll(async () => {
    validator = await createValidator({
      wasm: await fs.readFile(
        require.resolve("@typfolio/verapdf-wasm/verapdf.wasm"),
      ),
    });
    // embedded, as the standards require of fonts
    const font = await fs.readFile(
      path.join(fixturesDir, "fonts/ipaexg00401/ipaexg.ttf"),
    );
    const image = await fs.readFile(path.join(fixturesDir, "images/img.png"));
    for (const name of await fs.readdir(fixturesDir)) {
      if (path.extname(name) !== ".md") {
        continue;
      }
      const doc = await unified()
        .use(markdown)
        .use(gfm)
        .use(frontmatter, ["yaml", "toml"])
        .use(math)
        .use(pdf, {
          title: "Title",
          fonts: [{ name: "ipa", normal: font }],
          image: { load: async () => image.buffer as ArrayBuffer },
        })
        .process(await fs.readFile(path.join(fixturesDir, name)));
      pdfs.set(path.basename(name, ".md"), doc.value as Uint8Array);
    }
  });

  // the rules of a flavour that fail, with the fixtures failing them
  const validate = (flavour: Flavour): Record<string, string[]> => {
    const failures: Record<string, string[]> = {};
    for (const [name, pdf] of pdfs) {
      for (const rule of validator.validate(pdf, { flavour }).failedRules) {
        (failures[`${rule.clause}-${rule.test} ${rule.message}`] ??= []).push(
          name,
        );
      }
    }
    return failures;
  };

  it("PDF/UA-1", () => {
    expect(validate("ua1")).toMatchSnapshot();
  });

  it("PDF/A-3a", () => {
    expect(validate("3a")).toMatchSnapshot();
  });
});
