import React, { useMemo, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Database } from "lucide-react";
import { LineChart as RLineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer, Brush, Legend } from "recharts";

// ===== Helpers & Indicators (精簡版，僅供回測) =====
function atr(cs:any[], n:number){
  const N=cs.length, tr=new Array(N).fill(0);
  for(let i=1;i<N;i++){
    const hl=cs[i].high-cs[i].low, hc=Math.abs(cs[i].high-cs[i-1].close), lc=Math.abs(cs[i].low-cs[i-1].close);
    tr[i]=Math.max(hl,hc,lc);
  }
  const out=new Array(N).fill(NaN); let s=0;
  for(let i=1;i<N;i++){ s+=tr[i]; if(i===n) out[i]=s/n; else if(i>n) out[i]=(out[i-1]*(n-1)+tr[i])/n; }
  return out;
}
function supertrend(cs:any[], p=10, m=2){
  const N=cs.length, A=atr(cs,p), hl2=cs.map((c:any)=>(c.high+c.low)/2);
  const bu=new Array(N).fill(NaN), bl=new Array(N).fill(NaN), U=new Array(N).fill(NaN), L=new Array(N).fill(NaN), T=new Array(N).fill(0);
  for(let i=0;i<N;i++){ bu[i]=hl2[i]+m*A[i]; bl[i]=hl2[i]-m*A[i]; }
  let s=p; while(s<N && !Number.isFinite(A[s])) s++; if(s>=N) return {upper:U,lower:L,trend:T};
  U[s]=bu[s]; L[s]=bl[s]; T[s]= cs[s].close>=L[s]? 1:-1;
  for(let i=s+1;i<N;i++){
    U[i]=(bu[i]<U[i-1]||cs[i-1].close>U[i-1])?bu[i]:U[i-1];
    L[i]=(bl[i]>L[i-1]||cs[i-1].close<L[i-1])?bl[i]:L[i-1];
    T[i]= T[i-1]===1 ? (cs[i].close<L[i]? -1:1) : (cs[i].close>U[i]? 1:-1);
  }
  return {upper:U, lower:L, trend:T};
}
function adx(cs:any[], n=14){
  const N=cs.length, TR=new Array(N).fill(0), pDM=new Array(N).fill(0), mDM=new Array(N).fill(0);
  for(let i=1;i<N;i++){
    const up=cs[i].high-cs[i-1].high, dn=cs[i-1].low-cs[i].low;
    pDM[i]= up>dn && up>0 ? up:0; mDM[i]= dn>up && dn>0 ? dn:0;
    const hl=cs[i].high-cs[i].low, hc=Math.abs(cs[i].high-cs[i-1].close), lc=Math.abs(cs[i].low-cs[i-1].close);
    TR[i]=Math.max(hl,hc,lc);
  }
  const ATR=new Array(N).fill(NaN), pS=new Array(N).fill(NaN), mS=new Array(N).fill(NaN);
  let sTR=0,sP=0,sM=0; for(let i=1;i<=n&&i<N;i++){ sTR+=TR[i]; sP+=pDM[i]; sM+=mDM[i]; }
  if(N>n){ ATR[n]=sTR; pS[n]=sP; mS[n]=sM; }
  for(let i=n+1;i<N;i++){ ATR[i]=ATR[i-1]-ATR[i-1]/n+TR[i]; pS[i]=pS[i-1]-pS[i-1]/n+pDM[i]; mS[i]=mS[i-1]-mS[i-1]/n+mDM[i]; }
  const DX=new Array(N).fill(0); for(let i=n;i<N;i++){
    const pDI=ATR[i]?100*(pS[i]/ATR[i]):0, mDI=ATR[i]?100*(mS[i]/ATR[i]):0, d=pDI+mDI; DX[i]= d?100*Math.abs(pDI-mDI)/d:0;
  }
  const ADX=new Array(N).fill(NaN); let sum=0,cnt=0; for(let i=n;i<Math.min(N,2*n);i++){ sum+=DX[i]; cnt++; }
  if(cnt>0) ADX[2*n-1]=sum/cnt; for(let i=2*n;i<N;i++) ADX[i]=((ADX[i-1]*(n-1))+DX[i])/n;
  return ADX;
}

