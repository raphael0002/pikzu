import type { CheckoutInstruction } from './types';

/** Hands the buyer to the wallet: auto-submit eSewa/ConnectIPS forms, or redirect to Khalti. */
export function continueToWallet(instruction: CheckoutInstruction): void {
  if (instruction.type === 'redirect') {
    window.location.assign(instruction.url);
    return;
  }
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = instruction.action;
  for (const [name, value] of Object.entries(instruction.fields)) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
}
