// Puts the padlock code card into a plain DOM element (the sign-in window is not React).
import { createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PadlockOtp } from './padlock-otp.tsx';

function Gate(props) {
  const [code, setCode] = useState('');
  return h(PadlockOtp, { ...props, value: code, onValueChange: setCode });
}

/** @returns {() => void} unmount */
export function mountPadlock(el, props) {
  const root = createRoot(el);
  root.render(h(Gate, props));
  setTimeout(() => el.querySelector('input')?.focus({ preventScroll: true }), 450);
  return () => root.unmount();
}
