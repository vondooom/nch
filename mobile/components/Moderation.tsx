import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, type } from "@/constants/theme";
import { Button, Chip, ListRow, Sheet } from "@/components/ui";
import { ErrorLine } from "@/components/Connect";
import { confirm } from "@/lib/confirm";
import { blockUser, REPORT_DETAILS_MAX, REPORT_REASONS, reportContent, ReportReason, ReportTarget, unblockUser } from "@/lib/moderation";

// The "•••" menu on another hunter's profile and on feed posts:
// Report (reason + optional note) and Block / Unblock.

type Props = {
  userId: string;
  name: string;
  /** What "Report" points at. Defaults to the profile. */
  target?: { type: ReportTarget; id: string };
  blocked?: boolean;
  onBlockChange?: (blocked: boolean) => void;
};

export function ModerationMenu({ userId, name, target = { type: "profile", id: userId }, blocked, onBlockChange }: Props) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"menu" | "report" | "sent">("menu");
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const what = target.type === "profile" ? "profile" : "post";

  const close = () => {
    setOpen(false);
    setView("menu");
    setReason(null);
    setDetails("");
    setError(null);
  };

  async function send() {
    if (!reason) return setError("Pick a reason.");
    setBusy(true);
    const r = await reportContent(target.type, target.id, reason, details);
    setBusy(false);
    if (!r.ok) return setError(r.message);
    setError(null);
    setView("sent");
  }

  async function toggleBlock() {
    if (blocked) {
      if (!(await confirm(`Unblock ${name}?`, "They can find you and send a follow request again.", "Unblock"))) return;
    } else if (
      !(await confirm(
        `Block ${name}?`,
        "You stop following each other. They can't find you, follow you or see your posts, and you won't see theirs. They aren't told.",
        "Block",
      ))
    ) {
      return;
    }
    setBusy(true);
    const r = blocked ? await unblockUser(userId) : await blockUser(userId);
    setBusy(false);
    if (!r.ok) return setError(r.message);
    onBlockChange?.(!blocked);
    close();
  }

  return (
    <>
      <Pressable onPress={() => setOpen(true)} hitSlop={10} style={styles.dots} accessibilityRole="button" accessibilityLabel={`More options for ${name}`}>
        <Ionicons name="ellipsis-horizontal" size={20} color={colors.inkMuted} />
      </Pressable>
      <Sheet visible={open} onClose={close} eyebrow={name} title={view === "report" ? `Report ${what}` : view === "sent" ? "Thanks" : "Options"}>
        {view === "menu" ? (
          <View style={styles.card}>
            <ListRow icon="flag-outline" title={`Report ${what}`} subtitle="Spam, harassment, inappropriate content" onPress={() => setView("report")} />
            <ListRow
              icon={blocked ? "person-add-outline" : "remove-circle-outline"}
              title={blocked ? `Unblock ${name}` : `Block ${name}`}
              subtitle={blocked ? "Let them find and follow you again" : "Hide each other and stop following"}
              onPress={() => void toggleBlock()}
              last
            />
          </View>
        ) : view === "report" ? (
          <>
            <Text style={[type.body, { color: colors.inkMuted, marginBottom: spacing.md }]}>What&apos;s wrong with this {what}?</Text>
            <View style={styles.wrap}>
              {REPORT_REASONS.map((r) => (
                <Chip key={r.id} label={r.label} active={reason === r.id} onPress={() => setReason(r.id)} />
              ))}
            </View>
            <Text style={styles.label}>Anything else? (optional)</Text>
            <TextInput
              value={details}
              onChangeText={(v) => setDetails(v.slice(0, REPORT_DETAILS_MAX))}
              placeholder="What happened"
              placeholderTextColor={colors.inkFaint}
              style={[styles.input, { minHeight: 90 }]}
              multiline
              textAlignVertical="top"
              editable={!busy}
            />
            <ErrorLine msg={error} />
            <Button label={busy ? "Sending…" : "Send report"} icon="flag" onPress={() => void send()} disabled={busy || !reason} style={{ marginTop: spacing.md }} />
          </>
        ) : (
          <>
            <Text style={[type.body, { marginBottom: spacing.md }]}>
              Report sent. We review reports within 24 hours and remove content or accounts that break the rules.
            </Text>
            {!blocked ? (
              <Button label={`Block ${name} too`} icon="remove-circle-outline" variant="ghost" onPress={() => void toggleBlock()} disabled={busy} />
            ) : null}
            <Button label="Done" onPress={close} style={{ marginTop: spacing.sm }} />
          </>
        )}
        {view === "menu" ? <ErrorLine msg={error} /> : null}
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  dots: { padding: 6, borderRadius: radius.pill },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.md },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginBottom: spacing.md },
  label: { color: colors.inkFaint, fontSize: 13, letterSpacing: 0.2, marginBottom: 4 },
  input: {
    backgroundColor: colors.bgSunken,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.ink,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 16,
  },
});
