import { fieldConditions } from "@/lib/environment";
import { validCoordinates } from "@/lib/field-data";
import { authorizeOperation } from "@/lib/supabase-server";

export async function GET(request: Request) {
    const denied = await authorizeOperation(request);
    if (denied) return denied;
    const query = new URL(request.url).searchParams;
    const lat = query.get("lat");
    const lng = query.get("lng");
    if (!lat?.trim() || !lng?.trim() || !validCoordinates(Number(lat), Number(lng))) {
        return Response.json({ error: "Valid latitude and longitude are required." }, { status: 400 });
    }
    return Response.json(await fieldConditions(Number(lat), Number(lng)), { headers: { "Cache-Control": "private, no-store" } });
}
