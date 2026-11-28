// Game server address.
// On GitHub Pages the page talks to the server on the Windows laptop through Tailscale Funnel
// (same public host name as Тенета слів, under the /detective path).
// Opened from the server itself under /detective/ (the Funnel address) — the same server, through that path,
// otherwise /api would reach the other game on that host. Anywhere else (`node server/server.js`) — the server that served it.
// A link with ?s=<https address> takes priority over this value for that visit.
window.DCO = {
  server: location.hostname.endsWith("github.io") ? "https://teneta.tail115470.ts.net/detective"
    : location.pathname.startsWith("/detective/") ? location.origin + "/detective" : "",
};
