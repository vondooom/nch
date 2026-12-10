import { Screen, ScreenHeader, EmptyState, goBack } from "@/components/ui";

// Trips (Build 8). Stub route for now: Friends → Trips lands here. Trip
// creation, RSVPs, the shared gear checklist and trip pins come next.

export default function TripsScreen() {
  return (
    <Screen>
      <ScreenHeader eyebrow="Friends" title="Trips" onBack={() => goBack("/friends")} />
      <EmptyState
        icon="compass-outline"
        title="No trips yet"
        body="Plan a hunt, fishing or camping trip with friends: who's going, when and where to meet, and who's bringing what. Trip planning is on its way in this update."
      />
    </Screen>
  );
}
