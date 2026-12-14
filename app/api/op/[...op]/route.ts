import { createRouteHandler } from "@openpanel/nextjs/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Proxy first-party pour OpenPanel : le navigateur envoie ses événements à
// /api/op (même origine que l'app), ce qui évite le blocage par Brave Shields
// et autres bloqueurs de traceurs. Le serveur les relaie ensuite vers
// l'instance self-hosted (ANALYTICS_API_URL).
//
// Le script op1.js n'est jamais téléchargé à l'exécution : createRouteHandler
// irait le chercher sur https://openpanel.dev, sans contrôle d'empreinte. Il
// est servi en statique depuis public/op1.js, copie du traqueur du paquet
// @openpanel/web verrouillé par le lockfile (voir route.test.ts).
const relay = createRouteHandler({ apiUrl: process.env.ANALYTICS_API_URL });

export async function GET(req: Request) {
  if (new URL(req.url).pathname.endsWith("/op1.js")) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }
  return relay(req);
}

export const POST = relay;
