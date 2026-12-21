const { withAndroidStyles } = require('@expo/config-plugins');

/**
 * Android itself — not this app, and not Chrome — paints a solid yellow box
 * behind any field it just autofilled (the sign-in email field, say), as a
 * built-in signal that the value came from the user's save password/autofill
 * service. It's drawn from the app's theme, via a dedicated theme attribute
 * (`android:autofilledHighlight`), not from the TextInput's own style props,
 * so nothing in React/JS can turn it off — it has to be overridden in the
 * generated native theme, the same way windowSoftInputMode is overridden in
 * withAndroidSoftInputPan.js alongside this one.
 *
 * Setting it to transparent keeps autofill itself working (the field still
 * gets filled, suggestions still show) — only the yellow paint-over is gone.
 */
module.exports = function withNoAutofillHighlight(config) {
  return withAndroidStyles(config, (config) => {
    const appTheme = config.modResults.resources.style?.find((s) => s.$.name === 'AppTheme');
    if (appTheme) {
      const items = appTheme.item ?? (appTheme.item = []);
      const existing = items.find((i) => i.$.name === 'android:autofilledHighlight');
      if (existing) {
        existing._ = '@android:color/transparent';
      } else {
        items.push({ $: { name: 'android:autofilledHighlight' }, _: '@android:color/transparent' });
      }
    }
    return config;
  });
};
