
import {createClient} from '@supabase/supabase-js';
import Stripe from 'stripe';
import {randomUUID} from 'node:crypto';
const catalog={
 'fn-rank':{name:'Fortnite — Rank Progress',base:250},
 'fn-quests':{name:'Fortnite — Victory & Quest Help',base:599},
 'fn-levels':{name:'Fortnite — Battle Pass Leveling',base:499},
 'fn-coaching':{name:'Fortnite — 1-on-1 Coaching',base:1499},
 'cs-premier':{name:'CS2 — Premier Rating',base:1299},
 'cs-coaching':{name:'CS2 — Aim & Game Sense',base:1499},
 'cs-missions':{name:'CS2 — Mission Assistance',base:699}
};
const rankPricing=[{"name":"Bronze 1","baseCents":0},{"name":"Bronze 2","baseCents":250},{"name":"Bronze 3","baseCents":550},{"name":"Silver 1","baseCents":950},{"name":"Silver 2","baseCents":1400},{"name":"Silver 3","baseCents":1900},{"name":"Gold 1","baseCents":2500},{"name":"Gold 2","baseCents":3200},{"name":"Gold 3","baseCents":4000},{"name":"Platinum 1","baseCents":4900},{"name":"Platinum 2","baseCents":5900},{"name":"Platinum 3","baseCents":7100},{"name":"Diamond 1","baseCents":8400},{"name":"Diamond 2","baseCents":9900},{"name":"Diamond 3","baseCents":11600},{"name":"Elite 1","baseCents":13600},{"name":"Elite 2","baseCents":15800},{"name":"Elite 3","baseCents":18200},{"name":"Champion 1","baseCents":21000},{"name":"Champion 2","baseCents":24300},{"name":"Champion 3","baseCents":28100},{"name":"Unreal","baseCents":32600}];
const defaultPricing={rankTotalCents:8000,partyPercent:30,reloadDiscount:20,services:Object.fromEntries(Object.entries(catalog).filter(([id])=>id!=='fn-rank').map(([id,p])=>[id,p.base]))};
function validatePricing(p,allowLegacy=false){
 const int=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
 if(!p||!int(p.rankTotalCents,1000,100000)||!int(p.partyPercent,0,200)||!int(p.reloadDiscount,0,75)||!p.services||(Object.keys(p.services).length!==6&&!(allowLegacy&&Object.keys(p.services).length===5&&!Object.hasOwn(p.services,'fn-levels'))))return null;
 const services={};for(const id of Object.keys(defaultPricing.services)){const value=id==='fn-levels'&&allowLegacy&&!Object.hasOwn(p.services,id)?Math.max(313,Math.round(p.services['fn-quests']*499/599)):p.services[id];if(!int(value,id==='fn-levels'?313:100,100000))return null;services[id]=value}
 return {rankTotalCents:p.rankTotalCents,partyPercent:p.partyPercent,reloadDiscount:p.reloadDiscount,services};
}
const rankDivisor=p=>32600*0.8/p.rankTotalCents;
const partyMultiplier=p=>1+p.partyPercent/100;
const reloadMultiplier=p=>1-p.reloadDiscount/100;
async function loadPricing(d){const row=checked(await d.from('store_pricing').select('settings,version').eq('id',1).single());const settings=validatePricing(row.settings,true);if(!settings)throw Error('Invalid stored pricing');return {settings,version:row.version}}
const questTypes=[
 {id:'daily',name:'Daily quest',base:199,max:10,target:true},
 {id:'weekly',name:'Weekly quest',base:299,max:10,target:true},
 {id:'story',name:'Story quest',base:399,max:10,target:true},
 {id:'event',name:'Event / seasonal quest',base:399,max:10,target:true},
 {id:'daily-pack',name:'Daily quest set (1 day)',base:699,max:7,target:false},
 {id:'weekly-pack',name:'Weekly quest set (1 week)',base:1999,max:4,target:false},
 {id:'victory',name:'Victory Royale',base:599,max:20,target:false},
 {id:'battle-pass',name:'Battle Pass progress (10 levels)',base:499,max:10,target:false},
 // Seasonal goals: named preset packages, not sale of the cosmetics themselves.
 ...[2,4,6,8,10,12,14,16,18,20].map((price,i)=>({legacy:true,fixedPrice:true,id:'infinite-win-'+(i+1),name:'Infinite Royale — '+(i+1)+' consecutive wins as Infinite',ru:'Infinite Royale — '+(i+1)+' побед подряд в статусе Infinite',base:price*125,max:1,target:false,special:true,group:'infinite-wins',gameMode:'Battle Royale',detail:'The initial win to become Infinite is separate. Reward styles may require the base cosmetic.',detailRu:'Первая победа для получения статуса Infinite не считается. Для стилей может понадобиться базовый предмет.'})),
 {id:'infinite-become',name:'Infinite Royale — Become Infinite (BR victories)',ru:'Infinite Royale — Получение статуса Infinite (победы)',base:250,fixedPrice:true,max:22,target:false,special:true,configKind:'count',gameMode:'Battle Royale',unitLabel:'Wins',unitLabelRu:'Победы'},
 {id:'infinite-streak',name:'Infinite Royale — Win streak progression',ru:'Infinite Royale — Прогресс серии побед',base:250,fixedPrice:true,max:1,target:false,special:true,group:'infinite-wins',configKind:'range',maxTarget:22,gameMode:'Battle Royale',detail:'Count completed wins as Infinite, excluding the match that first grants Infinite status. Check your active streak before ordering.',detailRu:'Укажи победы в статусе Infinite, не считая первый матч для получения статуса. Проверь текущую серию в игре.'},
 {id:'infinite-kills',name:'Infinite Royale — Eliminations while Infinite',ru:'Infinite Royale — Устранения в статусе Infinite',base:63,fixedPrice:true,max:100,target:false,special:true,configKind:'count',gameMode:'Battle Royale',unitLabel:'Eliminations',unitLabelRu:'Устранения'},
 {id:'infinite-invaders',name:'Infinite Royale — Invader eliminations',ru:'Infinite Royale — Устранения Invader',base:94,fixedPrice:true,max:100,target:false,special:true,configKind:'count',gameMode:'Battle Royale',unitLabel:'Eliminations',unitLabelRu:'Устранения'},
 {id:'infinite-elims-40',name:'Infinite Royale — 40 Infinite eliminations (Rebloomed Night Rose)',ru:'Infinite Royale — 40 устранений (Rebloomed Night Rose)',base:2500,max:1,target:false,special:true,group:'infinite-elims',gameMode:'Battle Royale'},
 {id:'infinite-elims-100',name:'Infinite Royale — 100 Infinite eliminations (Radiant Thorns)',ru:'Infinite Royale — 100 устранений (кирка Radiant Thorns)',base:6125,max:1,target:false,special:true,group:'infinite-elims',gameMode:'Battle Royale'},
 {id:'reload-crystal-minty',name:'Crystallized Punisher (Crystal Candy Axe) — 1,250 Map Mastery points',ru:'Crystallized Punisher (Crystal Minty) — 1250 очков Map Mastery',base:3000,max:1,target:false,special:true,gameMode:'Reload',detail:'Quest completion service for the free reward; not the original Merry Mint Axe.',detailRu:'Услуга выполнения заданий для бесплатной награды, не оригинальная Merry Mint Axe.'}
];
function questOptions(pricing){
 return questTypes.map(({base,...q})=>{const baseCents=Math.max(1,(q.fixedPrice?base:q.id==='battle-pass'?pricing.services['fn-levels']:Math.round(pricing.services['fn-quests']*base/599)));return {...q,baseCents,unit_amount:Math.round(baseCents*0.8)}});
}
const questModes={'battle-royale':'Battle Royale','zero-build':'Zero Build','reload':'Reload'};
function questItem(i,p,pricing){
 if(i.quantity!==1||!Object.hasOwn(questModes,i.questMode)||!Array.isArray(i.quests)||i.quests.length<1||i.quests.length>8)throw Error('Choose quest options');
 const options=questOptions(pricing);
 const seen=new Set();
 const quests=i.quests.map(q=>{
  const option=options.find(o=>o.id===q?.type);
  if(!option||seen.has(option.id)|| (option.group&&seen.has(option.group))||!Number.isInteger(q.quantity)||q.quantity<1||q.quantity>option.max)throw Error('Invalid quest option');
  seen.add(option.id);if(option.group)seen.add(option.group);
  if(q.target!==undefined&&typeof q.target!=='string')throw Error('Invalid quest name');
  const target=(q.target||'').trim();
  if(target.length>300||(option.target&&target.length<3))throw Error('Enter exact quest names');
  let unit_amount=option.unit_amount, extra={}, name=option.name;
  if(option.configKind){
   if(!['account','party'].includes(q.boostMethod))throw Error('Choose a completion method');
   extra.boostMethod=q.boostMethod;
   if(option.configKind==='range'){
    if(!Number.isInteger(q.infiniteFrom)||!Number.isInteger(q.infiniteTo)||q.infiniteFrom<0||q.infiniteTo>option.maxTarget||q.infiniteTo<=q.infiniteFrom)throw Error('Invalid Infinite streak');
    unit_amount*=q.infiniteTo-q.infiniteFrom;extra.infiniteFrom=q.infiniteFrom;extra.infiniteTo=q.infiniteTo;
    name+=' · '+q.infiniteFrom+' → '+q.infiniteTo;
   }
   if(q.boostMethod==='party')unit_amount=Math.round(unit_amount*partyMultiplier(pricing));
   name+=' · '+(q.boostMethod==='party'?'Party':'On-account');
  }
  return {type:option.id,name,quantity:q.quantity,target,unit_amount,...extra,...(option.gameMode?{gameMode:option.gameMode}:{})};
 });
 const unit_amount=quests.reduce((sum,q)=>sum+q.unit_amount*q.quantity,0);
 return {id:i.id,name:p.name+' · '+[...new Set(quests.map(q=>q.gameMode||questModes[i.questMode]))].join(' / '),quantity:1,questMode:i.questMode,quests,unit_amount};
}
const levelMin=2,levelMax=200,levelTargetMax=1000;
function levelQuote(from,to,pricing){
 if(!Number.isInteger(from)||!Number.isInteger(to)||from<1||to>levelTargetMax||to-from<levelMin||to-from>levelMax)throw Error('Invalid level range');
 return Math.round(pricing.services['fn-levels']*0.8*(to-from)/10);
}
const premierBands=[
 {from:1000,to:5000,color:'gray',base:500},
 {from:5000,to:10000,color:'light-blue',base:750},
 {from:10000,to:15000,color:'blue',base:1299},
 {from:15000,to:20000,color:'purple',base:1750},
 {from:20000,to:25000,color:'pink',base:2500},
 {from:25000,to:30000,color:'red',base:3500},
 {from:30000,to:35000,color:'gold',base:4750}
];
const premierMinGain=250;
function premierPricing(p){return premierBands.map(({base,...b})=>{const baseCents=Math.max(1,Math.round(p.services['cs-premier']*base/1299));return {...b,baseCents,unit_amount:Math.round(baseCents*0.8)}})}
function premierQuote(from,to,p){
 if(!Number.isInteger(from)||!Number.isInteger(to)||from<1000||to>35000||to-from<premierMinGain)throw Error('Invalid Premier rating range');
 const weighted=premierPricing(p).reduce((sum,b)=>sum+Math.max(0,Math.min(to,b.to)-Math.max(from,b.from))*b.unit_amount,0);
 return Math.max(50,Math.round(weighted/1000));
}
function pricingView(row){const p=row.settings;return {pricing:p,pricingVersion:row.version,questOptions:questOptions(p),premierPricing:{bands:premierPricing(p),minGain:premierMinGain,minRating:1000,maxRating:35000},levelPricing:{baseTenCents:p.services['fn-levels'],min:levelMin,max:levelMax,targetMax:levelTargetMax},rankPricing,rankPriceDivisor:rankDivisor(p),rankPartyMultiplier:partyMultiplier(p),rankReloadMultiplier:reloadMultiplier(p)}}
function discordWebhook(){
 try{const u=new URL(env.DISCORD_ORDER_WEBHOOK_URL);if(u.origin!=='https://discord.com'||u.username||u.password||u.search||u.hash||!/^\/api\/webhooks\/\d{15,25}\/[A-Za-z0-9_-]+$/.test(u.pathname))return null;u.searchParams.set('wait','true');return u.href}catch{return null}
}
async function sendDiscord(content){
 const url=discordWebhook();if(!url)return false;
 try{const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({content,allowed_mentions:{parse:[]}}),redirect:'error',signal:AbortSignal.timeout(5000)});return response.ok}catch{return false}
}
async function notifyPaidOrder(d,o){
 if(!discordWebhook()){checked(await d.from('orders').update({discord_notice_status:'not_configured'}).eq('id',o.id).eq('discord_notice_status','none'));return}
 const claim=checked(await d.from('orders').update({discord_notice_status:'sending'}).eq('id',o.id).eq('discord_notice_status','none').select('id').maybeSingle());
 if(!claim)return;
 const items=o.items.map(i=>i.name+' × '+i.quantity+(Array.isArray(i.quests)?i.quests.map(q=>'\n  • '+q.name+' × '+q.quantity).join(''):'')).join('\n').slice(0,1400);
 const ok=await sendDiscord((o.stripe_livemode?'💳 BOOSTLAB — новый оплаченный РЕАЛЬНЫЙ заказ':'🧪 BOOSTLAB — новый оплаченный ТЕСТОВЫЙ заказ')+'\n#'+o.id.slice(0,8)+' · €'+(o.amount_cents/100).toFixed(2)+'\n'+items);
 checked(await d.from('orders').update({discord_notice_status:ok?'sent':'failed'}).eq('id',o.id).eq('discord_notice_status','sending'));
}

