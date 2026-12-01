import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { getSessionFromRequest } from "@/lib/auth";
import { sendPushNotification } from "@/lib/push-service";

export async function POST(request: NextRequest) {
  try {
    const session = await getSessionFromRequest(request);

    if (!session?.user?.id || session.user.role !== "driver") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { rideId } = body;

    if (!rideId) {
      return NextResponse.json({ error: "Ride ID is required" }, { status: 400 });
    }

    // Get driver
    const { data: driver, error: driverError } = await supabaseAdmin!
      .from("drivers")
      .select("id")
      .eq("user_id", session.user.id)
      .single();

    if (driverError || !driver) {
      return NextResponse.json({ error: "Driver profile not found" }, { status: 404 });
    }

    // Get ride
    const { data: ride, error: rideError } = await supabaseAdmin!
      .from("rides")
      .select("id, rider_id, driver_id, status, pickup_zone, metadata")
      .eq("id", rideId)
      .single();

    if (rideError || !ride) {
      return NextResponse.json({ error: "Ride not found" }, { status: 404 });
    }

    if (ride.driver_id !== driver.id) {
      return NextResponse.json({ error: "You are not assigned to this ride" }, { status: 403 });
    }

    // Resolve driver name
    const { data: driverUser } = await supabaseAdmin!
      .from("users")
      .select("first_name, last_name")
      .eq("id", session.user.id)
      .single();

    const driverName = driverUser
      ? `${driverUser.first_name} ${driverUser.last_name}`.trim()
      : "Your driver";

    const nowIso = new Date().toISOString();
    const existingMeta = ride.metadata && typeof ride.metadata === 'object' ? ride.metadata : {};

    // Update rides metadata so Postgres Realtime fires
    await supabaseAdmin!
      .from("rides")
      .update({
        metadata: {
          ...existingMeta,
          driver_confirmed_en_route_at: nowIso,
        },
        updated_at: nowIso,
      })
      .eq("id", rideId);

    // Send push notification to rider
    await sendPushNotification([ride.rider_id], {
      title: "🛺 Driver On The Way!",
      body: `${driverName} confirmed they are actively on their way to ${ride.pickup_zone || 'your pickup location'}.`,
      type: "ride_update",
      data: {
        rideId,
        driverName,
        confirmedAt: nowIso,
        deeplink: `/rider/active-ride?rideId=${rideId}`,
      },
    }).catch((pushErr) => console.error("Confirm on way push notification failed:", pushErr));

    return NextResponse.json({
      success: true,
      message: "Rider notified that you are on your way",
      rideId,
    });
  } catch (error) {
    console.error("Confirm on way error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
