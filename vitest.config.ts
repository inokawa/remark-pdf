import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    root: "src",
    clearMocks: true,
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          exclude: ["**/node_modules/**", "cli.spec.ts", "verapdf.spec.ts"],
        },
      },
      {
        // requires `npm run build` before running
        extends: true,
        test: { name: "cli", include: ["cli.spec.ts"] },
      },
      {
        // requires java, and the path of veraPDF's jar in VERAPDF_JAR
        extends: true,
        test: { name: "verapdf", include: ["verapdf.spec.ts"] },
      },
    ],
  },
});