function rankQuote(from,to,boostMethod='account',rankMode='battle-royale',pricing=defaultPricing){const start=rankPricing.findIndex(r=>r.name===from),end=rankPricing.findIndex(r=>r.name===to);if(start<0||end<=start)throw Error('Invalid rank range');if(!['account','party'].includes(boostMethod))throw Error('Invalid boost method');const price=Math.round((rankPricing[end].baseCents-rankPricing[start].baseCents)/rankDivisor(pricing)*0.8);const methodPrice=boostMethod==='party'?Math.round(price*partyMultiplier(pricing)):price;if(!['battle-royale','reload'].includes(rankMode))throw Error('Invalid rank mode');return rankMode==='reload'?Math.round(methodPrice*reloadMultiplier(pricing)):methodPrice}
const env=process.env;
const authReady=()=>Boolean(env.SUPABASE_URL&&env.SUPABASE_PUBLIC_KEY&&env.SUPABASE_SERVICE_ROLE_KEY);
const testCheckout=()=>authReady()&&env.ENABLE_TEST_CHECKOUT==='true'&&/^(?:rk|sk)_test_/.test(env.STRIPE_SECRET_KEY||'')&&Boolean(env.STRIPE_WEBHOOK_SECRET)&&Boolean(env.SITE_URL);
const db=()=>createClient(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const liveConfigured=()=>authReady()&&/^rk_live_/.test(env.STRIPE_LIVE_SECRET_KEY||'')&&/^whsec_/.test(env.STRIPE_LIVE_WEBHOOK_SECRET||'')&&Boolean(env.SITE_URL);
const liveCheckout=()=>env.ENABLE_LIVE_CHECKOUT==='true'&&liveConfigured();
const checkoutMode=()=>env.ENABLE_LIVE_CHECKOUT==='true'?(liveCheckout()?'live':'disabled'):(testCheckout()?'test':'disabled');
const stripe=(live=false)=>new Stripe(live?env.STRIPE_LIVE_SECRET_KEY:env.STRIPE_SECRET_KEY);
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const fail=(msg,status)=>json({error:msg},status);
const adminUser=user=>Boolean(env.ADMIN_USER_ID)&&user.id===env.ADMIN_USER_ID;
const orderFields='id,user_id,email,items,amount_cents,currency,payment_status,fulfillment_status,created_at,details,refund_status,refund_updated_at,discord_notice_status,stripe_livemode';
const itemNeedsAccess=i=>(i.id==='fn-rank'&&i.boostMethod==='account')||(i.id==='fn-quests'&&i.quests?.some(q=>q.boostMethod==='account'));
const isAccountBoost=order=>Array.isArray(order?.items)&&order.items.some(itemNeedsAccess);
const orderView=order=>({...order,display_status:order.payment_status==='paid'&&order.refund_status==='none'&&order.fulfillment_status==='pending'&&isAccountBoost(order)?'awaiting_access':order.fulfillment_status});
function checked(result){if(result.error)throw new Error('Database operation failed');return result.data}
function itemsFrom(input,pricing){
 if(!Array.isArray(input)||input.length<1||input.length>Object.keys(catalog).length)throw Error('Invalid cart');
 const seen=new Set();
 return input.map(i=>{
   if(!i||typeof i.id!=='string'||!Object.hasOwn(catalog,i.id)||seen.has(i.id)||!Number.isInteger(i.quantity)||i.quantity<1||i.quantity>10)throw Error('Invalid cart item');
   seen.add(i.id);
   const p=catalog[i.id];
   if(i.id==='fn-rank'){if(i.quantity!==1)throw Error('Invalid rank quantity');const boostMethod=i.boostMethod===undefined?'account':i.boostMethod;const rankMode=i.rankMode===undefined?'battle-royale':i.rankMode;if(!['battle-royale','reload'].includes(rankMode))throw Error('Invalid rank mode');const unit_amount=rankQuote(i.from,i.to,boostMethod,rankMode,pricing);return {id:i.id,name:p.name+' · '+(rankMode==='reload'?'Reload':'Battle Royale')+' · '+i.from+' → '+i.to+' · '+(boostMethod==='party'?'Party boost':'On-account boost'),from:i.from,to:i.to,rankMode,boostMethod,quantity:1,unit_amount};}
   if(i.id==='fn-quests')return questItem(i,p,pricing);
   if(i.id==='fn-levels'){if(i.quantity!==1)throw Error('Invalid level quantity');const unit_amount=levelQuote(i.levelFrom,i.levelTo,pricing);return {id:i.id,name:p.name+' · '+i.levelFrom+' → '+i.levelTo,quantity:1,levelFrom:i.levelFrom,levelTo:i.levelTo,unit_amount};}
   if(i.id==='cs-premier'){if(i.quantity!==1)throw Error('Invalid Premier quantity');const unit_amount=premierQuote(i.premierFrom,i.premierTo,pricing);return {id:i.id,name:p.name+' · '+i.premierFrom+' → '+i.premierTo,quantity:1,premierFrom:i.premierFrom,premierTo:i.premierTo,unit_amount};}
   return {id:i.id,name:p.name,quantity:i.quantity,unit_amount:Math.round(pricing.services[i.id]*0.8)};
 });
}

const ticketFields='id,user_id,email,order_id,subject,status,created_at,updated_at,version';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validUuid=x=>typeof x==='string'&&uuid.test(x);
function supportLink(value,kind){
 try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash)return null;
  if(kind==='discord'&&((u.hostname==='discord.gg'&&/^\/[A-Za-z0-9-]+\/?$/.test(u.pathname))||(u.hostname==='discord.com'&&/^\/invite\/[A-Za-z0-9-]+\/?$/.test(u.pathname))))return u.href;
  if(kind==='telegram'&&u.hostname==='t.me'&&/^\/[A-Za-z0-9_+/-]+$/.test(u.pathname))return u.href;
 }catch{}return null;
}
const supportLinks=()=>({discord:supportLink(env.SUPPORT_DISCORD_URL,'discord'),telegram:supportLink(env.SUPPORT_TELEGRAM_URL,'telegram')});
function cleanText(value,min,max){if(typeof value!=='string')return null;const t=value.trim();return t.length>=min&&t.length<=max?t:null}
async function supportAction(req,action,d,user){
 if(!user.email||!user.email_confirmed_at)return fail('Confirm your email first',403);
 const isOwner=adminUser(user);
 if((action==='support-list'||action==='support-admin-list')&&req.method==='GET'){
  const adminView=action==='support-admin-list';if(adminView&&!isOwner)return fail('Forbidden',403);
  let q=d.from('support_tickets').select(ticketFields).order('updated_at',{ascending:false}).limit(100);
  if(!adminView)q=q.eq('user_id',user.id);
  return json({tickets:checked(await q)});
 }
 if(req.method!=='POST')return fail('Not found',404);
 let p;try{p=await req.json()}catch{return fail('Invalid request',400)}
 if(!p||typeof p!=='object'||Array.isArray(p))return fail('Invalid request',400);
 if(action==='support-create'){
  const subject=cleanText(p.subject,3,100),message=cleanText(p.message,3,2000);
  if(!subject||!message)return fail('Enter a subject and message',400);
  const orderId=p.orderId||null;
  if(orderId){if(!validUuid(orderId))return fail('Invalid order',400);
   const order=checked(await d.from('orders').select('id').eq('id',orderId).eq('user_id',user.id).maybeSingle());
   if(!order)return fail('Invalid order',400);
  }
  const recent=await d.from('support_tickets').select('id',{count:'exact',head:true}).eq('user_id',user.id).gte('created_at',new Date(Date.now()-86400000).toISOString());
  if(recent.error)throw Error('Database operation failed');
  if(recent.count>=10)return fail('Daily ticket limit reached',429);
  const now=new Date().toISOString();
  const ticket=checked(await d.from('support_tickets').insert({user_id:user.id,email:user.email,order_id:orderId,subject,messages:[{sender:'customer',text:message,createdAt:now}]}).select('id').single());
  return json({id:ticket.id},201);
 }
 if(!['support-ticket','support-reply','support-status'].includes(action))return fail('Not found',404);
 if(!validUuid(p.id))return fail('Invalid ticket',400);
 const adminView=p.asAdmin===true||action==='support-status';
 if(adminView&&!isOwner)return fail('Forbidden',403);
 let q=d.from('support_tickets').select(ticketFields+',messages').eq('id',p.id);
 if(!adminView)q=q.eq('user_id',user.id);
 const ticket=checked(await q.maybeSingle());if(!ticket)return fail('Ticket not found',404);
 if(action==='support-ticket')return json({ticket});
 let patch={updated_at:new Date().toISOString(),version:ticket.version+1};
 if(action==='support-reply'){
  const message=cleanText(p.message,1,2000);if(!message)return fail('Enter a message',400);
  if(ticket.status==='closed')return fail('Ticket is closed',409);
  if(ticket.messages.length>=100)return fail('Message limit reached; create a new ticket',409);
  patch.messages=[...ticket.messages,{sender:adminView?'support':'customer',text:message,createdAt:patch.updated_at}];
  if(adminView&&ticket.status==='open')patch.status='processing';
 }else{
  if(!['open','processing','closed'].includes(p.status))return fail('Invalid status',400);
  patch.status=p.status;
 }
 const updated=checked(await d.from('support_tickets').update(patch).eq('id',ticket.id).eq('version',ticket.version).select('id').maybeSingle());
 if(!updated)return fail('Ticket changed. Refresh and try again.',409);
 return json({ok:true});
}

