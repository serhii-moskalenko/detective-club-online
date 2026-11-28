// Game server address.
// On GitHub Pages the page talks to the server on the Windows laptop through Tailscale Funnel
// (same public host name as Тенета слів, under the /detective path).
// Anywhere else (e.g. the server itself served the page: `node server/server.js`) — to the server that served it.
// A link with ?s=<address> takes priority over this value.
window.DCO = { server: location.hostname.endsWith("github.io") ? "https://teneta.tail115470.ts.net/detective" : "" };
