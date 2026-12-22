/**
 * Cloudflare Worker entry. All routing lives in api.js so tests can import it
 * (a Worker entry module may only export the handler).
 * Static UI + map geometry are served by the Assets binding (./public); only /api/* runs this code first.
 */
import { handleRequest } from "./api.js";

export default {
  fetch(request, env) {
    return handleRequest(request, env);
  },
};
