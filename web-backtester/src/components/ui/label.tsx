import * as React from 'react';
export function Label({ className='', children, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={`text-sm text-gray-700 ${className}`} {...props}>{children}</label>
}
