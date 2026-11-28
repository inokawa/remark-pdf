import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawnSync } from "child_process";
import * as fs from "fs/promises";
import os from "os";
import path from "path";
import { unified } from "unified";
import markdown from "remark-parse";
import gfm from "remark-gfm";
import frontmatter from "remark-frontmatter";
import math from "remark-math";
import pdf from "./plugin";

const fixturesDir = path.join(__dirname, "../fixtures");

// Validates the fixtures with veraPDF, whose jar (greenfield-apps of
// org.verapdf.apps) VERAPDF_JAR is the path of.
describe("veraPDF", () => {
  const jar = process.env["VERAPDF_JAR"];
  let dir: string;
  const files: string[] = [];

  beforeAll(async () => {
    if (!jar) {
      throw new Error("VERAPDF_JAR is not set");
    }
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "remark-pdf-"));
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
      const file = path.join(dir, path.basename(name, ".md") + ".pdf");
      await fs.writeFile(file, doc.value as Uint8Array);
      files.push(file);
    }
  }, 120000);

  afterAll(async () => {
    await fs.rm(dir, { recursive: true });
  });

  // the rules of a flavour that fail, with the fixtures failing them
  const validate = (flavour: string): Record<string, string[]> => {
    const { stdout, stderr } = spawnSync(
      "java",
      [
        "-cp",
        jar!,
        "org.verapdf.apps.GreenfieldCliWrapper",
        "--flavour",
        flavour,
        "--format",
        "json",
        ...files,
      ],
      { encoding: "utf8", maxBuffer: 2 ** 28 },
    );
    if (!stdout) {
      throw new Error(stderr);
    }
    const failures: Record<string, string[]> = {};
    for (const job of JSON.parse(stdout).report.jobs) {
      for (const rule of job.validationResult[0].details.ruleSummaries) {
        (failures[`${rule.clause}-${rule.testNumber} ${rule.description}`] ??=
          []).push(path.basename(job.itemDetails.name, ".pdf"));
      }
    }
    return failures;
  };

  it("PDF/UA-1", () => {
    expect(validate("ua1")).toMatchSnapshot();
  }, 120000);

  it("PDF/A-3a", () => {
    expect(validate("3a")).toMatchSnapshot();
  }, 120000);
});
