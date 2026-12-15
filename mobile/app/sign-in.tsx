import { useState } from "react";
import { ActivityIndicator, Image, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { colors, radius, spacing, type } from "@/constants/theme";
import { Button, Card, Header, Screen } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { LINKS } from "@/lib/links";
import { isSupabaseConfigured, SYNC_OFF_LINE } from "@/lib/supabase";

// Email one-time code sign-in. Two steps: send the code, type the code.
// A quiet "Sign in with password" link covers accounts that have a password
// (the App Review account) — sign-in only, no password sign-up.

const looksLikeEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());

export default function SignInScreen() {
  const { user, signInWithEmail, verifyOtp, signInWithPassword } = useAuth();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [mode, setMode] = useState<"code" | "password">("code");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const close = () => (router.canGoBack() ? router.back() : router.replace("/tracker"));

  async function send() {
    if (!looksLikeEmail(email)) {
      setMsg("That email doesn't look right — check for a typo.");
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      await signInWithEmail(email);
      setCode("");
      setStep("code");
      setMsg(`Code sent to ${email.trim()}. Check spam if it's not there in a minute.`);
    } catch (e) {
      setMsg(`Couldn't send the code: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    if (code.trim().length < 6) {
      setMsg("Enter the 6-digit code from the email.");
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      await verifyOtp(email, code);
      close();
    } catch (e) {
      setMsg(`${e instanceof Error ? e.message : String(e)} — codes expire, so send a fresh one if it's been a while.`);
    } finally {
      setBusy(false);
    }
  }

  async function passwordSignIn() {
    if (!looksLikeEmail(email)) {
      setMsg("That email doesn't look right — check for a typo.");
      return;
    }
    if (!password) {
      setMsg("Enter your password.");
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      await signInWithPassword(email, password);
      setPassword("");
      close();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const switchMode = () => {
    setMode((m) => (m === "code" ? "password" : "code"));
    setStep("email");
    setPassword("");
    setMsg(null);
  };

  return (
    <Screen>
      <Header
        eyebrow="Account"
        title="Sign in"
        right={
          <Pressable onPress={close} style={styles.close} accessibilityLabel="Close" hitSlop={8}>
            <Ionicons name="close" size={22} color={colors.accent} />
          </Pressable>
        }
      />

      <Image source={require("../assets/logo.png")} style={styles.logo} resizeMode="contain" accessibilityLabel="Local Hunts" />

      {user ? (
        <Card>
          <Text style={type.h3}>You&apos;re signed in</Text>
          <Text style={[type.body, { color: colors.inkMuted, marginVertical: spacing.sm }]}>{user.email}</Text>
          <Button label="Back to the logbook" icon="arrow-back" onPress={close} />
        </Card>
      ) : !isSupabaseConfigured ? (
        <Card>
          <Text style={type.h3}>Sign-in isn&apos;t on yet</Text>
          <Text style={[type.body, { color: colors.inkMuted, marginTop: spacing.sm }]}>{SYNC_OFF_LINE}</Text>
        </Card>
      ) : (
        <Card>
          <Text style={[type.body, { color: colors.inkMuted, marginBottom: spacing.md }]}>
            {mode === "code"
              ? "No password. We email you a 6-digit code, you type it in, done. Logs stay on this phone until you sign in. After you sign in, your hunts sync to your account."
              : "For accounts that already have a password."}
          </Text>

          <Text style={styles.label}>Email</Text>
          <TextInput
            value={email}
            onChangeText={(v) => {
              setEmail(v);
              if (step === "code") setStep("email");
            }}
            placeholder="you@example.com"
            placeholderTextColor={colors.inkFaint}
            style={styles.input}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            returnKeyType={mode === "code" ? "send" : "next"}
            onSubmitEditing={mode === "code" ? send : undefined}
            editable={!busy}
          />

          {mode === "password" ? (
            <>
              <Text style={styles.label}>Password</Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Password"
                placeholderTextColor={colors.inkFaint}
                style={styles.input}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="current-password"
                textContentType="password"
                returnKeyType="go"
                onSubmitEditing={passwordSignIn}
                editable={!busy}
              />
              <Button label="Sign in" icon="log-in-outline" onPress={passwordSignIn} disabled={busy} style={{ marginTop: spacing.md }} />
            </>
          ) : step === "code" ? (
            <>
              <Text style={styles.label}>6-digit code</Text>
              <TextInput
                value={code}
                onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
                placeholder="123456"
                placeholderTextColor={colors.inkFaint}
                style={[styles.input, styles.code]}
                keyboardType="number-pad"
                autoComplete="one-time-code"
                textContentType="oneTimeCode"
                maxLength={6}
                returnKeyType="done"
                onSubmitEditing={verify}
                editable={!busy}
                autoFocus
              />
              <Button label="Verify & sign in" icon="checkmark-circle" onPress={verify} disabled={busy} style={{ marginTop: spacing.md }} />
              <Button label="Send a new code" icon="refresh" variant="ghost" onPress={send} disabled={busy} style={{ marginTop: spacing.sm }} />
            </>
          ) : (
            <Button label="Send code" icon="mail" onPress={send} disabled={busy} style={{ marginTop: spacing.md }} />
          )}

          {busy ? <ActivityIndicator color={colors.accent} style={{ marginTop: spacing.md }} /> : null}
          {msg ? <Text style={[type.caption, { marginTop: spacing.md, fontSize: 13 }]}>{msg}</Text> : null}

          <Pressable onPress={switchMode} hitSlop={8} style={styles.altLink} accessibilityRole="button" disabled={busy}>
            <Text style={styles.altText}>{mode === "code" ? "Sign in with password" : "Use an email code instead"}</Text>
          </Pressable>
        </Card>
      )}

      {!user ? (
        <Text style={[type.caption, styles.terms]}>
          By signing in you agree to the{" "}
          <Text style={styles.link} onPress={() => void Linking.openURL(LINKS.terms)} accessibilityRole="link">
            Terms
          </Text>{" "}
          and{" "}
          <Text style={styles.link} onPress={() => void Linking.openURL(LINKS.privacy)} accessibilityRole="link">
            Privacy Policy
          </Text>
          . No tolerance for objectionable content or abusive users.
        </Text>
      ) : null}

      <View style={styles.privacy}>
        <Ionicons name="lock-closed" size={12} color={colors.inkFaint} />
        <Text style={[type.caption, { fontSize: 12 }]}>Your hunt data is yours. We don&apos;t share or sell it.</Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  logo: { width: 168, height: 168, alignSelf: "center", marginBottom: spacing.md, borderRadius: radius.lg },
  close: { padding: 10, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, width: 46, height: 46, alignItems: "center", justifyContent: "center" },
  label: { color: colors.inkFaint, fontSize: 13, letterSpacing: 0.2, marginBottom: 4, marginTop: spacing.sm },
  input: {
    backgroundColor: colors.bgSunken,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.ink,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 16,
  },
  code: { fontSize: 26, letterSpacing: 8, textAlign: "center", fontVariant: ["tabular-nums"] },
  altLink: { alignSelf: "center", marginTop: spacing.md, paddingVertical: 4 },
  altText: { color: colors.inkFaint, fontSize: 13, textDecorationLine: "underline" },
  terms: { textAlign: "center", fontSize: 12, marginTop: spacing.md, paddingHorizontal: spacing.md },
  link: { color: colors.accent, textDecorationLine: "underline" },
  privacy: { flexDirection: "row", alignItems: "center", gap: 6, justifyContent: "center", marginTop: spacing.lg },
});
