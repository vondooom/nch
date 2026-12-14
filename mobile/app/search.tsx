import { Screen } from "@/components/ui";
import { BackHeader, ConnectGate, useConnectState } from "@/components/Connect";
import { PeopleSearch } from "@/components/PeopleSearch";

// Find people by name or handle (same search as the Friends tab, full screen).
// Results come only from the server.

export default function SearchScreen() {
  const { state } = useConnectState();
  return (
    <Screen>
      <BackHeader eyebrow="Friends" title="Find hunters" />
      {state !== "ready" ? <ConnectGate state={state} /> : <PeopleSearch autoFocus />}
    </Screen>
  );
}
