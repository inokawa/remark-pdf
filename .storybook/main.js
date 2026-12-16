import { mergeConfig } from "vite";

/** @type { import('@storybook/react-vite').StorybookConfig } */
export default {
  stories: ["../stories/**/*.mdx", "../stories/**/*.stories.@(js|jsx|ts|tsx)"],
  // with the license of the font
  staticDirs: [{ from: "../fixtures/fonts/ipaexg00401", to: "/ipaexg00401" }],
  framework: {
    name: "@storybook/react-vite",
    options: {},
  },
  viteFinal: async (config) => {
    return mergeConfig(config, {
      assetsInclude: ["**/*.md"],
    });
  },
};
