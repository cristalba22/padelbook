import { DurableObject } from "cloudflare:workers";
import { httpServerHandler } from "cloudflare:node";
import { app } from "../server/index.mjs";
import { connectDb, dbState } from "../server/db.mjs";

const port = 4000;
app.listen(port);
const serve = httpServerHandler({ port });

export class MulticlubApi extends DurableObject {
  connection = null;

  async fetch(request) {
    if (dbState() !== "connected") {
      this.connection ??= connectDb({ checkData: false }).finally(() => {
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
    if (path !== "/api" && !path.startsWith("/api/")) {
      return Response.json({ message: "Recurso no encontrado." }, { status: 404 });
    }
    return env.MULTICLUB_API.getByName("multiclub-staging").fetch(request);
  },
};
