/**
 * Local development only: forwards `/api-proxy/*` to API_PROXY_TARGET (for
 * example https://api.areisco.com) so the browser talks to its own origin and
 * the live API's CORS list does not need localhost. The browser's Origin is
 * dropped on the way, because the API rejects origins it does not know.
 *
 * Point NEXT_PUBLIC_API_URL at http://localhost:<port>/api-proxy/api/v1 to use
 * it. Without API_PROXY_TARGET, or in a production build, every request gets a
 * 404, so this route does nothing on the deployed site.
 */
import type { NextRequest } from "next/server";

const DROP_REQUEST = ["origin", "referer", "host", "connection", "content-length"];
const DROP_RESPONSE = ["content-encoding", "content-length", "transfer-encoding", "connection"];

async function forward(request: NextRequest, ctx: RouteContext<"/api-proxy/[...path]">) {
  const target = process.env.API_PROXY_TARGET;
  if (!target || process.env.NODE_ENV === "production") {
    return new Response("Not found", { status: 404 });
  }

  const { path } = await ctx.params;
  const url = `${target.replace(/\/$/, "")}/${path.join("/")}${request.nextUrl.search}`;

  const headers = new Headers(request.headers);
  for (const name of DROP_REQUEST) headers.delete(name);

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const upstream = await fetch(url, {
    method: request.method,
    headers,
    body: hasBody ? await request.arrayBuffer() : undefined,
    redirect: "manual",
  });

  const out = new Headers(upstream.headers);
  for (const name of DROP_RESPONSE) out.delete(name);

  return new Response(upstream.body, { status: upstream.status, headers: out });
}

export {
  forward as GET,
  forward as POST,
  forward as PUT,
  forward as PATCH,
  forward as DELETE,
};
