export const config = { path: ["/api", "/google", "/oauth", "/health"] };
let loading;
export default async function pilot(request) {
  const url = new URL(request.url);
  const fail = (status, error) =>
    Response.json(
      { error },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  if (
    !config.path.includes(url.pathname) ||
    url.origin !== process.env.APP_ORIGIN ||
    url.protocol !== "https:"
  )
    return fail(403, "Use the official KobaPair address.");
  if ((url.pathname === "/api" ? "POST" : "GET") !== request.method)
    return fail(405, "Unsupported method.");
  if (url.pathname === "/api" && request.headers.get("origin") !== url.origin)
    return fail(403, "Invalid origin.");
  try {
    process.env.KOBA_FUNCTION = "1";

    loading ??= import("../../server.mjs").catch((e) => {
      loading = undefined;
      throw e;
    });
    const { handleRequest } = await loading;
    const body = Buffer.from(await request.arrayBuffer());
    if (body.length > 4000000)
      return fail(413, "Split this batch into smaller files.");
    const req = {
      method: request.method,
      url: url.pathname + url.search,
      headers: { ...Object.fromEntries(request.headers), host: url.host },
      async *[Symbol.asyncIterator]() {
        yield body;
      },
    };
    const headers = new Headers();
    let status = 200,
      content;
    const res = {
      headersSent: false,
      setHeader(k, v) {
        headers.set(k, v);
      },
      writeHead(n, h) {
        status = n;
        for (const [k, v] of Object.entries(h)) headers.set(k, v);
      },
      end(value) {
        content = value;
        this.headersSent = true;
      },
    };
    await handleRequest(req, res);
    if (!res.headersSent) return fail(503, "Please try again.");
    return finish(url.pathname, status, headers, content);
  } catch {
    return fail(503, "KobaPair unavailable. Please try again later.");
  }
}

// Netlify forwards query parameters across redirects. Never forward OAuth
// callback parameters into the application URL or its asset requests.
export function finish(path, status, headers, content) {
  if (path === "/oauth" && status === 302) {
    const target = headers.get("location");
    if (!["/#account", "/#google-error"].includes(target))
      throw Error("Invalid callback destination");
    headers.delete("location");
    headers.set("Content-Type", "text/html; charset=utf-8");
    headers.set("Cache-Control", "no-store");
    headers.set("Referrer-Policy", "no-referrer");
    return new Response(
      `<!doctype html><html lang="en"><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${target}"><title>KobaPair</title><a href="${target}">Continue to KobaPair</a></html>`,
      { status: 200, headers },
    );
  }
  return new Response(content, { status, headers });
}
