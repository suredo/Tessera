import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  HELLO_MESSAGE,
  MAX_RESTARTS,
  MOUNT_MESSAGE,
  PORT_MESSAGE,
  TOOL_FRAME_PERMISSIONS,
  runtimeOriginFor,
  TOOL_CSP,
  toolCsp,
  TOOL_EVENTS,
  TOOL_SANDBOX,
  wrapperCsp,
} from "../src/index.ts";

const source = (file: string) =>
  fs.readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", file),
    "utf8",
  );
const directives = (policy: string): Record<string, string[]> =>
  Object.fromEntries(
    policy.split("; ").map((directive): [string, string[]] => {
      const [name = "", ...values] = directive.split(" ");
      return [name, values];
    }),
  );

describe("the runtime's documents (RUN-01)", () => {
  it("lets the tool run its own code and load nothing else, only images and media from blob: URLs", () => {
    const tool = directives(TOOL_CSP);
    expect(tool["default-src"]).toEqual(["'none'"]);
    expect(tool["script-src"]).toEqual(["'unsafe-inline'"]);
    expect(tool["img-src"]).toEqual(["blob:"]);
    expect(tool["media-src"]).toEqual(["blob:"]);
    for (const blocked of [
      "connect-src",
      "font-src",
      "frame-src",
      "child-src",
      "worker-src",
      "object-src",
      "form-action",
      "base-uri",
    ]) {
      expect(tool[blocked], blocked).toEqual(["'none'"]);
    }
    // Sandboxed with scripts only: never the same origin, so the tool's origin is null.
    expect(TOOL_SANDBOX).toBe("sandbox allow-scripts");
  });

  it("A109, CNX-10: lets video and audio come also from the https origins given, and nothing else from them, keeping every other rule", () => {
    const tool = directives(
      toolCsp([
        "https://images-assets.nasa.gov",
        "https://archive.org:8443",
        "https://archive.org:8443",
      ]),
    );
    expect(tool["media-src"]).toEqual([
      "blob:",
      "https://images-assets.nasa.gov",
      "https://archive.org:8443",
    ]);
    // Everything else is as a tool with none has it.
    const none = directives(TOOL_CSP);
    for (const [name, values] of Object.entries(none)) {
      if (name !== "media-src") expect(tool[name], name).toEqual(values);
    }
    // Only an https origin and nothing more can reach the policy: no http, path, wildcard,
    // scheme alone, keyword or another directive smuggled in.
    for (const bad of [
      "http://images-assets.nasa.gov",
      "https://images-assets.nasa.gov/video",
      "https://*.nasa.gov",
      "https:",
      "*",
      "'unsafe-inline'",
      "https://a.example; connect-src *",
      "https://a.example connect-src",
      "https://A.example",
      "https://user@a.example",
    ]) {
      expect(directives(toolCsp([bad]))["media-src"], bad).toEqual(["blob:"]);
    }
    expect(toolCsp()).toBe(TOOL_CSP);
  });

  it("lets the wrapper run only its own script and frame only the tool's document", () => {
    const wrapper = directives(wrapperCsp("http://localhost:4317", "abc"));
    expect(wrapper["default-src"]).toEqual(["'none'"]);
    expect(wrapper["script-src"]).toEqual(["'nonce-abc'"]);
    // Only from a tool host of its own, never from the wrapper's own host (RUN-02).
    expect(wrapper["frame-src"]).toEqual(["http://*.localhost:4317/runtime/tool"]);
  });

  it("puts the runtime on the opposite loopback name, on the same port", () => {
    expect(runtimeOriginFor({ protocol: "http:", port: "4317" })).toBe("http://localhost:4317");
  });

  it("uses the same protocol names in the wrapper and the tool as in the host", () => {
    // The wrapper's and the tool's scripts are inlined into their documents, so they repeat them.
    expect(source("wrapper.ts")).toContain(`const MOUNT_MESSAGE = "${MOUNT_MESSAGE}"`);
    expect(source("wrapper.ts")).toContain(`const PORT_MESSAGE = "${PORT_MESSAGE}"`);
    expect(source("tool-preamble.ts")).toContain(`const PORT_MESSAGE = "${PORT_MESSAGE}"`);
    expect(source("wrapper.ts")).toContain(
      `const TOOL_FRAME_PERMISSIONS = "${TOOL_FRAME_PERMISSIONS}"`,
    );
    for (const file of ["wrapper.ts", "tool-preamble.ts"]) {
      expect(source(file)).toContain(`const HELLO_MESSAGE = "${HELLO_MESSAGE}"`);
    }
    expect(source("wrapper.ts")).toContain(`const MAX_RESTARTS = ${MAX_RESTARTS};`);
    for (const event of TOOL_EVENTS) expect(source("wrapper.ts")).toContain(`event: "${event}"`);
    // And the wrapper only trusts the host app on the other loopback name.
    expect(source("wrapper.ts")).toContain("//127.0.0.1:${location.port}");
  });
});