// ===== Backtest (含 flip/費用/滑價/最後一根平倉) =====
function runBacktest(cs:any[], opt:{ mode:"st_only"|"st_adx"; period:number; multiplier:number; adxPeriod:number; adxThreshold:number; initialCapital:number; feeBps:number; slippageBps:number; contractMultiplier:number; allowShort:boolean; }){
  if(!cs.length) return {equity:[], trades:[], pnl:0, winRate:0, maxDD:0};
  const st=supertrend(cs,opt.period,opt.multiplier); const ax= opt.mode==='st_adx'? adx(cs,opt.adxPeriod): new Array(cs.length).fill(100);
  const warm=Math.max(opt.period,opt.adxPeriod)+2;
  let pos: null|{entry:number;size:number}=null; let cash=opt.initialCapital, peak=cash, mdd=0, wins=0, closed=0;
  const eq:any[]=[], trades:any[]=[]; const fee=(px:number,sz:number)=> (opt.feeBps/10000)*Math.abs(px*sz*opt.contractMultiplier);
  const slip=(px:number,side:"buy"|"sell")=> px*(side==="buy"?1+opt.slippageBps/10000:1-opt.slippageBps/10000);
  for(let i=0;i<cs.length;i++){
    const k=cs[i]; if(i>=warm){ const prev=st.trend[i-1], cur=st.trend[i]; let go:null|"LONG"|"SHORT"=null;
      if(opt.mode==='st_only'){ if(prev<=0&&cur>0) go="LONG"; else if(prev>=0&&cur<0) go="SHORT"; }
      else { const ok=Number.isFinite(ax[i])&&ax[i]>=opt.adxThreshold; if(ok&&prev<=0&&cur>0) go="LONG"; else if(ok&&prev>=0&&cur<0) go="SHORT"; }
      if(go){ if(pos && Math.sign(pos.size)!==(go==="LONG"?1:-1)){
          const cp=slip(k.close,pos.size>0?"sell":"buy"), pl=(cp-pos.entry)*pos.size*opt.contractMultiplier, f=fee(cp,pos.size);
          cash+=pl-f; if(pl>0)wins++; closed++; trades.push({time:k.time,price:cp,side:"EXIT"}); pos=null; }
        const desired=go==="LONG"?1:-1; const px=slip(k.close, desired>0?"buy":"sell"), f=fee(px,desired); cash-=f; pos={entry:px,size:desired};
        trades.push({time:k.time,price:px,side:desired>0?"LONG":"SHORT"}); }
    }
    const mtm=pos? (k.close-pos.entry)*pos.size*opt.contractMultiplier:0; const e=cash+mtm; eq.push({time:k.time,equity:e});
    if(e>peak) peak=e; else mdd=Math.max(mdd,(peak-e)/peak);
  }
  if(pos){ const last=cs[cs.length-1]; const px=slip(last.close,pos.size>0?"sell":"buy"), pl=(px-pos.entry)*pos.size*opt.contractMultiplier, f=fee(px,pos.size);
    cash+=pl-f; if(eq.length) eq[eq.length-1]={...eq[eq.length-1],equity:cash}; trades.push({time:last.time,price:px,side:"EXIT"}); if(pl>0)wins++; closed++; }
  const pnl=(eq.length?eq[eq.length-1].equity:opt.initialCapital)-opt.initialCapital; return { equity:eq, trades, pnl, winRate: closed? wins/closed:0, maxDD:mdd };
}

