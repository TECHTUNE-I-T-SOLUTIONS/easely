import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { getSessionFromRequest } from "@/lib/auth";
import { sendPushNotification } from "@/lib/push-service";
import { emitRideRequest } from "@/lib/push-emitters";

const FREE_DEFERRAL_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const LATE_DEFERRAL_PENALTY_PERCENT = 0.30; // 30% penalty

export async function POST(request: NextRequest) {
  try {
    const session = await getSessionFromRequest(request);

    if (!session?.user?.id || session.user.role !== "driver") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { rideId, reason } = body;

    if (!rideId) {
      return NextResponse.json({ error: "Ride ID is required" }, { status: 400 });
    }

    // Get driver profile
    const { data: driver, error: driverError } = await supabaseAdmin!
      .from("drivers")
      .select("id, user_id, pending_lateness_penalty")
      .eq("user_id", session.user.id)
      .single();

    if (driverError || !driver) {
      return NextResponse.json({ error: "Driver profile not found" }, { status: 404 });
    }

    // Get ride
    const { data: ride, error: rideError } = await supabaseAdmin!
      .from("rides")
      .select("id, rider_id, driver_id, status, fare_amount, pickup_zone, destination_zone, distance_km, accepted_at, metadata")
      .eq("id", rideId)
      .single();

    if (rideError || !ride) {
      return NextResponse.json({ error: "Ride not found" }, { status: 404 });
    }

    if (ride.driver_id !== driver.id) {
      return NextResponse.json({ error: "You are not assigned to this ride" }, { status: 403 });
    }

    if (ride.status !== "accepted") {
      return NextResponse.json({ error: "Only accepted rides can be deferred" }, { status: 400 });
    }

    const now = Date.now();
    const acceptedAtTime = ride.accepted_at
      ? new Date(ride.accepted_at.includes('Z') ? ride.accepted_at : ride.accepted_at + 'Z').getTime()
      : now;
    const elapsed = now - acceptedAtTime;
    const isWithinFreeWindow = elapsed <= FREE_DEFERRAL_WINDOW_MS;

    let penaltyApplied = 0;
    if (!isWithinFreeWindow) {
      // Apply 30% penalty for late deferral after 5 minutes
      penaltyApplied = Math.round((ride.fare_amount || 0) * LATE_DEFERRAL_PENALTY_PERCENT);
      const currentPenalty = Number(driver.pending_lateness_penalty || 0);
      const updatedPenalty = currentPenalty + penaltyApplied;

      await supabaseAdmin!
        .from("drivers")
        .update({ pending_lateness_penalty: updatedPenalty })
        .eq("id", driver.id);

      await supabaseAdmin!.from("driver_penalties").insert({
        driver_id: driver.id,
        ride_id: rideId,
        penalty_type: "cancellation",
        penalty_amount: penaltyApplied,
        penalty_percent: LATE_DEFERRAL_PENALTY_PERCENT,
        ride_fare_amount: ride.fare_amount || 0,
        status: "pending",
        metadata: {
          reason: reason || "Driver deferred ride after 5-minute window",
          elapsed_minutes: Math.round(elapsed / 60000),
        },
      });

      // Notify driver about penalty
      await sendPushNotification([session.user.id], {
        title: "Late Deferral Penalty Applied",
        body: `A 30% penalty fee (₦${penaltyApplied.toLocaleString()}) was added to your settlement for deferring ride #${rideId.slice(0, 8)} after 5 minutes.`,
        type: "ride_update",
        data: { rideId, penaltyApplied },
      });
    }

    // Revert ride to dispatched status and clear assigned driver
    const { error: updateError } = await supabaseAdmin!
      .from("rides")
      .update({
        status: "dispatched",
        driver_id: null,
        assigned_driver_id: null,
        accepted_at: null,
        updated_at: new Date().toISOString(),
        metadata: {
          ...(ride.metadata && typeof ride.metadata === 'object' ? ride.metadata : {}),
          deferred_by_driver: driver.id,
          deferred_reason: reason || "Driver handed over ride",
          deferred_at: new Date().toISOString(),
          is_free_deferral: isWithinFreeWindow,
        },
      })
      .eq("id", rideId);

    if (updateError) {
      return NextResponse.json({ error: "Failed to defer ride" }, { status: 500 });
    }

    // Reset driver availability_status back to 'online'
    try {
      await supabaseAdmin!
        .from("drivers")
        .update({
          availability_status: "online",
          updated_at: new Date().toISOString(),
        })
        .eq("id", driver.id);
    } catch (statusErr) {
      console.warn("Failed to reset driver availability_status to online:", statusErr);
    }

    // Rebroadcast ride as available to other nearby drivers
    await emitRideRequest(
      ride.id,
      ride.pickup_zone,
      ride.destination_zone,
      ride.fare_amount || 0,
      ride.distance_km || 0
    );

    // Notify rider
    await sendPushNotification([ride.rider_id], {
      title: "Ride Re-matching 🛺",
      body: isWithinFreeWindow
        ? "Your driver handed over this trip to another nearby driver. We are finding your new driver now."
        : "Your driver was delayed and your ride has been handed over. We are finding a new driver for you now.",
      type: "ride_update",
      data: { rideId, type: "ride_deferred_rematch" },
    });

    return NextResponse.json({
      success: true,
      message: isWithinFreeWindow
        ? "Ride deferred within free window. Rebroadcasted to nearby drivers."
        : `Ride deferred. 30% penalty (₦${penaltyApplied.toLocaleString()}) applied. Rebroadcasted to nearby drivers.`,
      isWithinFreeWindow,
      penaltyApplied,
      rideId,
    });
  } catch (error) {
    console.error("Defer ride error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
