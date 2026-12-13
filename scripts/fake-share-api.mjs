// In-memory stand-in for the stored share-link API, for browser checks only.
// It keeps fictional plans in memory and makes no network or database calls.
export function createFakeShareApi() {
  const shares = new Map();
  let count = 0;
  async function handle(route, url) {
    if (!url.pathname.startsWith("/api/shares")) return false;
    const request = route.request();
    const id = url.pathname.split("/")[3];
    const method = request.method();
    if (method === "POST" && !id) {
      const { plan } = request.postDataJSON();
      if (Buffer.byteLength(JSON.stringify(plan)) > 60_000) {
        await route.fulfill({ status: 413, json: { error: "This plan is too large for a working share link. Copy the plan or print it to share it instead." } });
        return true;
      }
      const share = {
        id: `fictionalShare${String(count++).padStart(8, "0")}`,
        title: plan.lesson.title,
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 30 * 86400000).toISOString(),
      };
      shares.set(share.id, { share, plan });
      await route.fulfill({ status: 201, json: { share } });
    } else if (method === "GET" && !id) {
      await route.fulfill({ json: { shares: [...shares.values()].map((s) => s.share).reverse() } });
    } else if (method === "GET") {
      const found = shares.get(id);
      await route.fulfill(found
        ? { json: { plan: found.plan, expiresAt: found.share.expiresAt } }
        : { status: 404, json: { error: "This link was turned off or has expired." } });
    } else if (method === "DELETE") {
      shares.delete(id);
      await route.fulfill({ status: 204 });
    } else {
      await route.fulfill({ status: 405 });
    }
    return true;
  }
  return { shares, handle };
}
