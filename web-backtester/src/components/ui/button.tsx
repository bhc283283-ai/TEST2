import * as React from 'react';
export function Button({ className='', children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button className={`inline-flex items-center justify-center rounded-xl px-3 py-2 bg-gray-900 text-white hover:bg-black/85 disabled:opacity-50 ${className}`} {...props}>{children}</button>
}
