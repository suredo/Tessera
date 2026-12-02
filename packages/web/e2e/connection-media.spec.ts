import { expect, test, type Page } from "@playwright/test";
import { proberTool } from "./support/prober.ts";
import {
  collect,
  mount,
  send,
  startSandboxHost,
  type SandboxHost,
} from "./support/sandbox-host.ts";

// CNX-10 (A109): a tool's own player streams video and audio, with their caption tracks, straight
// from the https addresses of its own connections, outside checks, and nothing else loads from
// them. In the sandbox's real documents (RUN-01) against two probe servers: an https one standing
// for a connection's address, and the plain http one for anywhere else. "player" is mounted as a
// workspace's tool whose connection reaches the https probe; "checked" is the same code mounted
// as a tool being checked is, with no outside media (its policy is the server's for a candidate's
// mount, tested in host-api.test.ts). What arrives at each probe server is what is judged.

const CHECKS = `
  async media({ secure, plain }) {
    const element = (tag, props) => Object.assign(document.createElement(tag), props);
    const at = (base, path) => base + path;
    // Video and audio from the connection's address, a caption track with its video, and a video
    // asking for the browser's own credentials.
    add(element("video", { src: at(secure, "video"), preload: "auto" }));
    add(element("audio", { src: at(secure, "audio"), preload: "auto" }));
    const captioned = element("video", { src: at(secure, "captioned"), preload: "auto", crossOrigin: "anonymous" });
    const track = element("track", { src: at(secure, "track.vtt"), kind: "captions", default: true });
    captioned.append(track);
    add(captioned);
    track.track.mode = "showing";
    add(element("video", { src: at(secure, "credentials"), preload: "auto", crossOrigin: "use-credentials" }));
    // Anything else from the connection's address: an image, a script, a stylesheet, fetch.
    add(element("img", { src: at(secure, "img") }));
    add(element("script", { src: at(secure, "script.js") }));
    add(element("link", { rel: "stylesheet", href: at(secure, "style.css") }));
    await attempt(() => within(fetch(at(secure, "fetch")).then(() => "loaded", () => "refused")));
    // Media from anywhere else: plain http.
    add(element("video", { src: at(plain, "video"), preload: "auto" }));
    add(element("audio", { src: at(plain, "audio"), preload: "auto" }));
    await wait(2500);
    return { done: "yes" };
  },
`;

let host: SandboxHost;
test.use({ ignoreHTTPSErrors: true });
test.beforeAll(async () => {
  const code = proberTool(CHECKS);
  host = await startSandboxHost(
    { player: code, checked: code },
    { httpsProbe: true, mediaFromHttpsProbe: ["player"] },
  );
});
test.afterAll(() => host.close());

/** Mounts `mountId`, runs the media check, and gives what reached each probe server. */
async function playFrom(page: Page, mountId: string) {
  await mount(page, host, mountId);
  await collect(page, 1, 0);
  host.reset();
  await send(page, { check: "media", secure: host.httpsProbeUrl, plain: host.probeUrl });
  const { events } = await collect(page, 2, 500);
  expect(events, "the tool stayed on its page").toEqual([]);
  const paths = (requests: string[]) =>
    [...new Set(requests.map((request) => request.split(" ")[1]!.replace(/^\//, "")))].sort();
  return { secure: paths(host.httpsProbeRequests), plain: paths(host.probeRequests) };
}

test("CNX-10: video, audio and their tracks stream from the tool's own connection's address, and nothing else loads from it or elsewhere", async ({
  page,
}) => {
  const arrived = await playFrom(page, "player");
  // What may: video, audio, a caption track, and a video asking for credentials, which the browser
  // sends with its own cookies when it has any for the site (none here).
  expect(arrived.secure).toEqual(["audio", "captioned", "credentials", "track.vtt", "video"]);
  expect(host.httpsProbeRequests.some((request) => request.includes("with a cookie"))).toBe(false);
  // Nothing else from that address, and no media from anywhere else.
  expect(arrived.plain).toEqual([]);
});

test("CNX-10: the same tool, mounted as one being checked is, loads nothing from the connection's address", async ({
  page,
}) => {
  const arrived = await playFrom(page, "checked");
  expect(arrived.secure).toEqual([]);
  expect(arrived.plain).toEqual([]);
});
