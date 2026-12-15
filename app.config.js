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
    scheme: 'canaresai',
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
      permissions: ['android.permission.POST_NOTIFICATIONS'],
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
      'expo-document-picker',
      [
        'expo-notifications',
        {
          icon: './assets/adaptive-icon.png',
          color: '#EEF1F7',
        },
      ],
      'expo-status-bar',
      [
        'expo-splash-screen',
        {
          image: './assets/splash-icon.png',
          resizeMode: 'contain',
          backgroundColor: '#EEF1F7',
        },
      ],
      './plugins/withAndroidSoftInputPan.js',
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
    extra: {
      router: {
        asyncRoutes: {
          web: true,
        },
      },
      eas: {
        projectId: '52eb7894-4332-4020-9654-8e4e0c0b2197',
      },
    },
    owner: 'jacksonmongbams-team',
  },
};
