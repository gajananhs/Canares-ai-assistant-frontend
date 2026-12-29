// Converted from app.json so googleServicesFile can read an EAS file-type
// environment variable at build time (app.json can't read process.env).
// Locally, expo still falls back to ./google-services.json sitting in the
// project root (gitignored, never committed) if the env var isn't set.
export default {
  expo: {
    name: 'CanaresAI Assistant',
    slug: 'canares-ai-assistant',
    version: '0.1.0',
    orientation: 'portrait',
    // "canaresai" is the app's own deep-link scheme. The package name is
    // also registered here so Android has an intent filter for it: Google's
    // Android OAuth client redirects to "<package name>:/oauthredirect" (a
    // policy requirement — see src/auth/useGoogleSignIn.ts), and without a
    // matching intent filter there's nothing to catch that redirect.
    scheme: ['canaresai', 'com.canares.aiassistant'],
    userInterfaceStyle: 'light',
    backgroundColor: '#EEF1F7',
    ios: {
      supportsTablet: true,
      bundleIdentifier: 'com.canares.aiassistant',
    },
    android: {
      package: 'com.canares.aiassistant',
      googleServicesFile: process.env.GOOGLE_SERVICES_JSON ?? './google-services.json',
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: '#EEF1F7',
      },
      // SET_ALARM is what lets a reminder land in the phone's own Clock app
      // (see src/lib/nativeAlarm.ts). Android refuses the AlarmClock intent
      // with a SecurityException without it; it is a normal-level permission,
      // granted at install with no prompt.
      //
      // The three after it belong to "Missed & declined calls" (see
      // app/settings/call-cover.tsx and modules/call-monitor): READ_PHONE_STATE
      // tells the app a call on this SIM has ended, READ_CALL_LOG tells it who
      // called and whether the call was missed or declined (Android only hands
      // the number to apps holding it), and REQUEST_IGNORE_BATTERY_OPTIMIZATIONS
      // lets the app show Android's own "run unrestricted" prompt so a report
      // is not held back when the app has not been opened for a while. The
      // first two are runtime permissions: nothing is granted until the person
      // switches the feature on and answers Android's dialogs. They are also
      // declared in the module's own manifest; listing them here keeps every
      // permission this app ships with visible in one place.
      //
      // READ_CALL_LOG is a restricted permission on Google Play (it needs a
      // declaration form and an approved use case). This app is distributed as
      // an APK, where that does not apply — revisit before any Play listing.
      permissions: [
        'android.permission.POST_NOTIFICATIONS',
        'com.android.alarm.permission.SET_ALARM',
        'android.permission.READ_PHONE_STATE',
        'android.permission.READ_CALL_LOG',
        // Sends the call forwarding codes (src/lib/callForwarding.ts).
        'android.permission.CALL_PHONE',
        'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
      ],
      // "pan" shifts the whole screen up so the focused field stays above
      // the keyboard, instead of resizing the window. SDK 58's edge-to-edge
      // default fought with React Native's own KeyboardAvoidingView under
      // the default "resize" mode: the two disagreed on how much room the
      // keyboard took, and the chat composer ended up rendered partly
      // behind it while typing. With "pan", Android alone decides the
      // shift and there's nothing left for KeyboardAvoidingView to fight.
      softwareKeyboardLayoutMode: 'pan',
      blockedPermissions: [
        'android.permission.SYSTEM_ALERT_WINDOW',
        'android.permission.READ_EXTERNAL_STORAGE',
        'android.permission.WRITE_EXTERNAL_STORAGE',
      ],
    },
    web: {
      bundler: 'metro',
      output: 'static',
      favicon: './assets/favicon.png',
    },
    plugins: [
      'expo-router',
      'expo-secure-store',
      // Plays call recordings inside the app. Playback only: no recording, and
      // nothing that keeps playing once the app is in the background.
      ['expo-audio', { recordAudioAndroid: false, enableBackgroundPlayback: false }],
      'expo-document-picker',
      'expo-sharing',
      // Web build only: lets Google's sign-in page open in a browser tab
      // and hand control back to the app — see src/auth/useGoogleSignIn.web.ts.
      'expo-web-browser',
      // Native (Android/iOS) Google sign-in via the device's own account
      // picker — see src/auth/useGoogleSignIn.ts (no ".web"). No options
      // passed: that makes the plugin read android/google-services.json
      // (already set up for push notifications, see GOOGLE_SERVICES_JSON
      // above) for its Android setup, rather than requiring an iosUrlScheme
      // we don't have (this app doesn't build for iOS yet).
      '@react-native-google-signin/google-signin',
      [
        'expo-notifications',
        {
          icon: './assets/adaptive-icon.png',
          color: '#EEF1F7',
        },
      ],
      'expo-status-bar',
      // Roboto is built into the app rather than left to the phone: several
      // Android makers replace the system font, so "the default font" is not
      // the same face on every device. Registering the weights as one family
      // is what lets a style say fontFamily 'Roboto' with any fontWeight
      // (see src/theme.ts and src/components/Text.tsx).
      [
        'expo-font',
        {
          android: {
            fonts: [
              {
                fontFamily: 'Roboto',
                fontDefinitions: [
                  { path: './assets/fonts/Roboto_400Regular.ttf', weight: 400 },
                  { path: './assets/fonts/Roboto_400Regular_Italic.ttf', weight: 400, style: 'italic' },
                  { path: './assets/fonts/Roboto_500Medium.ttf', weight: 500 },
                  { path: './assets/fonts/Roboto_600SemiBold.ttf', weight: 600 },
                  { path: './assets/fonts/Roboto_700Bold.ttf', weight: 700 },
                ],
              },
            ],
          },
          ios: {
            fonts: [
              './assets/fonts/Roboto_400Regular.ttf',
              './assets/fonts/Roboto_400Regular_Italic.ttf',
              './assets/fonts/Roboto_500Medium.ttf',
              './assets/fonts/Roboto_600SemiBold.ttf',
              './assets/fonts/Roboto_700Bold.ttf',
            ],
          },
        },
      ],
      [
        'expo-splash-screen',
        {
          image: './assets/splash-icon.png',
          resizeMode: 'contain',
          backgroundColor: '#EEF1F7',
        },
      ],
      './plugins/withAndroidSoftInputPan.js',
      './plugins/withNoAutofillHighlight.js',
      [
        'expo-speech-recognition',
        {
          microphonePermission: 'Allow Canares AI Assistant to use the microphone so you can talk to it instead of typing.',
          speechRecognitionPermission: 'Allow Canares AI Assistant to recognize your speech.',
        },
      ],
      [
        'expo-contacts',
        {
          contactsPermission: 'Allow Canares AI Assistant to read your contacts so you can pick who to call.',
        },
      ],
    ],
    experiments: {
      typedRoutes: true,
    },
    icon: './assets/icon.png',
    owner: 'hitman3753',
    extra: {
      router: {
        asyncRoutes: {
          web: true,
        },
      },
      // Previously linked to the "jacksonmongbam121" EAS account/project,
      // whose free-tier Android build quota was exhausted; this is the
      // fresh project `eas init` created under the "hitman3753" account.
      eas: {
        projectId: '48401bbb-fe97-4d5f-b7c8-2ef5195e90b1',
      },
    },
  },
};
