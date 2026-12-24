import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../src/components/Text';
import { colors, spacing, type } from '../src/theme';

/**
 * Public, unauthenticated page. Meta requires a reachable privacy policy URL
 * before an app can be published, and the WhatsApp webhook will not deliver
 * until it is. Kept as a route in this app so the URL lives wherever the app
 * is deployed.
 */

const UPDATED = '24 December 2026';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.h2}>{title}</Text>
      {children}
    </View>
  );
}

function P({ children }: { children: React.ReactNode }) {
  return <Text style={styles.p}>{children}</Text>;
}

function Bullet({ children }: { children: React.ReactNode }) {
  return (
    <View style={styles.bulletRow}>
      <Text style={styles.bulletDot}>•</Text>
      <Text style={styles.bulletText}>{children}</Text>
    </View>
  );
}

export default function Privacy() {
  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <Text style={styles.h1}>Privacy Policy</Text>
      <Text style={styles.meta}>CanaresAI Assistant · Last updated {UPDATED}</Text>

      <P>
        CanaresAI Assistant is operated by Canares Automation Pvt. Ltd., Plot No. 85/0,
        Industrial Suburb, Industrial Layout, Yeshwanthpur, Bengaluru 560022, India. This
        policy explains what the application collects, why, and how it is handled.
      </P>

      <Section title="Information we collect">
        <Bullet>Account details you provide: name, email address, time zone, and a hashed password.</Bullet>
        <Bullet>Calendar data, where you connect a Google account: events and reminders, and the access tokens needed to read and write them.</Bullet>
        <Bullet>WhatsApp messages sent to or from the business number connected to this application, including the sender's phone number and WhatsApp profile name.</Bullet>
        <Bullet>Your mobile number, once you confirm it.</Bullet>
        <Bullet>Only if you switch on &ldquo;Missed &amp; declined calls&rdquo; in the Android app: for each call on that phone, the other party&rsquo;s number, the time, and whether the call was missed, declined, answered or dialled, read from the phone&rsquo;s call log so the assistant can return calls you did not take. Only missed and declined calls are stored. Calls are never listened to or recorded by the app, and nothing is read while the feature is off.</Bullet>
        <Bullet>Documents you upload for analysis, and text extracted from them.</Bullet>
        <Bullet>Reminders, events, call notes, and other content you create in the application.</Bullet>
        <Bullet>Basic technical logs needed to operate and secure the service.</Bullet>
      </Section>

      <Section title="How we use it">
        <P>
          Your information is used to provide the features you ask for: scheduling reminders
          and calendar events, sending and receiving WhatsApp messages, analysing documents you
          upload, and answering your requests in the assistant. It is not sold, rented, or used
          for advertising.
        </P>
      </Section>

      <Section title="Third-party services">
        <P>
          Operating the application requires sending some data to the providers below, each
          under its own privacy policy:
        </P>
        <Bullet>Google — calendar access, when you connect a Google account.</Bullet>
        <Bullet>Meta Platforms — delivery of WhatsApp messages through the WhatsApp Business Platform.</Bullet>
        <Bullet>Google Gemini — processing the text of requests, messages, and documents to generate responses.</Bullet>
        <Bullet>Razorpay — payment processing, if you purchase a plan. Card details are handled by Razorpay and never reach our servers.</Bullet>
        <Bullet>MongoDB Atlas and Render — database and application hosting.</Bullet>
      </Section>

      <Section title="Retention">
        <P>
          Data is kept while your account is active. You can ask us to delete your account and
          its data at any time, and we will do so except where we are required to keep records
          by law. Disconnecting your Google account revokes our access and removes the stored
          tokens.
        </P>
      </Section>

      <Section title="Security">
        <P>
          Data is transmitted over encrypted connections. Access tokens and passwords are
          stored encrypted or hashed. Access is limited to those who need it to run the
          service. No system is perfectly secure, and we do not claim otherwise.
        </P>
      </Section>

      <Section title="Your rights">
        <P>
          You may request a copy of your data, ask for it to be corrected, or ask for it to be
          deleted. Write to the address below and we will respond within a reasonable period.
        </P>
      </Section>

      <Section title="Children">
        <P>
          This application is intended for business use and is not directed at children under
          the age of 18.
        </P>
      </Section>

      <Section title="Changes">
        <P>
          If this policy changes, the revised version will be posted on this page with a new
          date above.
        </P>
      </Section>

      <Section title="Contact">
        <P>
          Canares Automation Pvt. Ltd.{'\n'}
          Plot No. 85/0, Industrial Suburb, Industrial Layout,{'\n'}
          Yeshwanthpur, Bengaluru 560022, India{'\n'}
          Email: gajanan@canares.com
        </P>
      </Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  content: { padding: spacing.lg, maxWidth: 760, width: '100%', alignSelf: 'center', paddingBottom: spacing.xl },
  h1: { ...type.h1, color: colors.text, marginBottom: spacing.xs },
  meta: { ...type.small, color: colors.textMuted, marginBottom: spacing.lg },
  section: { marginTop: spacing.lg },
  h2: { ...type.h2, color: colors.text, marginBottom: spacing.sm },
  p: { ...type.body, color: colors.textMuted, lineHeight: 22 },
  bulletRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.xs },
  bulletDot: { ...type.body, color: colors.textMuted },
  bulletText: { ...type.body, color: colors.textMuted, flex: 1, lineHeight: 22 },
});
