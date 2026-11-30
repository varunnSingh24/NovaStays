import { createHmac } from "node:crypto";
const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const sign = (p) => { const h = b({ alg: "HS256", typ: "JWT" }) + "." + b(p); return h + "." + createHmac("sha256", process.argv[2]).update(h).digest("base64url"); };
const exp = Math.floor(Date.now() / 1000) + 10 * 365 * 86400;
console.log(sign({ role: "anon", iss: "supabase", exp }));
console.log(sign({ role: "service_role", iss: "supabase", exp }));
