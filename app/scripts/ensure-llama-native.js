const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const llamaRoot = path.join(__dirname, "..", "node_modules", "llama.rn");
const downloadScript = path.join(llamaRoot, "install", "download-native-artifacts.js");
const gradleProperties = path.join(llamaRoot, "android", "gradle.properties");
const marker = path.join(
  llamaRoot,
  "android",
  "src",
  "main",
  "jniLibs",
  ".llama-rn.sha256"
);

if (!fs.existsSync(downloadScript)) {
  process.exit(0);
}

if (fs.existsSync(gradleProperties)) {
  const next = fs
    .readFileSync(gradleProperties, "utf8")
    .replace(/rnllamaBuildFromSource\s*=\s*true/g, "rnllamaBuildFromSource=false");
  fs.writeFileSync(gradleProperties, next);
}

if (fs.existsSync(marker)) {
  process.exit(0);
}

const result = spawnSync(process.execPath, [downloadScript], {
  stdio: "inherit",
  env: process.env,
});
process.exit(result.status ?? 1);
