// The Content Security Policies of the runtime's two documents (RUN-01). The server sends them as
// headers; the browser enforces them on top of the frames' sandbox.

/** An https origin and nothing more, as the URL standard writes it: no path, no wildcard. */
const HTTPS_ORIGIN =
  /^https:\/\/[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:[0-9]{1,5})?$/;

/**
 * The https origins a tool's media may also come from: each written as an origin and nothing
 * else, so nothing but an address can reach the policy; anything else is left out.
 */
export const mediaOrigins = (origins: readonly string[]): string[] =>
  [...new Set(origins)].filter((origin) => HTTPS_ORIGIN.test(origin));

/**
 * The tool's document: its own inline code runs, and nothing else loads. No network of any kind,
 * no storage-backed loads, no workers, no nested frames from a URL, no forms, no navigation of
 * its frame elsewhere. Images and media come from blob: URLs, made from assets the host handed
 * over (DATA-11); and video and audio, with their tracks, also from the https origins given, the
 * tool's own connections' addresses outside checks (A109). A check's mount gives none.
 */
export const toolCsp = (origins: readonly string[] = []): string =>
  [
    "default-src 'none'",
    "script-src 'unsafe-inline'",
    "style-src 'unsafe-inline'",
    "img-src blob:",
    ["media-src blob:", ...mediaOrigins(origins)].join(" "),
    "font-src 'none'",
    "connect-src 'none'",
    "frame-src 'none'",
    "child-src 'none'",
    "worker-src 'none'",
    "object-src 'none'",
    "manifest-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
  ].join("; ");

/** The tool's document with no outside media: what a tool being checked gets. */
export const TOOL_CSP = toolCsp();

/**
 * Sent with the tool's document as well: the browser sandboxes it even if something framed it
 * without the sandbox attribute. Only scripts are allowed: no same origin, so its origin is null.
 * The browser's own dialogs stay off: they show over the whole host page, before any click, and a
 * tool could pass one off as Tessera's (A92).
 */
export const TOOL_SANDBOX = "sandbox allow-scripts";

/**
 * The wrapper's document: its own script, and one frame, the tool's document, from a host of its
 * own under the runtime's name (`isToolHost`), never from the wrapper's own host.
 */
export const wrapperCsp = (runtimeOrigin: string, nonce: string): string =>
  [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    `style-src 'nonce-${nonce}'`,
    `frame-src ${runtimeOrigin.replace("://", "://*.")}/runtime/tool`,
    "form-action 'none'",
    "base-uri 'none'",
  ].join("; ");
