/**
 * Meta's popups, opened with the Facebook JavaScript SDK.
 *
 * - WhatsApp: Embedded Signup v4 (a Facebook Login for Business configuration with the
 *   "Embedded Signup" variation). Meta posts the chosen account ids to this window as a
 *   WA_EMBEDDED_SIGNUP message, and FB.login's callback gets a one-time code (valid 5 minutes).
 * - Messenger + Instagram: Facebook Login for Business with a messaging configuration. Only the code.
 *
 * The code goes straight to our server, which exchanges it with the app secret.
 * FB.login must run directly inside a click handler or browsers block the popup, so call
 * loadFacebookSdk() ahead of time (when the connect window opens).
 */

let sdkPromise = null;

export function loadFacebookSdk({ appId, graphVersion }) {
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise((resolve, reject) => {
    window.fbAsyncInit = () => {
      window.FB.init({ appId, autoLogAppEvents: true, xfbml: false, version: graphVersion });
      resolve(window.FB);
    };
    const script = document.createElement('script');
    script.src = 'https://connect.facebook.net/en_US/sdk.js';
    script.async = true;
    script.defer = true;
    script.crossOrigin = 'anonymous';
    script.onerror = () => {
      sdkPromise = null;
      reject(
        new Error(
          "Couldn't load Facebook. Check your connection, or turn off any blocker for facebook.com, then try again."
        )
      );
    };
    document.body.appendChild(script);
  });
  return sdkPromise;
}

const fromFacebook = (origin) => {
  try {
    const host = new URL(origin).hostname;
    return host === 'facebook.com' || host.endsWith('.facebook.com');
  } catch {
    return false;
  }
};

export class MetaFlowError extends Error {
  constructor(message, { cancelled = false, step, onApp = false } = {}) {
    super(message);
    this.cancelled = cancelled;
    this.step = step;
    this.onApp = onApp; // the number is on the WhatsApp Business app (coexistence isn't offered here)
  }
}

/**
 * Open Embedded Signup. Resolves { code, wabaId, phoneNumberId, businessId }; rejects with
 * MetaFlowError (cancelled: true when the owner closed the window early).
 */
export function launchWhatsAppSignup({ configId }) {
  return new Promise((resolve, reject) => {
    let session = null;
    let code = null;
    let done = false;
    let waitTimer = null;

    const finish = (fn) => {
      if (done) return;
      done = true;
      clearTimeout(waitTimer);
      window.removeEventListener('message', onMessage);
      fn();
    };
    const settle = () => {
      if (session?.event === 'CANCEL')
        return finish(() =>
          reject(
            new MetaFlowError('You closed the Facebook window before finishing.', {
              cancelled: true,
              step: session.data?.current_step,
            })
          )
        );
      if (session?.event === 'ERROR')
        return finish(() => reject(new MetaFlowError(session.data?.error_message || 'Facebook reported an error.')));
      if (session?.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING')
        return finish(() => reject(new MetaFlowError('This number is on the WhatsApp Business app.', { onApp: true })));
      if (!code) return;
      const d = session?.data || {};
      // The ids normally arrive with or just before the code. If they don't, the server finds them from the token.
      const go = () =>
        finish(() => resolve({ code, wabaId: d.waba_id, phoneNumberId: d.phone_number_id, businessId: d.business_id }));
      if (session) go();
      else waitTimer = setTimeout(go, 1500);
    };
    const onMessage = (event) => {
      if (!fromFacebook(event.origin)) return;
      let data;
      try {
        data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
      } catch {
        return;
      }
      if (data?.type !== 'WA_EMBEDDED_SIGNUP') return;
      session = data;
      settle();
    };
    window.addEventListener('message', onMessage);

    // The SDK wants a plain (non-async) callback.
    window.FB.login(
      (response) => {
        code = response?.authResponse?.code || null;
        if (code) return settle();
        // No code: closed early (Meta may or may not have posted a CANCEL first).
        setTimeout(() => {
          settle();
          finish(() =>
            reject(new MetaFlowError('You closed the Facebook window before finishing.', { cancelled: true }))
          );
        }, 300);
      },
      { config_id: configId, response_type: 'code', override_default_response_type: true, extras: { setup: {} } }
    );
  });
}

/** Facebook Login for Business for Messenger + Instagram. Resolves the code. */
export function launchPagesLogin({ configId }) {
  return new Promise((resolve, reject) => {
    window.FB.login(
      (response) => {
        const code = response?.authResponse?.code;
        if (code) resolve(code);
        else reject(new MetaFlowError('You closed the Facebook window before finishing.', { cancelled: true }));
      },
      { config_id: configId, response_type: 'code', override_default_response_type: true }
    );
  });
}

/** Demo mode: pretend Meta's window was completed after a short wait. */
export const fakeMetaWindow = (result, ms = 1800) => new Promise((resolve) => setTimeout(() => resolve(result), ms));
