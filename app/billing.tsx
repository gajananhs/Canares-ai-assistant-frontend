import React, { useState } from 'react';
import { Platform, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../src/components/Text';
import { Stack } from 'expo-router';
import { ApiError } from '../src/api/client';
import { subscriptions } from '../src/api/endpoints';
import { entityId, type PaymentRecord, type Plan } from '../src/api/types';
import { useAuth } from '../src/auth/AuthContext';
import { Body, Button, Card, Empty, ErrorNote, H2, IconTile, Loading, Pill } from '../src/components/ui';
import { SettingsBackButton } from '../src/components/SettingsCommon';
import { friendlyError } from '../src/lib/errors';
import {
  CheckoutDismissedError,
  CheckoutUnavailableError,
  isCheckoutSupported,
  openCheckout,
} from '../src/lib/razorpay';
import { useApi } from '../src/lib/useApi';
import { colors, radius, spacing, type, edge } from '../src/theme';

function formatInr(rupees: number): string {
  return `₹${rupees.toLocaleString('en-IN')}`;
}

function formatMinor(amountMinor?: number | null, currency = 'INR'): string {
  if (typeof amountMinor !== 'number') return '—';
  const major = amountMinor / 100;
  return currency === 'INR' ? formatInr(major) : `${currency} ${major.toFixed(2)}`;
}

function percent(used: number, limit: number): number {
  if (!limit) return 0;
  return Math.min(100, Math.round((used / limit) * 100));
}

export default function Billing() {
  const { user } = useAuth();

  const data = useApi(
    async () => {
      const [stateRes, plansRes, paymentsRes] = await Promise.allSettled([
        subscriptions.current(),
        subscriptions.plans(),
        subscriptions.payments(),
      ]);
      return {
        state: stateRes.status === 'fulfilled' ? stateRes.value : null,
        plans: plansRes.status === 'fulfilled' ? plansRes.value : [],
        payments: paymentsRes.status === 'fulfilled' ? paymentsRes.value : [],
      };
    },
    []
  );

  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  /**
   * Server creates the order (and sets the price), Razorpay collects payment,
   * the server verifies the signature. The client never decides an amount.
   */
  async function upgrade(plan: Plan) {
    setNote(null);
    setError(null);

    if (!isCheckoutSupported()) {
      setError('Payments run in the web app. Open the site in a browser to upgrade.');
      return;
    }

    setBusyPlan(plan.id);
    try {
      const order = await subscriptions.checkout(plan.id);
      const result = await openCheckout({
        order,
        customerName: user?.name,
        customerEmail: user?.email,
      });
      const verified = await subscriptions.verifyPayment(result);
      setNote(
        verified.alreadyProcessed
          ? 'This payment was already confirmed. Your plan is up to date.'
          : `Payment confirmed. You are on ${verified.plan?.name ?? plan.name}.`
      );
      await data.reload({ silent: true });
    } catch (err) {
      if (err instanceof CheckoutDismissedError) {
        // The user closed the window on purpose; nothing to report.
      } else if (err instanceof CheckoutUnavailableError) {
        setError(err.message);
      } else if (err instanceof ApiError) {
        setError(friendlyError(err, 'The payment could not be completed.'));
      } else {
        setError('The payment could not be completed.');
      }
    } finally {
      setBusyPlan(null);
    }
  }

  if (data.loading) {
    return (
      <>
        <Stack.Screen options={{ title: 'Plan & billing', headerLeft: () => <SettingsBackButton /> }} />
        <Loading label="Loading your plan…" />
      </>
    );
  }

  const current = data.data?.state ?? null;
  const currentPlanId = current?.subscription?.planId ?? 'free';
  const usage = current?.usage;
  const limits = current?.plan?.limits;

  return (
    <>
      <Stack.Screen options={{ title: 'Plan & billing', headerLeft: () => <SettingsBackButton /> }} />
      <ScrollView
        style={styles.root}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={data.refreshing} onRefresh={() => data.reload({ silent: true })} />
        }
      >
        <ErrorNote message={error ?? data.error} />
        {note ? <Text style={styles.note}>{note}</Text> : null}

        <Card>
          <H2>Current plan</H2>
          {current ? (
            <>
              <View style={styles.pillRow}>
                <Pill text={current.plan.name} tone="good" />
                <Pill text={current.subscription.status} />
                {typeof current.plan.monthlyPriceInr === 'number' && current.plan.monthlyPriceInr > 0 ? (
                  <Pill text={`${formatInr(current.plan.monthlyPriceInr)}/mo`} />
                ) : null}
              </View>
              {current.subscription.currentPeriodEnd ? (
                <Body muted>
                  Renews {new Date(current.subscription.currentPeriodEnd).toLocaleDateString()}
                </Body>
              ) : null}
            </>
          ) : (
            <Body muted>Plan details unavailable.</Body>
          )}
        </Card>

        {usage && limits ? (
          <Card>
            <H2>Usage this period</H2>
            <Meter label="Documents" used={usage.documentsCount} limit={limits.maxDocuments} />
            <Meter label="OCR jobs" used={usage.ocrJobsCount} limit={limits.maxOcrJobsPerMonth} />
            <Meter label="Reminders" used={usage.remindersCount} limit={limits.maxReminders} />
            <Meter label="AI tokens" used={usage.aiTokensUsed} limit={limits.maxAiTokensPerMonth} />
          </Card>
        ) : null}

        <H2>Plans</H2>
        {(data.data?.plans ?? []).map((plan) => {
          const isCurrent = plan.id === currentPlanId;
          const inr = typeof plan.monthlyPriceInr === 'number' ? plan.monthlyPriceInr : null;
          const usd = typeof plan.monthlyPriceUsd === 'number' ? plan.monthlyPriceUsd : null;

          // An older backend omits monthlyPriceInr entirely. Absent is not
          // zero: showing a paid plan as "Free" would be a lie, so the price
          // falls back to USD and the plan is marked unavailable instead.
          const isFreeTier = inr === 0 || (inr === null && usd === 0);
          const isPurchasable = inr !== null && inr > 0;
          const priceUnknown = inr === null && (usd ?? 0) > 0;

          const priceLabel = isPurchasable
            ? `${formatInr(inr)}/mo`
            : isFreeTier
              ? 'Free'
              : usd
                ? `$${usd}/mo`
                : '—';
          return (
            <View key={plan.id} style={[styles.plan, isCurrent && styles.planCurrent]}>
              <View style={styles.planHead}>
                <Text style={styles.planName}>{plan.name}</Text>
                <Text style={styles.planPrice}>{priceLabel}</Text>
              </View>
              {plan.features?.map((feature) => (
                <Text key={feature} style={styles.feature}>
                  · {feature}
                </Text>
              ))}
              <View style={{ marginTop: spacing.md }}>
                {isCurrent ? (
                  <Pill text="Your plan" tone="good" />
                ) : isPurchasable ? (
                  <Button
                    title={`Upgrade to ${plan.name}`}
                    onPress={() => upgrade(plan)}
                    loading={busyPlan === plan.id}
                  />
                ) : priceUnknown ? (
                  <>
                    <Pill text="Not purchasable yet" tone="warn" />
                    <View style={{ height: spacing.sm }} />
                    <Body muted>
                      This server has not published online pricing for the plan, so checkout is
                      unavailable. Contact support to upgrade.
                    </Body>
                  </>
                ) : (
                  <Body muted>Downgrades are handled by support.</Body>
                )}
              </View>
            </View>
          );
        })}

        {!isCheckoutSupported() ? (
          <Body muted>
            Payments run in the web app — open the site in a browser to upgrade.
          </Body>
        ) : null}

        <Card>
          <H2>Payment history</H2>
          {(data.data?.payments ?? []).length === 0 ? (
            <Empty title="No payments yet" hint="Upgrades you make will be listed here." />
          ) : (
            (data.data?.payments ?? []).map((payment: PaymentRecord, i) => (
              <View key={entityId(payment) || String(i)} style={styles.payment}>
                <IconTile
                  icon="🧾"
                  tone={payment.status === 'succeeded' ? 'good' : payment.status === 'failed' ? 'bad' : 'warn'}
                />
                <View style={styles.paymentMain}>
                  <Text style={styles.paymentTitle}>
                    {formatMinor(payment.amountMinor, payment.currency)}
                    {payment.planId ? ` · ${payment.planId}` : ''}
                  </Text>
                  <Text style={styles.paymentMeta}>
                    {payment.createdAt ? new Date(payment.createdAt).toLocaleString() : '—'}
                  </Text>
                  {payment.failureReason ? (
                    <Text style={styles.paymentError}>{payment.failureReason}</Text>
                  ) : null}
                </View>
                <Pill
                  text={payment.status}
                  tone={
                    payment.status === 'succeeded' ? 'good' : payment.status === 'failed' ? 'bad' : 'warn'
                  }
                />
              </View>
            ))
          )}
        </Card>

        <View style={{ height: spacing.xl }} />
      </ScrollView>
    </>
  );
}

