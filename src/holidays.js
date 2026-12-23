// Jours fériés généraux, régime métropolitain.
function easter(y) {
  const a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4;
  const f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3);
  const h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4;
  const l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451);
  const n=h+l-7*m+114;
  return new Date(Date.UTC(y,Math.floor(n/31)-1,n%31+1));
}
export function holidaysForYear(year) {
  const fixed={'01-01':"Jour de l'an",'05-01':'Fête du Travail','05-08':'Victoire de 1945',
    '07-14':'Fête nationale','08-15':'Assomption','11-01':'Toussaint',
    '11-11':'Armistice','12-25':'Noël'};
  const out=new Map(Object.entries(fixed).map(([day,label])=>[`${year}-${day}`,label]));
  for (const [days,label] of [[1,'Lundi de Pâques'],[39,'Ascension'],[50,'Lundi de Pentecôte']]) {
    const day=easter(year);day.setUTCDate(day.getUTCDate()+days);
    out.set(day.toISOString().slice(0,10),label);
  }
  return out;
}
