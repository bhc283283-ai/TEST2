'use client'
import * as React from 'react';

const Ctx = React.createContext<{value:string,setValue:(v:string)=>void} | null>(null);

export function Tabs({ defaultValue, value, onValueChange, children }: any){
  const [v,setV] = React.useState(value ?? defaultValue ?? '');
  const setValue = (nv:string)=>{
    setV(nv);
    onValueChange && onValueChange(nv);
  };
  return <Ctx.Provider value={{value: v, setValue}}><div>{children}</div></Ctx.Provider>;
}
export function TabsList({ children }: any){ return <div className="inline-flex rounded-xl border bg-white p-1">{children}</div>; }
export function TabsTrigger({ value, children }: any){
  const ctx = React.useContext(Ctx)!;
  const active = ctx.value===value;
  return <button onClick={()=>ctx.setValue(value)} className={`px-3 py-1 rounded-lg text-sm ${active?'bg-gray-900 text-white':'text-gray-700 hover:bg-gray-100'}`}>{children}</button>;
}
export function TabsContent({ value, children, className='' }: any){
  const ctx = React.useContext(Ctx)!;
  if(ctx.value!==value) return null;
  return <div className={className}>{children}</div>;
}
