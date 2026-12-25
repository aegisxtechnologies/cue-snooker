'use client';

import { forwardRef, useState, type InputHTMLAttributes } from 'react';
import { IconEye, IconEyeOff } from '@tabler/icons-react';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>;

/**
 * A password box with an eye button to show or hide what was typed. Pass the usual className; room is kept on the right for the button.
 * The button never submits the form, and it tells screen readers whether the password is shown.
 */
const PasswordInput = forwardRef<HTMLInputElement, Props>(function PasswordInput({ className = '', disabled, ...rest }, ref) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <input ref={ref} {...rest} disabled={disabled} type={shown ? 'text' : 'password'} autoCapitalize="none" autoCorrect="off" spellCheck={false}
        className={`${className} pr-10`} />
      <button type="button" disabled={disabled} onClick={() => setShown(value => !value)} aria-label={shown ? 'Hide password' : 'Show password'} aria-pressed={shown}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-textTertiary hover:text-textPrimary focus-visible:text-textPrimary disabled:opacity-50 cursor-pointer bg-transparent border-none">
        {shown ? <IconEyeOff size={18} stroke={1.7} aria-hidden /> : <IconEye size={18} stroke={1.7} aria-hidden />}
      </button>
    </div>
  );
});

export default PasswordInput;