function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const pct = percent(used, limit);
  return (
    <View style={styles.meter}>
      <View style={styles.meterHead}>
        <Text style={styles.meterLabel}>{label}</Text>
        <Text style={styles.meterValue}>
          {used.toLocaleString()} / {limit.toLocaleString()}
        </Text>
      </View>
      <View style={styles.meterTrack}>
        <View
          style={[
            styles.meterFill,
            { width: `${pct}%` },
            pct >= 90 ? styles.meterFillHigh : pct >= 70 ? styles.meterFillMid : null,
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  content: { padding: spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  note: { ...type.small, color: colors.success, marginBottom: spacing.md },
  pillRow: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap', marginBottom: spacing.sm },

  meter: { marginBottom: spacing.md, gap: spacing.xs },
  meterHead: { flexDirection: 'row', justifyContent: 'space-between' },
  meterLabel: { ...type.small, color: colors.text, fontWeight: '600' },
  meterValue: { ...type.small, color: colors.textMuted },
  meterTrack: { height: 8, borderRadius: 4, backgroundColor: colors.surfaceRaised, overflow: 'hidden' },
  meterFill: { height: 8, borderRadius: 4, backgroundColor: colors.success },
  meterFillMid: { backgroundColor: colors.warning },
  meterFillHigh: { backgroundColor: colors.danger },

  plan: {
    ...edge,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginBottom: spacing.md,
  },
  planCurrent: { backgroundColor: colors.blue100, borderColor: colors.blue500 },
  planHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: spacing.sm,
  },
  planName: { ...type.h3, color: colors.text },
  planPrice: { ...type.body, color: colors.blue500, fontWeight: '700' },
  feature: { ...type.small, color: colors.textMuted, lineHeight: 20 },

  payment: {
    borderBottomWidth: 1, borderBottomColor: colors.borderSoft,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  paymentMain: { flex: 1, gap: 2 },
  paymentTitle: { ...type.body, color: colors.text, fontWeight: '600' },
  paymentMeta: { ...type.small, color: colors.textMuted },
  paymentError: { ...type.small, color: colors.danger },
});
