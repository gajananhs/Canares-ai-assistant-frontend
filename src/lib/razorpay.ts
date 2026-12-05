import { Platform } from 'react-native';
import type { CheckoutOrder, RazorpayResult } from '../api/types';

/**
 * Razorpay Checkout bridge.
 *
 * On web the official checkout.js is loaded on demand and opened as a modal;
 * it hands back the three fields the backend needs to verify the signature.
 * Nothing sensitive passes through here — the key id is public, the order was
 * priced server-side, and the secret never leaves the backend.
 *
 * On native there is no Expo-compatible Razorpay module in this project, so
 * the caller is told to use the web app rather than being shown a flow that
 * cannot complete.
 */

const CHECKOUT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';

export class CheckoutUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CheckoutUnavailableError';
  }
}

export class CheckoutDismissedError extends Error {
  constructor() {
    super('Payment window was closed before it finished.');
    this.name = 'CheckoutDismissedError';
  }
}

export function isCheckoutSupported(): boolean {
  return Platform.OS === 'web';
}

let scriptPromise: Promise<void> | null = null;

function loadCheckoutScript(): Promise<void> {
  if (typeof document === 'undefined') {
    return Promise.reject(new CheckoutUnavailableError('Checkout needs a browser.'));
  }
  const w = window as unknown as { Razorpay?: unknown };
  if (w.Razorpay) return Promise.resolve();
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${CHECKOUT_SRC}"]`);
    const script = existing ?? document.createElement('script');
    script.src = CHECKOUT_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptPromise = null;
      reject(new CheckoutUnavailableError('Could not load Razorpay Checkout. Check your connection.'));
    };
    if (!existing) document.body.appendChild(script);
  });

  return scriptPromise;
}

interface OpenOptions {
  order: CheckoutOrder;
  /** Shown in the Razorpay modal. */
  customerName?: string;
  customerEmail?: string;
}

/**
 * Opens Checkout and resolves with Razorpay's response. Rejects with
 * CheckoutDismissedError if the user closes the modal, so the caller can stay
 * quiet rather than reporting a failure the user caused deliberately.
 */
export async function openCheckout({
  order,
  customerName,
  customerEmail,
}: OpenOptions): Promise<RazorpayResult> {
  if (!isCheckoutSupported()) {
    throw new CheckoutUnavailableError(
      'Payments run in the web app. Open the site in a browser to upgrade.'
    );
  }

  await loadCheckoutScript();

  const Razorpay = (window as unknown as { Razorpay?: new (opts: unknown) => { open: () => void } })
    .Razorpay;
  if (!Razorpay) throw new CheckoutUnavailableError('Razorpay Checkout did not initialise.');

  return new Promise<RazorpayResult>((resolve, reject) => {
    let settled = false;

    const instance = new Razorpay({
      key: order.keyId,
      order_id: order.orderId,
      amount: order.amount,
      currency: order.currency,
      name: 'CANARES',
      description: `${order.plan.name} — monthly`,
      prefill: {
        ...(customerName ? { name: customerName } : {}),
        ...(customerEmail ? { email: customerEmail } : {}),
      },
      theme: { color: '#0B1B33' },
      handler: (response: RazorpayResult) => {
        settled = true;
        resolve(response);
      },
      modal: {
        ondismiss: () => {
          // Fires on close whether or not the handler already ran.
          if (!settled) {
            settled = true;
            reject(new CheckoutDismissedError());
          }
        },
      },
    });

    instance.open();
  });
}
