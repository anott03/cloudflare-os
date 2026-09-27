import { describe, expect, it } from "vitest";
import type { AgentImageOutput } from "@gadgets/workshop-shared/api";
import { inspectAgentPng, MAX_AGENT_IMAGE_BYTES } from "@gadgets/workshop-shared/png";
import { CodeModeOutput } from "../src/code-mode-output.js";

function png(width: number, height: number, size = 64): Uint8Array {
  let bytes = new Uint8Array(size);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  let view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  view.setUint32(12, 0x49484452);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

describe("inspectAgentPng", () => {
  it("returns header dimensions", () => {
    expect(inspectAgentPng(png(640, 480))).toEqual({width: 640, height: 480});
  });

  it("rejects non-PNG data, oversize files and oversize dimensions", () => {
    let jpeg = png(1, 1);
    jpeg[0] = 0xff;
    expect(() => inspectAgentPng(jpeg)).toThrow("Expected PNG");
    expect(() => inspectAgentPng(png(1, 1, MAX_AGENT_IMAGE_BYTES + 1))).toThrow("1 MiB");
    expect(() => inspectAgentPng(png(4097, 1))).toThrow("dimension");
    expect(() => inspectAgentPng(png(4096, 4096))).toThrow("dimension");
    expect(() => inspectAgentPng(png(0, 10))).toThrow("dimension");
  });
});

describe("CodeModeOutput", () => {
  it("publishes a copy of a valid image with a sanitized name", async () => {
    let published: AgentImageOutput[] = [];
    let output = new CodeModeOutput(async image => { published.push(image); });
    let content = png(10, 10);
    await output.image({mimeType: "image/png", content, name: "a\nb.png"});
    expect(published).toHaveLength(1);
    expect(published[0].name).toBe("a b.png");
    expect(published[0].content).toEqual(content);
    expect(published[0].content).not.toBe(content);
  });

  it("caps images per execution and stops after disposal", async () => {
    let output = new CodeModeOutput(async () => {});
    for (let i = 0; i < 4; i++) await output.image({mimeType: "image/png", content: png(1, 1)});
    await expect(output.image({mimeType: "image/png", content: png(1, 1)})).rejects.toThrow("at most four");

    let disposed = new CodeModeOutput(async () => {});
    disposed[Symbol.dispose]();
    await expect(disposed.image({mimeType: "image/png", content: png(1, 1)}))
        .rejects.toThrow("only available during");
  });

  it("does not count an image whose publication failed", async () => {
    let fail = true;
    let output = new CodeModeOutput(async () => { if (fail) throw new Error("boom"); });
    await expect(output.image({mimeType: "image/png", content: png(1, 1)})).rejects.toThrow("boom");
    fail = false;
    for (let i = 0; i < 4; i++) await output.image({mimeType: "image/png", content: png(1, 1)});
  });
});
