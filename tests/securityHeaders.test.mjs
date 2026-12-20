import test from "node:test";
import assert from "node:assert/strict";
import worker from "../cloudflare/worker.js";

test("Cloudflare aplica CSP, anti-clickjacking y no cachea HTML", async () => {
  const env = {
    API_ORIGIN: "https://api.padelbook.example",
    ASSETS: { fetch: async () => new Response("<html></html>", { headers: { "content-type": "text/html" } }) },
  };
  const response = await worker.fetch(new Request("https://padelbook.example/admin"), env);
  const csp = response.headers.get("content-security-policy");
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /connect-src 'self'/);
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("cross-origin-resource-policy"), "same-origin");
  assert.equal(response.headers.get("x-permitted-cross-domain-policies"), "none");
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("Cloudflare ignora un origen de API inseguro en CSP", async () => {
  const env = { API_ORIGIN: "http://inseguro.example", ASSETS: { fetch: async () => new Response("ok") } };
  const response = await worker.fetch(new Request("https://padelbook.example"), env);
  assert.doesNotMatch(response.headers.get("content-security-policy"), /inseguro/);
});

test("Cloudflare no sirve el HTML de la SPA cuando la API no está configurada", async () => {
  const env = { API_ORIGIN: "", ASSETS: { fetch: async () => new Response("<html>demo</html>") } };
  const response = await worker.fetch(new Request("https://padelbook.example/api/health"), env);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).message, "La API del club no está configurada.");
});

test("el service binding de staging entrega la API con el secreto interno", async () => {
  let forwarded;
  const env = {
    API_PROXY_SECRET: "staging-test-secret",
    EDGE_API: { fetch: async (request) => {
      forwarded = request;
      return Response.json({ ok: true, database: "connected" });
    } },
  };
  const response = await worker.fetch(new Request("https://padelbook-staging.example/api/health?probe=1"), env);
  assert.equal(response.status, 200);
  assert.equal(new URL(forwarded.url).pathname, "/api/health");
  assert.equal(new URL(forwarded.url).search, "?probe=1");
  assert.equal(forwarded.headers.get("X-PadelBook-Proxy"), env.API_PROXY_SECRET);
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("solo staging impide la indexación de la página", async () => {
  const assets = { fetch: async () => new Response("<html></html>", { headers: { "content-type": "text/html" } }) };
  const staging = await worker.fetch(new Request("https://padelbook-staging.example/clubes"), { ASSETS: assets, PADELBOOK_STAGING: "true" });
  const production = await worker.fetch(new Request("https://padelbook.example/clubes"), { ASSETS: assets });
  assert.equal(staging.headers.get("x-robots-tag"), "noindex, nofollow, noarchive");
  assert.equal(production.headers.get("x-robots-tag"), null);
});
