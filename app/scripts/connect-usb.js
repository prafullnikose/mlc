const { execFileSync, execSync } = require("node:child_process");

const PKG = "com.multilingualchat.app";
const METRO_URL = "http://127.0.0.1:8081";
const LAUNCH =
  "exp+multilingual-chat://expo-development-client/?url=" +
  encodeURIComponent(METRO_URL);

function adb(args) {
  return execFileSync("adb", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function listDevices() {
  let out = "";
  try {
    out = adb(["devices"]);
  } catch {
    throw new Error("adb is not available. Install platform-tools and keep it on PATH.");
  }
  const rows = out
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.trim().split(/\s+/))
    .filter((parts) => parts[0] && parts[1]);
  return {
    online: rows.filter((parts) => parts[1] === "device").map((parts) => parts[0]),
    unauthorized: rows.filter((parts) => parts[1] === "unauthorized").map((parts) => parts[0]),
  };
}

function metroUp() {
  try {
    const body = execSync("curl -s --max-time 2 http://127.0.0.1:8081/status", {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return body.includes("packager-status:running");
  } catch {
    return false;
  }
}

function allowFirewall() {
  try {
    execSync(
      'netsh advfirewall firewall add rule name="BA1 Metro 8081" dir=in action=allow protocol=TCP localport=8081 profile=private',
      { stdio: "ignore" }
    );
    execSync(
      'netsh advfirewall firewall add rule name="BA1 API 3001" dir=in action=allow protocol=TCP localport=3001 profile=private',
      { stdio: "ignore" }
    );
  } catch {
    /* often needs an elevated shell; USB reverse still works without this */
  }
}

function openOn(serial) {
  console.log("USB device:", serial);
  adb(["-s", serial, "reverse", "tcp:8081", "tcp:8081"]);
  adb(["-s", serial, "reverse", "tcp:3001", "tcp:3001"]);
  adb(["-s", serial, "shell", "am", "force-stop", PKG]);
  adb([
    "-s",
    serial,
    "shell",
    "am",
    "start",
    "-a",
    "android.intent.action.VIEW",
    "-c",
    "android.intent.category.BROWSABLE",
    "-n",
    `${PKG}/.MainActivity`,
    "-d",
    LAUNCH,
  ]);
}

function main() {
  allowFirewall();
  const { online, unauthorized } = listDevices();
  if (unauthorized.length) {
    console.error(
      "Unauthorized:",
      unauthorized.join(", ") +
        ". Unlock that phone, set USB to File transfer, and tap Allow on 'Allow USB debugging?'."
    );
  }
  if (!online.length) {
    throw new Error(
      "No phone in USB 'device' state. Plug in the phone, enable USB debugging, and accept the Allow prompt. Then run this again."
    );
  }
  if (!metroUp()) {
    throw new Error(
      "Metro is not running on port 8081. In another terminal, from app/, run: npx expo start --dev-client --port 8081"
    );
  }

  for (const serial of online) openOn(serial);
  console.log(
    `Opened Multilingual Chat on ${online.length} phone(s) over USB (http://127.0.0.1:8081).`
  );
  console.log("Do not scan the QR code. Keep the cables plugged in and Metro running.");
}

try {
  main();
} catch (err) {
  console.error(String(err.message || err));
  process.exit(1);
}
