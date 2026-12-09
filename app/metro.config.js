const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// Local native bridge (Module 5, Stage 2): crypto/mls-rn is linked via
// "react-native-mls": "file:../crypto/mls-rn". Metro must watch it, and must not
// pick up the copy of react / react-native in its own node_modules.
const mlsRoot = path.resolve(__dirname, "../crypto/mls-rn");
const escapeRe = (p) => p.replace(/[/\\^$*+?.()|[\]{}]/g, "\\$&");
const mlsDuplicateModules = new RegExp(
  `^${escapeRe(path.join(mlsRoot, "node_modules"))}[/\\\\](react|react-native)[/\\\\].*$`
);

config.watchFolders = [...(config.watchFolders ?? []), mlsRoot];

const existingBlockList = config.resolver.blockList;
config.resolver.blockList = [
  ...(Array.isArray(existingBlockList)
    ? existingBlockList
    : existingBlockList
      ? [existingBlockList]
      : []),
  mlsDuplicateModules,
];

config.resolver.extraNodeModules = {
  ...(config.resolver.extraNodeModules ?? {}),
  react: path.resolve(__dirname, "node_modules/react"),
  "react-native": path.resolve(__dirname, "node_modules/react-native"),
};

module.exports = config;
