import MapView, { Circle, Marker, Polyline, PROVIDER_DEFAULT } from "react-native-maps";
import { Platform, StyleSheet, View } from "react-native";
import { colors } from "@/constants/theme";
import { LatLon } from "@/lib/geo";
import { TrackPoint } from "@/lib/track";
import { Waypoint, WAYPOINT_KINDS } from "@/lib/waypoints";

// Satellite imagery via react-native-maps (Apple Maps on iOS). Native only —
// Metro resolves NativeMap.web.tsx for the web bundle, so react-native-maps is
// never pulled into `expo export --platform web`.

// Android's default provider is Google Maps, which crashes without a Maps API
// key (none is configured in app.json). Until one is, Android uses the
// built-in tactical map only.
export const nativeMapAvailable = Platform.OS === "ios";

type Props = {
  center: LatLon;
  mpp: number;
  track: TrackPoint[];
  waypoints: Waypoint[];
  me: TrackPoint | null;
  onPressWaypoint: (id: string) => void;
  height?: number;
  /** Blind access routes (truck → blind). */
  routes?: { id: string; points: LatLon[] }[];
};

export function NativeMap({ center, mpp, track, waypoints, me, onPressWaypoint, height = 360, routes = [] }: Props) {
  // ~390 px across the card → span in degrees from meters-per-pixel.
  const latDelta = (mpp * 390) / 111320;
  return (
    <View style={[styles.wrap, { height }]}>
      <MapView
        style={StyleSheet.absoluteFill}
        provider={PROVIDER_DEFAULT}
        mapType="hybrid"
        region={{ latitude: center.lat, longitude: center.lon, latitudeDelta: latDelta, longitudeDelta: latDelta }}
        showsCompass
        showsScale
        rotateEnabled={false}
        pitchEnabled={false}
      >
        {routes.map((r) =>
          r.points.length > 1 ? (
            <Polyline
              key={`route-${r.id}`}
              coordinates={r.points.map((p) => ({ latitude: p.lat, longitude: p.lon }))}
              strokeColor={colors.good}
              strokeWidth={3}
              lineDashPattern={[4, 6]}
            />
          ) : null,
        )}
        {track.length > 1 ? (
          <Polyline
            coordinates={track.map((p) => ({ latitude: p.lat, longitude: p.lon }))}
            strokeColor={colors.trail}
            strokeWidth={4}
          />
        ) : null}
        {waypoints.map((w) => (
          <Marker
            key={w.id}
            coordinate={{ latitude: w.lat, longitude: w.lon }}
            title={w.label}
            description={WAYPOINT_KINDS[w.kind].label}
            pinColor={WAYPOINT_KINDS[w.kind].color}
            onPress={() => onPressWaypoint(w.id)}
          />
        ))}
        {me ? (
          <>
            {me.acc ? (
              <Circle
                center={{ latitude: me.lat, longitude: me.lon }}
                radius={me.acc}
                strokeColor="rgba(62,124,166,0.6)"
                fillColor="rgba(62,124,166,0.15)"
              />
            ) : null}
            <Circle center={{ latitude: me.lat, longitude: me.lon }} radius={Math.max(2, mpp * 5)} strokeColor="#FFFFFF" fillColor="#3E7CA6" />
          </>
        ) : null}
      </MapView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: 14, overflow: "hidden", borderWidth: 1, borderColor: colors.border },
});
