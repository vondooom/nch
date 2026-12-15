// Android has no background location (Build 11+). expo-location's library
// AndroidManifest.xml always declares LocationTaskService with
// foregroundServiceType="location"; blockedPermissions only strips
// <uses-permission>, so mark the service tools:node="remove" to keep it out of
// the merged manifest. iOS is untouched.
const { withAndroidManifest } = require("expo/config-plugins");

const SERVICE = "expo.modules.location.services.LocationTaskService";

module.exports = function withNoAndroidLocationService(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest.$ = manifest.$ || {};
    manifest.$["xmlns:tools"] = manifest.$["xmlns:tools"] || "http://schemas.android.com/tools";

    const app = (manifest.application = manifest.application || [{ $: {} }])[0];
    const services = (app.service = app.service || []).filter((s) => s.$?.["android:name"] !== SERVICE);
    services.push({ $: { "android:name": SERVICE, "tools:node": "remove" } });
    app.service = services;
    return cfg;
  });
};
