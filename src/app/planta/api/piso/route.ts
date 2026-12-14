import { NextResponse } from "next/server";
import { isFactoryUnlocked } from "@/lib/factory-session";
import { dataCacheKey, getDataVersion } from "@/services/data-version";
import { getFloorSnapshot } from "@/services/floor-snapshot";

/**
 * Snapshot de la planta para trabajar sin conexión (ver src/lib/floor). El
 * ETag es la versión de los datos (+ día + despliegue): si no cambió responde
 * 304 sin consultar nada más, así el sondeo del iPad casi no gasta egress de
 * Supabase. La versión se lee ANTES de armar el snapshot: si algo se escribe
 * mientras tanto, la versión siguiente es otra y el próximo sondeo lo trae.
 */
export async function GET(request: Request) {
  if (!(await isFactoryUnlocked())) {
    return new NextResponse(null, { status: 401 });
  }

  const etag = `"${dataCacheKey(await getDataVersion())}"`;

  if (request.headers.get("if-none-match") === etag) {
    return new NextResponse(null, {
      status: 304,
      headers: {
        "Cache-Control": "no-store",
        ETag: etag,
        // Aun sin cuerpo, el iPad necesita la hora del servidor para sus cronómetros.
        "X-Server-Time": String(Date.now()),
      },
    });
  }

  const snapshot = await getFloorSnapshot();
  return NextResponse.json(snapshot, {
    headers: {
      "Cache-Control": "no-store",
      ETag: etag,
      "X-Server-Time": String(snapshot.serverTime),
    },
  });
}
