// Opens the liquid-glass checkout (a React component) in a pop-up over the page.
// React is loaded only when this opens, so the rest of the site stays plain and light.
// Demo only: the card number never leaves the component; onPay just gets the brand and last four digits.
import { createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { LiquidCheckout } from './liquid-glass-checkout.tsx';

/**
 * @param {{ amount: number, merchant: string, locale: string, text: object, closeLabel: string,
 *           onPaid: () => (void|Promise<void>) }} o
 */
export function openCheckout(o) {
  const shell = document.createElement('div');
  shell.className = 'lc-modal';
  shell.innerHTML = `<div class="lc-modal-bg"></div><div class="lc-modal-box" role="dialog" aria-modal="true"><button class="lc-modal-x" type="button" aria-label="${o.closeLabel}">×</button><div class="lc-modal-mount"></div></div>`;
  document.body.append(shell);
  document.body.classList.add('lc-open');
  const root = createRoot(shell.querySelector('.lc-modal-mount'));
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    root.unmount();
    shell.remove();
    document.body.classList.remove('lc-open');
    removeEventListener('keydown', onKey);
  };
  const onKey = (e) => e.key === 'Escape' && close();
  addEventListener('keydown', onKey);
  shell.querySelector('.lc-modal-bg').addEventListener('click', close);
  shell.querySelector('.lc-modal-x').addEventListener('click', close);
  root.render(
    h(LiquidCheckout, {
      amount: o.amount,
      currency: 'UZS',
      locale: o.locale,
      merchant: o.merchant,
      text: o.text,
      onPay: () => new Promise((r) => setTimeout(r, 1500)),
    }),
  );
  // after the check mark has had a moment, hand over to the page
  const watch = setInterval(() => {
    if (closed) return clearInterval(watch);
    if (shell.querySelector('.lc-pay[data-phase="success"]')) {
      clearInterval(watch);
      setTimeout(async () => {
        await o.onPaid?.();
        close();
      }, 1700);
    }
  }, 150);
  return close;
}
