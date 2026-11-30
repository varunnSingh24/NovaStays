import http from "node:http";
// Stand-in for Supabase's API gateway: path prefixes + CORS.
const routes = [["/auth/v1", 9999], ["/storage/v1", 5000]];
// Any local origin (dev server on :3000, a production build on another port), echoed back.
const base = { "access-control-allow-credentials": "true", vary: "origin",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version, x-upsert, cache-control, tus-resumable, upload-length, upload-metadata, upload-offset, upload-defer-length, upload-concat, x-http-method-override",
  "access-control-expose-headers": "location, upload-offset, upload-length, tus-resumable, tus-version, tus-max-size, tus-extension, upload-metadata, upload-expires",
  "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS" };
const localOrigin = (o) => (o && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o) ? o : "http://localhost:3000");
http.createServer((req, res) => {
  const cors = { ...base, "access-control-allow-origin": localOrigin(req.headers.origin) };
  if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
  const route = routes.find(([p]) => req.url.startsWith(p));
  if (!route) { res.writeHead(404, cors); return res.end(); }
  const [prefix, port] = route;
  const p = http.request({ host: "127.0.0.1", port, path: req.url.slice(prefix.length) || "/", method: req.method,
      headers: { ...req.headers, "x-forwarded-prefix": prefix, "x-forwarded-host": "localhost:54321", "x-forwarded-proto": "http" } },
    (r) => { res.writeHead(r.statusCode, { ...r.headers, ...cors }); r.pipe(res); });
  p.on("error", (e) => { res.writeHead(502, cors); res.end(String(e)); }); req.pipe(p);
}).listen(54321, () => console.log("gateway on :54321"));
