import { DurableObject } from "cloudflare:workers";
import { httpServerHandler } from "cloudflare:node";
import { app } from "../server/index.mjs";
import { connectDb, dbState } from "../server/db.mjs";

const port = 4000;
app.listen(port);
const serve = httpServerHandler({ port });

export class PilotApi extends DurableObject {
  connection = null;

  async fetch(request) {
    if (new URL(request.url).pathname === "/__probe") {
      return Response.json({ ok: true, runtime: "cloudflare-edge-api" });
    }
    if (dbState() !== "connected") {
      this.connection ??= connectDb({ initialize: false }).finally(() => {
        this.connection = null;
      });
      try {
        await this.connection;
      } catch {
        return Response.json({ message: "No pudimos conectar con el club." }, { status: 503 });
      }
    }
    return serve.fetch(request, this.env);
  }
}

export default {
  fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === "/__probe") return env.PILOT_API.getByName("club-piloto").fetch(request);
    if (path !== "/api" && !path.startsWith("/api/")) {
      return Response.json({ message: "Recurso no encontrado." }, { status: 404 });
    }
    return env.PILOT_API.getByName("club-piloto").fetch(request);
  },
};
