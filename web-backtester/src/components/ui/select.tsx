'use client'
import * as React from 'react';

type Item = { value: string, label: React.ReactNode };

function collectItems(children: any): Item[] {
  const items: Item[] = [];
  React.Children.forEach(children, (child: any) => {
    if(!child) return;
    if(child.type && child.type.displayName === 'SelectItem') {
      items.push({ value: child.props.value, label: child.props.children });
    } else if(child.props && child.props.children) {
      items.push(...collectItems(child.props.children));
    }
  });
  return items;
}

export function Select({ value, onValueChange, children }: any){
  const items = collectItems(children);
  return (
    <select className="w-full rounded-xl border px-3 py-2"
      value={value}
      onChange={(e)=>onValueChange && onValueChange(e.target.value)}>
      {items.map(it => <option key={it.value} value={it.value}>{it.label}</option>)}
    </select>
  );
}
export function SelectTrigger({ children }: any){ return <>{children}</>; }
export function SelectContent({ children }: any){ return <>{children}</>; }
export function SelectItem({ children }: any){ return <>{children}</>; }
export function SelectValue(){ return null; }

SelectItem.displayName = 'SelectItem';
