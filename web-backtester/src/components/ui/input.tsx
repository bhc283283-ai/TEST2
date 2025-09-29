import * as React from 'react';
export function Input({ className='', ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`w-full rounded-xl border px-3 py-2 focus:outline-none focus:ring-2 focus:ring-gray-300 ${className}`} {...props} />
}
