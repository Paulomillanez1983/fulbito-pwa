import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test, { describe } from "node:test";
import ts from "typescript";
import vm from "node:vm";

const root = process.cwd();

function loadTsModule(path) {
  const source = readFileSync(join(root, path), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020
    }
  }).outputText;
  const exports = {};
  const module = { exports };
  vm.runInNewContext(output, {
    exports,
    module,
    URL,
    require(id) {
      throw new Error(`Unexpected require in test module: ${id}`);
    }
  }, { filename: path });
  return module.exports;
}

const { detectInAppBrowser } = loadTsModule("lib/in-app-browser.ts");
const { sanitizeInternalNext } = loadTsModule("lib/safe-next.ts");

describe("in-app browser detection", () => {
  const cases = [
    {
      name: "detects Facebook Android WebView",
      ua: "Mozilla/5.0 (Linux; Android 14; SM-S711B) AppleWebKit/537.36 Version/4.0 Chrome/125 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/480.0.0.0]",
      expected: { isFacebook: true, isInstagram: false, isInAppBrowser: true, isAndroid: true, isIOS: false }
    },
    {
      name: "detects Facebook iOS WebView",
      ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 [FBIOS;FBAV/480.0.0.0]",
      expected: { isFacebook: true, isInstagram: false, isInAppBrowser: true, isAndroid: false, isIOS: true }
    },
    {
      name: "detects Instagram Android WebView",
      ua: "Mozilla/5.0 (Linux; Android 14; SM-S711B) AppleWebKit/537.36 Chrome/125 Mobile Safari/537.36 Instagram 340.0.0.0 Android",
      expected: { isFacebook: false, isInstagram: true, isInAppBrowser: true, isAndroid: true, isIOS: false }
    },
    {
      name: "detects Instagram iOS WebView",
      ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 340.0.0.0",
      expected: { isFacebook: false, isInstagram: true, isInAppBrowser: true, isAndroid: false, isIOS: true }
    },
    {
      name: "does not flag Chrome Android",
      ua: "Mozilla/5.0 (Linux; Android 14; SM-S711B) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36",
      expected: { isFacebook: false, isInstagram: false, isInAppBrowser: false, isAndroid: true, isIOS: false }
    },
    {
      name: "does not flag Safari iOS",
      ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1",
      expected: { isFacebook: false, isInstagram: false, isInAppBrowser: false, isAndroid: false, isIOS: true }
    },
    {
      name: "does not flag desktop browsers",
      ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36",
      expected: { isFacebook: false, isInstagram: false, isInAppBrowser: false, isAndroid: false, isIOS: false }
    }
  ];

  for (const item of cases) {
    test(item.name, () => {
      assert.deepEqual(JSON.parse(JSON.stringify(detectInAppBrowser(item.ua))), item.expected);
    });
  }
});

describe("safe next routing", () => {
  test("accepts next=/app", () => {
    assert.equal(sanitizeInternalNext("/app"), "/app");
  });

  test("rejects external URLs", () => {
    assert.equal(sanitizeInternalNext("https://evil.example/app"), "/app");
  });

  test("rejects protocol-relative URLs", () => {
    assert.equal(sanitizeInternalNext("//evil.example/app"), "/app");
  });

  test("rejects javascript URLs", () => {
    assert.equal(sanitizeInternalNext("javascript:alert(1)"), "/app");
  });

  test("rejects data URLs", () => {
    assert.equal(sanitizeInternalNext("data:text/html,hello"), "/app");
  });

  test("defaults when next is absent", () => {
    assert.equal(sanitizeInternalNext(null), "/app");
    assert.equal(sanitizeInternalNext(undefined), "/app");
  });
});
