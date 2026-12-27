export const {PI,sin,cos,sqrt,abs,pow,max,min,exp}=Math
export const TAU=2*PI
export const sat=x=>min(1,max(0,x))
export const lerp=(a,b,t)=>a+(b-a)*t
export const smooth=(a,b,x)=>{const t=sat((x-a)/(b-a));return t*t*(3-2*t)}
export function random(seed){
  return ()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return seed/4294967296
  }
}
