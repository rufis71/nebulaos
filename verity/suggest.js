// Verity — builds the date and the "Try searching" suggestions.
// Three kinds of suggestion, so the list never goes stale:
//   • LIVE      topics from the news right now (fetched by background.js)
//   • DATE      the next holiday/occasion + "On this day" — worked out from the calendar, no data needed
//   • EVERGREEN timeless questions that stay useful for decades; a fresh handful each day
(function(root){
'use strict';
const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];

const EVERGREEN={
  science:['Why is the sky blue?','How do black holes form?','What causes the seasons?','How does photosynthesis work?','What is DNA?','How do vaccines work?','Why do we dream?','How do airplanes fly?','What is gravity?','How do rainbows form?','How does the human heart work?','What causes earthquakes?'],
  howto:['How to boil an egg','How to change a flat tire','How to tie a tie','How to start a garden','How to write a resume','How to learn a language fast','How to meditate','How to save money','How to improve your memory','How to cook rice','How to read a map','How to sleep better'],
  world:['How does the stock market work?','What is inflation?','How does the internet work?','How does GPS work?','What are the seven wonders of the world?','How big is the universe?','What is the tallest mountain in the world?','How do volcanoes erupt?','What is the water cycle?','How do batteries work?','How do computers work?','What is climate change?'],
  life:['Healthy breakfast ideas','Easy dinner recipes','Best houseplants for beginners','Beginner workout routine','Fun things to do on a rainy day','Easy science experiments for kids','Book recommendations','How to start a hobby','Simple stretching exercises','Easy dessert recipes','Road trip ideas','Home organization tips']
};

function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
function dayNumber(d){return d.getFullYear()*372+d.getMonth()*31+d.getDate();}
function dayKey(d){return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate();}

// Same picks all day, a different handful tomorrow; always one from each topic area.
function pickEvergreen(now,count){
  const rnd=mulberry32(dayNumber(now)),buckets=Object.keys(EVERGREEN),picks=[],used=new Set();
  const take=b=>{const arr=EVERGREEN[b];for(let i=0;i<30;i++){const q=arr[Math.floor(rnd()*arr.length)];if(!used.has(q)){used.add(q);picks.push(q);return;}}};
  buckets.forEach(take);
  while(picks.length<count)take(buckets[Math.floor(rnd()*buckets.length)]);
  for(let i=picks.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[picks[i],picks[j]]=[picks[j],picks[i]];}
  return picks.slice(0,count);
}

// ── calendar maths (works for any year) ──
function nthWeekday(y,m,weekday,n){                       // n = 1..4, or -1 for "last"
  if(n>0){const first=new Date(y,m,1);return new Date(y,m,1+(weekday-first.getDay()+7)%7+(n-1)*7);}
  const last=new Date(y,m+1,0);return new Date(y,m+1,0-(last.getDay()-weekday+7)%7);
}
function easter(y){                                       // Western Easter (Gregorian computus)
  const a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),
        h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),
        month=Math.floor((h+l-7*m+114)/31),day=((h+l-7*m+114)%31)+1;
  return new Date(y,month-1,day);
}
function occasionsForYear(y){
  const thanks=nthWeekday(y,10,4,4);
  return [
    {name:"New Year's Day",date:new Date(y,0,1)},
    {name:'Martin Luther King Jr. Day',date:nthWeekday(y,0,1,3)},
    {name:"Valentine's Day",date:new Date(y,1,14)},
    {name:"Presidents' Day",date:nthWeekday(y,1,1,3)},
    {name:"St. Patrick's Day",date:new Date(y,2,17)},
    {name:'Easter',date:easter(y)},
    {name:'Earth Day',date:new Date(y,3,22)},
    {name:"Mother's Day",date:nthWeekday(y,4,0,2)},
    {name:'Memorial Day',date:nthWeekday(y,4,1,-1)},
    {name:"Father's Day",date:nthWeekday(y,5,0,3)},
    {name:'Independence Day',date:new Date(y,6,4)},
    {name:'Labor Day',date:nthWeekday(y,8,1,1)},
    {name:'Halloween',date:new Date(y,9,31)},
    {name:'Thanksgiving',date:thanks},
    {name:'Black Friday',date:new Date(y,10,thanks.getDate()+1)},
    {name:'Christmas',date:new Date(y,11,25)},
    {name:"New Year's Eve",date:new Date(y,11,31)}
  ];
}
function startOfDay(d){return new Date(d.getFullYear(),d.getMonth(),d.getDate());}
function nextOccasion(now,windowDays){
  const today=startOfDay(now),win=windowDays||60;let best=null;
  [now.getFullYear(),now.getFullYear()+1].forEach(y=>occasionsForYear(y).forEach(o=>{
    const days=Math.round((o.date-today)/864e5);
    if(days>=0&&days<=win&&(!best||days<best.days))best={name:o.name,date:o.date,days};
  }));
  return best;
}
function seasonalPill(now){
  const o=nextOccasion(now);
  if(o){
    if(o.days===0)return{label:o.name+' — history & traditions',query:o.name+' history and traditions',hint:o.name+' is today'};
    return{label:'When is '+o.name+'?',query:'When is '+o.name+' '+o.date.getFullYear()+'?',hint:o.name+' is in '+o.days+' day'+(o.days===1?'':'s')};
  }
  const m=MONTHS[now.getMonth()],y=now.getFullYear();
  return{label:'Events in '+m+' '+y,query:'major events in '+m+' '+y,hint:'This month'};
}
function onThisDay(now){
  const m=MONTHS[now.getMonth()],d=now.getDate();
  return{label:'On this day: '+m+' '+d,query:'what happened on '+m+' '+d+' in history',hint:'Historic events that happened on '+m+' '+d};
}
function formatDate(now,locale){
  try{return new Intl.DateTimeFormat(locale||undefined,{weekday:'long',year:'numeric',month:'long',day:'numeric'}).format(now);}
  catch(e){return now.toDateString();}
}

// live = [{label,query,mode}] from the news; may be empty (offline, Kids mode…)
function build(now,live,opts){
  opts=opts||{};
  const pills=[],seen=new Set();
  const add=p=>{const k=String(p.query).toLowerCase();if(seen.has(k))return false;seen.add(k);pills.push(p);return true;};
  (live||[]).slice(0,3).forEach(t=>{if(t&&t.query)add({label:t.label||t.query,query:t.query,mode:t.mode||'web',live:true,hint:'In the news right now'});});
  add(Object.assign({mode:'web',live:false},seasonalPill(now)));
  add(Object.assign({mode:'web',live:false},onThisDay(now)));
  const room=Math.max(3,Math.min(4,(opts.total||8)-pills.length));
  let added=0;
  pickEvergreen(now,6).forEach(q=>{if(added<room&&add({label:q,query:q,mode:'web',live:false,hint:'Always a good question'}))added++;});
  return{date:formatDate(now,opts.locale),dayKey:dayKey(now),pills};
}

root.VeritySuggest={build,dayKey,formatDate,nextOccasion,seasonalPill,onThisDay,pickEvergreen,easter,nthWeekday,EVERGREEN};
})(typeof globalThis!=='undefined'?globalThis:this);