const refundStates=['pending','succeeded','failed','canceled','requires_action'];
const refundFields='id,stripe_session_id,amount_cents,currency,payment_status,refund_status,stripe_refund_id,stripe_refund_payment_intent_id,stripe_livemode';
const stripeId=v=>typeof v==='string'?v:v?.id;
function validRefund(r,o,pi){return r&&typeof r.id==='string'&&stripeId(r.payment_intent)===pi&&r.amount===o.amount_cents&&r.currency===o.currency&&refundStates.includes(r.status)}
async function storeRefund(d,o,r,pi){
 if(!validRefund(r,o,pi))throw Error('Refund verification failed');
 let q=d.from('orders').update({refund_status:r.status,stripe_refund_id:r.id,stripe_refund_payment_intent_id:pi,refund_updated_at:new Date().toISOString()}).eq('id',o.id).eq('payment_status','paid');
 // Never replace a recorded refund with another, or regress a completed result to a pending state.
 q=o.stripe_refund_id?q.eq('stripe_refund_id',r.id):q.or('stripe_refund_id.is.null,stripe_refund_id.eq.'+r.id);
 if(['pending','requires_action'].includes(r.status))q=q.in('refund_status',['none','requested','pending','requires_action']);
 checked(await q);
}
async function refundAction(req,d,user,action){
 if(!adminUser(user))return fail('Forbidden',403);
 let p;try{p=await req.json()}catch{return fail('Invalid request',400)}
 if(!p||!validUuid(p.id)||(action==='admin-refund'&&p.confirm!==true))return fail('Confirm the order refund',400);
 const o=checked(await d.from('orders').select(refundFields).eq('id',p.id).eq('payment_status','paid').maybeSingle());
 if(!o||!o.stripe_session_id)return fail('Only paid Stripe orders can be refunded',409);
 const live=o.stripe_livemode===true;
 if(live?!liveConfigured():!testCheckout())return fail('Refund integration is not configured for this order mode',503);
 if(action==='admin-refund'&&live&&p.confirmMode!=='live')return fail('Confirm a REAL money refund explicitly',400);
 const payment=stripe(live);
 try{
  const session=await payment.checkout.sessions.retrieve(o.stripe_session_id);
  const pi=stripeId(session.payment_intent);
  if(session.livemode!==live||session.mode!=='payment'||session.payment_status!=='paid'||session.metadata?.order_id!==o.id||session.amount_total!==o.amount_cents||session.currency!==o.currency||!pi)return fail('Stripe payment does not match this order',409);
  if(o.stripe_refund_id){const r=await payment.refunds.retrieve(o.stripe_refund_id);await storeRefund(d,o,r,pi);return json({refundStatus:r.status});}
  const refunds=await payment.refunds.list({payment_intent:pi,limit:100});
  if(refunds.has_more)return fail('Check existing refunds in Stripe Dashboard',409);
  const existing=refunds.data.find(r=>r.metadata?.order_id===o.id);
  if(existing){if(!validRefund(existing,o,pi))return fail('Check existing refunds in Stripe Dashboard',409);await storeRefund(d,o,existing,pi);return json({refundStatus:existing.status});}
  const active=refunds.data.filter(r=>!['failed','canceled'].includes(r.status));
  if(active.length){if(active.length===1&&validRefund(active[0],o,pi)){await storeRefund(d,o,active[0],pi);return json({refundStatus:active[0].status})}return fail('Existing partial refund; review this payment in Stripe Dashboard',409);}
  if(action==='admin-refund-status')return json({refundStatus:o.refund_status});
  if(!['none','requested'].includes(o.refund_status))return fail('Review this refund in Stripe Dashboard',409);
  // Persist the request before calling Stripe; a retry uses the same idempotency key and checks for existing refunds.
  const claim=checked(await d.from('orders').update({refund_status:'requested',stripe_refund_payment_intent_id:pi,refund_updated_at:new Date().toISOString()}).eq('id',o.id).eq('payment_status','paid').in('refund_status',['none','requested']).is('stripe_refund_id',null).select('id').maybeSingle());
  if(!claim)return fail('Refund status changed. Refresh the order.',409);
  const r=await payment.refunds.create({payment_intent:pi,amount:o.amount_cents,metadata:{order_id:o.id}}, {idempotencyKey:'boostlab-full-refund-'+o.id});
  await storeRefund(d,o,r,pi);return json({refundStatus:r.status});
 }catch(e){
  if(e?.statusCode===403||e?.type==='StripePermissionError')return fail('Stripe key needs refund read/write and Checkout Session read permissions. Review the restricted key in Stripe.',503);
  console.error('BOOSTLAB refund check failed',e?.type||e?.name);
  return fail('Refund status could not be verified. Check in Stripe Dashboard before retrying.',502);
 }
}
async function refundWebhook(payment,event){
 const r=event.data.object,oid=r.metadata?.order_id;
 if(!validUuid(oid))return json({received:true});
 const d=db(),o=checked(await d.from('orders').select(refundFields).eq('id',oid).eq('stripe_livemode',event.livemode).eq('payment_status','paid').maybeSingle());
 if(!o||!o.stripe_refund_payment_intent_id||stripeId(r.payment_intent)!==o.stripe_refund_payment_intent_id||r.amount!==o.amount_cents||r.currency!==o.currency)return json({received:true});
 // Retrieve current Stripe state rather than relying on webhook delivery order.
 const current=await payment.refunds.retrieve(r.id);
 if(!validRefund(current,o,o.stripe_refund_payment_intent_id))return fail('Refund mismatch',409);
 if(o.stripe_refund_id&&o.stripe_refund_id!==current.id)return fail('Refund mismatch',409);
 await storeRefund(d,o,current,o.stripe_refund_payment_intent_id);return json({received:true});
}
async function webhook(req,live=false){
 if(live?!liveConfigured():!testCheckout())return fail('Webhook integration is not configured',503);
 const signature=req.headers.get('stripe-signature');if(!signature)return fail('Missing signature',400);
 const payment=stripe(live);let event;
 try{event=await payment.webhooks.constructEventAsync(await req.text(),signature,live?env.STRIPE_LIVE_WEBHOOK_SECRET:env.STRIPE_WEBHOOK_SECRET,undefined,Stripe.createSubtleCryptoProvider())}catch{return fail('Invalid signature',400)}
 if(event.livemode!==live)return fail('Stripe event mode mismatch',400);
 if(['refund.created','refund.updated','refund.failed'].includes(event.type))return await refundWebhook(payment,event);
 if(!['checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.expired','checkout.session.async_payment_failed'].includes(event.type))return json({received:true});
 const s=event.data.object,oid=s.metadata?.order_id;
 if(!validUuid(oid)||s.livemode!==live||s.mode!=='payment')return fail('Unknown checkout',400);
 const d=db();
 const o=checked(await d.from('orders').select('id,stripe_session_id,amount_cents,currency,payment_status,items,discord_notice_status,stripe_livemode').eq('id',oid).eq('stripe_livemode',live).maybeSingle());
 if(!o||o.stripe_session_id!==s.id||o.amount_cents!==s.amount_total||o.currency!==s.currency)return fail('Order mismatch',409);
 if(s.payment_status==='paid'&&['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type)){
   const paid=checked(await d.from('orders').update({payment_status:'paid',paid_at:new Date().toISOString()}).eq('id',oid).eq('stripe_livemode',live).in('payment_status',['pending','expired','failed']).select('id,items,amount_cents,stripe_livemode').maybeSingle());
   if(paid){try{await notifyPaidOrder(d,paid)}catch{console.error('BOOSTLAB Discord notification state error')}}
 }else if(['checkout.session.expired','checkout.session.async_payment_failed'].includes(event.type)){
   checked(await d.from('orders').update({payment_status:event.type==='checkout.session.expired'?'expired':'failed'}).eq('id',oid).eq('stripe_livemode',live).eq('payment_status','pending'));
 }
 return json({received:true});
}
export default {async fetch(req){
 const action=new URL(req.url).searchParams.get('action')||'config';
 try{
 if(action==='config'&&req.method==='GET'){
  const ready=authReady();const row=ready?await loadPricing(db()):{settings:defaultPricing,version:1};return json({authReady:ready,testCheckout:Boolean(testCheckout()),liveCheckout:Boolean(liveCheckout()),liveConfigured:Boolean(liveConfigured()),checkoutMode:checkoutMode(),...pricingView(row),supportLinks:supportLinks(),...(ready?{url:env.SUPABASE_URL,publicKey:env.SUPABASE_PUBLIC_KEY}:{})});
 }
 if(['webhook','webhook-live'].includes(action)&&req.method==='POST')return await webhook(req,action==='webhook-live');
 if(!authReady())return fail('Account backend is not configured',503);
 const token=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];if(!token)return fail('Sign in required',401);
 const d=db();const {data,error}=await d.auth.getUser(token);if(error||!data?.user)return fail('Invalid session',401);
 const user=data.user;
 if(action.startsWith('support-'))return await supportAction(req,action,d,user);
 if(action==='admin-pricing'&&['GET','POST'].includes(req.method)){
  if(!adminUser(user))return fail('Forbidden',403);
  if(req.method==='GET')return json({...pricingView(await loadPricing(d)),discordConfigured:Boolean(discordWebhook())});
  let p;try{p=await req.json()}catch{return fail('Invalid request',400)}
  const settings=validatePricing(p?.pricing);
  if(!settings||!Number.isInteger(p.version)||p.version<1)return fail('Invalid prices',400);
  const updated=checked(await d.from('store_pricing').update({settings,version:p.version+1,updated_at:new Date().toISOString()}).eq('id',1).eq('version',p.version).select('settings,version').maybeSingle());
  if(!updated)return fail('Pricing changed; refresh and try again',409);
  return json({...pricingView(updated),discordConfigured:Boolean(discordWebhook())});
 }
 if(action==='admin-discord-test'&&req.method==='POST'){
  if(!adminUser(user))return fail('Forbidden',403);
  if(!discordWebhook())return fail('Discord webhook is not configured',503);
  const ok=await sendDiscord('🧪 BOOSTLAB — проверка уведомлений. Это тестовое сообщение.');
  return ok?json({ok:true}):fail('Discord delivery failed; check the webhook URL',502);
 }
 if(action==='me'&&req.method==='GET')return json({admin:adminUser(user)});
 if(action==='orders'&&req.method==='GET')return json({orders:checked(await d.from('orders').select(orderFields).eq('user_id',user.id).order('created_at',{ascending:false}).limit(100)).map(orderView)});
 if(action==='admin-orders'&&req.method==='GET'){
  if(!adminUser(user))return fail('Forbidden',403);
  return json({orders:checked(await d.from('orders').select(orderFields).order('created_at',{ascending:false}).limit(100)).map(orderView)});
 }
 if(['admin-refund','admin-refund-status'].includes(action)&&req.method==='POST')return await refundAction(req,d,user,action);
 if(action==='admin-update'&&req.method==='POST'){
  if(!adminUser(user))return fail('Forbidden',403);
  const p=await req.json();if(typeof p.id!=='string'||!['processing','completed'].includes(p.status))return fail('Invalid order status',400);
  let allowed=p.status==='processing'?['pending','processing']:['pending','processing','completed'];
  if(p.status==='completed'){
   const order=checked(await d.from('orders').select('items').eq('id',p.id).eq('payment_status','paid').maybeSingle());
   if(!order)return fail('Order is not eligible',409);
   if(isAccountBoost(order))allowed=['processing','completed'];
  }
  const updated=checked(await d.from('orders').update({fulfillment_status:p.status}).eq('id',p.id).eq('payment_status','paid').eq('refund_status','none').in('fulfillment_status',allowed).select('id').maybeSingle());
  if(!updated)return fail('Order is not eligible',409);
  return json({ok:true});
 }
 if(action==='checkout'&&req.method==='POST'){
  const selectedMode=checkoutMode(),live=selectedMode==='live';
  if(selectedMode==='disabled')return fail('Checkout is disabled',503);
  if(!user.email||!user.email_confirmed_at)return fail('Confirm your email first',403);
  const pricingRow=await loadPricing(d);
  let items,p;try{p=await req.json();items=itemsFrom(p.items,pricingRow.settings)}catch{return fail('Invalid cart',400)}
  if((live&&p.paymentMode!=='live')||(p.paymentMode!==undefined&&p.paymentMode!==selectedMode))return fail('Payment mode changed. Reload the page before checking out.',409);
  const input=p.details;
  if(!input||typeof input!=='object'||Array.isArray(input))return fail('Enter order details',400);
  const nickname=cleanText(input.nickname,2,80),contact=cleanText(input.contact,1,160),platform=cleanText(input.platform,1,30);
  const notes=typeof input.notes==='string'?input.notes.trim():null;
  if(!nickname||!contact||!['PC','PlayStation','Xbox','Switch','Other'].includes(platform)||notes===null||notes.length>500)return fail('Invalid order details',400);
  const requiresAccount=items.some(itemNeedsAccess);
  let accountDetails={};
  if(requiresAccount){
   const accountIdentifier=cleanText(input.accountIdentifier,3,160);
   const accountProvider=cleanText(input.accountProvider,1,30);
   if(!accountIdentifier||!(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(accountIdentifier)||/^[a-f0-9]{32}$/i.test(accountIdentifier))||!['Epic Games','PlayStation','Xbox','Nintendo','Other'].includes(accountProvider))return fail('Enter a valid Epic account email or ID and sign-in provider',400);
   accountDetails={accountIdentifier,accountProvider};
  }
  const details={nickname,contact,platform,notes,...accountDetails};
  const amount=items.reduce((sum,i)=>sum+i.unit_amount*i.quantity,0),id=randomUUID(),origin=new URL(env.SITE_URL).origin;
  if(amount<50)return fail('Minimum checkout total is €0.50',400);
  if((pricingRow.version>1||p.quotedTotal!==undefined)&&p.quotedTotal!==amount)return json({error:'Prices changed. Review your cart and try again.',...pricingView(pricingRow)},409);
  checked(await d.from('orders').insert({id,user_id:user.id,email:user.email,items,details,amount_cents:amount,currency:'eur',stripe_livemode:live}));
  const s=await stripe(live).checkout.sessions.create({mode:'payment',customer_email:user.email,client_reference_id:user.id,metadata:{order_id:id},line_items:items.map(i=>({quantity:i.quantity,price_data:{currency:'eur',unit_amount:i.unit_amount,product_data:{name:i.name+(live?'':' (test package)')}}})),success_url:origin+'/?checkout=success',cancel_url:origin+'/?checkout=cancel'}, {idempotencyKey:id});
  if(s.livemode!==live||typeof s.id!=='string'||!s.id.startsWith(live?'cs_live_':'cs_test_'))return fail('Stripe checkout mode mismatch',502);
  checked(await d.from('orders').update({stripe_session_id:s.id}).eq('id',id).eq('stripe_livemode',live));
  if(!s.url)return fail('Could not start checkout',502);
  return json({url:s.url});
 }
 return fail('Not found',404);
 }catch(e){console.error('BOOSTLAB request failed',action,e?.name);return fail('Request could not be completed. Try again later.',500)}
}};