export default function Page(){
  const [candles,setCandles] = useState<any[]>([]);
  const [result,setResult] = useState<any|null>(null);
  const [loading,setLoading] = useState(false);
  const [binanceSymbol,setBinanceSymbol] = useState("ETHUSDT");
  const [binanceInterval,setBinanceInterval] = useState("5m");
  const [mode,setMode]=useState<"st_only"|"st_adx">("st_only");
  const [period,setPeriod]=useState(10);
  const [multiplier,setMultiplier]=useState(2.0);
  const [adxPeriod,setAdxPeriod]=useState(14);
  const [adxThreshold,setAdxThreshold]=useState(10);
  const [settings,setSettings]=useState({ initialCapital:100000, feeBps:2, slippageBps:1, contractMultiplier:1, allowShort:true });

  const priceData=useMemo(()=>candles.map(c=>({time:new Date(c.time).toLocaleString(), close:c.close})),[candles]);
  const equityData=useMemo(()=>result?.equity?.map((p:any)=>({time:new Date(p.time).toLocaleString(), equity:+p.equity.toFixed(2)}))||[],[result]);

  const genMock=(n:number)=>{ const out:any[]=[]; let t=Date.now()-n*300000, p=1800; for(let i=0;i<n;i++){ const o=p,h=o+Math.random()*12,l=o-Math.random()*12,c=l+(h-l)*Math.random(); p=c; out.push({time:t,open:o,high:h,low:l,close:+c.toFixed(2)}); t+=300000;} return out; };
  const loadDemo=()=>{ setCandles(genMock(600)); setResult(null); };
  const loadBinance=async()=>{ setLoading(true); try{ const url=`https://api.binance.com/api/v3/klines?symbol=${binanceSymbol}&interval=${binanceInterval}&limit=800`; const r=await fetch(url); const a=await r.json(); const cs=a.map((d:any)=>({time:d[0],open:+d[1],high:+d[2],low:+d[3],close:+d[4]})); setCandles(cs); setResult(null);} catch(e){ alert("Binance 抓資料失敗"); } finally{ setLoading(false);} };

  const diag = useMemo(()=>{ if(!candles.length) return null; const ax=adx(candles, adxPeriod); const last=ax[ax.length-1]; const avg=ax.slice(-20).reduce((s,v)=>s+(Number.isFinite(v)?v:0),0)/Math.max(1,Math.min(20,ax.length)); const tr=supertrend(candles,period,multiplier).trend; const prev=tr[tr.length-2], curr=tr[tr.length-1]; const warm=Math.max(period, adxPeriod)+2; return { last, avg, prev, curr, warm }; }, [candles, period, multiplier, adxPeriod]);

  const onRun=()=>{ if(candles.length<50){ alert("請先載入資料 (Demo 或 Binance)"); return; } setLoading(true); setTimeout(()=>{ const r=runBacktest(candles,{ mode, period, multiplier, adxPeriod, adxThreshold, ...settings }); setResult(r); setLoading(false); }, 20); };

  return (
    <div className="min-h-screen w-full p-6 bg-gray-50">
      <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-1 shadow-lg"><CardContent className="p-4 space-y-4">
          <h1 className="text-2xl font-bold">瀏覽器回測（SuperTrend / ADX）</h1>
          <p className="text-xs text-gray-600">先用 Demo 驗證，或直接載入 Binance K 線。</p>

          <div className="space-y-2">
            <Label>資料來源</Label>
            <Tabs defaultValue="demo">
              <TabsList>
                <TabsTrigger value="demo">Demo</TabsTrigger>
                <TabsTrigger value="binance">Binance</TabsTrigger>
              </TabsList>
              <TabsContent value="demo"><Button className="w-full" onClick={loadDemo} disabled={loading}><Database className="w-4 h-4 mr-2"/>載入 Demo</Button></TabsContent>
              <TabsContent value="binance" className="space-y-3">
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <div><Label>Symbol</Label><Input value={binanceSymbol} onChange={e=>setBinanceSymbol(e.target.value.toUpperCase())}/></div>
                  <div>
                    <Label>Interval</Label>
                    <Select value={binanceInterval} onValueChange={setBinanceInterval}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1m">1m</SelectItem>
                        <SelectItem value="5m">5m</SelectItem>
                        <SelectItem value="15m">15m</SelectItem>
                        <SelectItem value="30m">30m</SelectItem>
                        <SelectItem value="1h">1h</SelectItem>
                        <SelectItem value="4h">4h</SelectItem>
                        <SelectItem value="1d">1d</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <Button className="w-full" onClick={loadBinance} disabled={loading}><Database className="w-4 h-4 mr-2"/>載入 Binance</Button>
              </TabsContent>
            </Tabs>
          </div>

          <div className="space-y-2">
            <Label>策略</Label>
            <Select value={mode} onValueChange={(v:any)=>setMode(v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="st_only">SuperTrend 只有翻轉</SelectItem>
                <SelectItem value="st_adx">SuperTrend + ADX</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>策略參數（{mode==='st_only'?'SuperTrend 只有翻轉':'SuperTrend + ADX'}）</Label>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div><Label>period</Label><Input type="number" value={period} onChange={e=>setPeriod(+e.target.value||0)} /></div>
              <div><Label>multiplier</Label><Input type="number" step="0.1" value={multiplier} onChange={e=>setMultiplier(+e.target.value||0)} /></div>
              {mode==='st_adx' && (<>
                <div><Label>adxPeriod</Label><Input type="number" value={adxPeriod} onChange={e=>setAdxPeriod(+e.target.value||0)} /></div>
                <div><Label>adxThreshold</Label><Input type="number" value={adxThreshold} onChange={e=>setAdxThreshold(+e.target.value||0)} /></div>
              </>)}
            </div>
            {diag && (
              <div className="text-xs text-gray-600 p-2 bg-gray-100 rounded">
                ADX 預覽：{Number.isFinite(diag.last)? diag.last.toFixed(2): 'N/A'}（近20均值≈{Number.isFinite(diag.avg)? diag.avg.toFixed(2): 'N/A'}）｜
                ST 趨勢：{Number.isFinite(diag.prev)? (diag.prev>0?'多':'空'):'?'} → {Number.isFinite(diag.curr)? (diag.curr>0?'多':'空'):'?'} ｜ Warmup≥ {diag.warm}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label>交易設定</Label>
            <div className="flex items-center space-x-2 mb-2 text-sm">
              <input type="checkbox" checked={settings.allowShort} onChange={e=>setSettings({...settings, allowShort:e.target.checked})}/>
              <span>允許放空</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div><Label>初始資金</Label><Input type="number" value={settings.initialCapital} onChange={e=>setSettings({...settings, initialCapital:+e.target.value||0})}/></div>
              <div><Label>手續費(bps)</Label><Input type="number" value={settings.feeBps} onChange={e=>setSettings({...settings, feeBps:+e.target.value||0})}/></div>
              <div><Label>滑價(bps)</Label><Input type="number" value={settings.slippageBps} onChange={e=>setSettings({...settings, slippageBps:+e.target.value||0})}/></div>
              <div><Label>契約乘數</Label><Input type="number" value={settings.contractMultiplier} onChange={e=>setSettings({...settings, contractMultiplier:+e.target.value||0})}/></div>
            </div>
            <Button className="w-full mt-2" onClick={onRun} disabled={loading}>開始回測</Button>
          </div>
        </CardContent></Card>

        <div className="lg:col-span-2 grid gap-6">
          <Card className="shadow-lg"><CardContent className="p-4">
            <h2 className="text-xl font-semibold mb-2">價格</h2>
            <div className="h-64">
              <ResponsiveContainer>
                <RLineChart data={priceData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="time" minTickGap={24} />
                  <YAxis domain={["auto","auto"]} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="close" dot={false} />
                  <Brush dataKey="time" height={20} travellerWidth={10} />
                </RLineChart>
              </ResponsiveContainer>
            </div>
          </CardContent></Card>

          <Card className="shadow-lg"><CardContent className="p-4">
            <h2 className="text-xl font-semibold mb-2">權益曲線</h2>
            <div className="h-64">
              <ResponsiveContainer>
                <RLineChart data={equityData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="time" minTickGap={24} />
                  <YAxis />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="equity" dot={false} strokeWidth={2} />
                  <Brush dataKey="time" height={20} travellerWidth={10} />
                </RLineChart>
              </ResponsiveContainer>
            </div>
            {result && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-4 text-sm">
                <div className="p-3 rounded-xl bg-emerald-50">總損益<div className="text-lg font-bold">{result.pnl.toFixed(2)}</div></div>
                <div className="p-3 rounded-xl bg-amber-50">勝率<div className="text-lg font-bold">{(result.winRate*100).toFixed(1)}%</div></div>
                <div className="p-3 rounded-xl bg-rose-50">最大回撤<div className="text-lg font-bold">{(result.maxDD*100).toFixed(1)}%</div></div>
                <div className="p-3 rounded-xl bg-sky-50">交易次數<div className="text-lg font-bold">{result.trades.filter((t:any)=>t.side==='EXIT').length}</div></div>
              </div>
            )}
          </CardContent></Card>
        </div>
      </div>
    </div>
  );
}
