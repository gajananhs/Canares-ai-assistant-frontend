const { withAndroidManifest } = require('@expo/config-plugins');

/**
 * Android's own windowSoftInputMode="adjustResize" (the default every Expo/RN
 * project ships with) is supposed to shrink the screen when the keyboard
 * opens, so a bottom-pinned input stays above it. With edge-to-edge display
 * now forced on for all apps (SDK 54+, unrelated to any app.json setting),
 * that native resize no longer reliably happens, which is why the chat
 * composer was ending up hidden behind the keyboard.
 *
 * The fix is to stop asking the OS to resize the window at all (adjustPan
 * instead), and let React Native's own KeyboardAvoidingView (see
 * app/(tabs)/index.tsx) handle shrinking the layout purely in JS. Running
 * both adjustResize and KeyboardAvoidingView at once double-applies the
 * shrink, which is its own source of bugs — so this plugin and that
 * component are a matched pair; don't change one without the other.
 */
module.exports = function withAndroidSoftInputPan(config) {
  return withAndroidManifest(config, (config) => {
    const activities = config.modResults.manifest.application?.[0]?.activity ?? [];
    const mainActivity = activities.find((a) => a.$['android:name'] === '.MainActivity');
    if (mainActivity) {
      mainActivity.$['android:windowSoftInputMode'] = 'adjustPan';
    }
    return config;
  });
};
