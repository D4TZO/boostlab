
import {createClient} from '@supabase/supabase-js';
import Stripe from 'stripe';
import {randomUUID} from 'node:crypto';
const catalog={
 'fn-rank':{name:'Fortnite — Rank Progress',base:250},
 'fn-quests':{name:'Fortnite — Victory & Quest Help',base:599},
 'fn-coaching':{name:'Fortnite — 1-on-1 Coaching',base:1499},
 'cs-premier':{name:'CS2 — Premier Rating',base:1299},
 'cs-coaching':{name:'CS2 — Aim & Game Sense',base:1499},
 'cs-missions':{name:'CS2 — Mission Assistance',base:699}
};
const rankPricing=[{"name":"Bronze 1","baseCents":0},{"name":"Bronze 2","baseCents":250},{"name":"Bronze 3","baseCents":550},{"name":"Silver 1","baseCents":950},{"name":"Silver 2","baseCents":1400},{"name":"Silver 3","baseCents":1900},{"name":"Gold 1","baseCents":2500},{"name":"Gold 2","baseCents":3200},{"name":"Gold 3","baseCents":4000},{"name":"Platinum 1","baseCents":4900},{"name":"Platinum 2","baseCents":5900},{"name":"Platinum 3","baseCents":7100},{"name":"Diamond 1","baseCents":8400},{"name":"Diamond 2","baseCents":9900},{"name":"Diamond 3","baseCents":11600},{"name":"Elite 1","baseCents":13600},{"name":"Elite 2","baseCents":15800},{"name":"Elite 3","baseCents":18200},{"name":"Champion 1","baseCents":21000},{"name":"Champion 2","baseCents":24300},{"name":"Champion 3","baseCents":28100},{"name":"Unreal","baseCents":32600}];
const rankPriceDivisor=1.5;
function rankQuote(from,to){const start=rankPricing.findIndex(r=>r.name===from),end=rankPricing.findIndex(r=>r.name===to);if(start<0||end<=start)throw Error('Invalid rank range');return Math.round((rankPricing[end].baseCents-rankPricing[start].baseCents)*0.8/rankPriceDivisor)}
const env=process.env;
const authReady=()=>Boolean(env.SUPABASE_URL&&env.SUPABASE_PUBLIC_KEY&&env.SUPABASE_SERVICE_ROLE_KEY);
const testCheckout=()=>authReady()&&env.ENABLE_TEST_CHECKOUT==='true'&&/^(?:rk|sk)_test_/.test(env.STRIPE_SECRET_KEY||'')&&Boolean(env.STRIPE_WEBHOOK_SECRET)&&Boolean(env.SITE_URL);
const db=()=>createClient(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const stripe=()=>new Stripe(env.STRIPE_SECRET_KEY);
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const fail=(msg,status)=>json({error:msg},status);
const adminUser=user=>Boolean(env.ADMIN_USER_ID)&&user.id===env.ADMIN_USER_ID;
const orderFields='id,user_id,email,items,amount_cents,currency,payment_status,fulfillment_status,created_at';
function checked(result){if(result.error)throw new Error('Database operation failed');return result.data}
function itemsFrom(input){
 if(!Array.isArray(input)||input.length<1||input.length>6)throw Error('Invalid cart');
 const seen=new Set();
 return input.map(i=>{
   if(!i||typeof i.id!=='string'||!Object.hasOwn(catalog,i.id)||seen.has(i.id)||!Number.isInteger(i.quantity)||i.quantity<1||i.quantity>10)throw Error('Invalid cart item');
   seen.add(i.id);
   const p=catalog[i.id];
   if(i.id==='fn-rank'){if(i.quantity!==1)throw Error('Invalid rank quantity');const unit_amount=rankQuote(i.from,i.to);return {id:i.id,name:p.name+' · '+i.from+' → '+i.to,from:i.from,to:i.to,quantity:1,unit_amount};}
   return {id:i.id,name:p.name,quantity:i.quantity,unit_amount:Math.round(p.base*0.8)};
 });
}
async function webhook(req){
 if(!testCheckout())return fail('Test payments are disabled',503);
 const signature=req.headers.get('stripe-signature');if(!signature)return fail('Missing signature',400);
 const payment=stripe();let event;
 try{event=payment.webhooks.constructEvent(await req.text(),signature,env.STRIPE_WEBHOOK_SECRET)}catch{return fail('Invalid signature',400)}
 if(event.livemode)return fail('Live events are disabled',400);
 if(!['checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.expired','checkout.session.async_payment_failed'].includes(event.type))return json({received:true});
 const s=event.data.object,oid=s.metadata?.order_id;
 if(!oid||s.mode!=='payment')return fail('Unknown checkout',400);
 const d=db();
 const o=checked(await d.from('orders').select('id,stripe_session_id,amount_cents,currency,payment_status').eq('id',oid).maybeSingle());
 if(!o||o.stripe_session_id!==s.id||o.amount_cents!==s.amount_total||o.currency!==s.currency)return fail('Order mismatch',409);
 if(s.payment_status==='paid'&&['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type)){
   checked(await d.from('orders').update({payment_status:'paid',paid_at:new Date().toISOString()}).eq('id',oid).in('payment_status',['pending','expired','failed']));
 }else if(['checkout.session.expired','checkout.session.async_payment_failed'].includes(event.type)){
   checked(await d.from('orders').update({payment_status:event.type==='checkout.session.expired'?'expired':'failed'}).eq('id',oid).eq('payment_status','pending'));
 }
 return json({received:true});
}
export default {async fetch(req){
 const action=new URL(req.url).searchParams.get('action')||'config';
 try{
 if(action==='config'&&req.method==='GET'){
  const ready=authReady();return json({authReady:ready,testCheckout:Boolean(testCheckout()),rankPricing,rankPriceDivisor,...(ready?{url:env.SUPABASE_URL,publicKey:env.SUPABASE_PUBLIC_KEY}:{})});
 }
 if(action==='webhook'&&req.method==='POST')return await webhook(req);
 if(!authReady())return fail('Account backend is not configured',503);
 const token=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];if(!token)return fail('Sign in required',401);
 const d=db();const {data,error}=await d.auth.getUser(token);if(error||!data?.user)return fail('Invalid session',401);
 const user=data.user;
 if(action==='me'&&req.method==='GET')return json({admin:adminUser(user)});
 if(action==='orders'&&req.method==='GET')return json({orders:checked(await d.from('orders').select(orderFields).eq('user_id',user.id).order('created_at',{ascending:false}).limit(100))});
 if(action==='admin-orders'&&req.method==='GET'){
  if(!adminUser(user))return fail('Forbidden',403);
  return json({orders:checked(await d.from('orders').select(orderFields).order('created_at',{ascending:false}).limit(100))});
 }
 if(action==='admin-update'&&req.method==='POST'){
  if(!adminUser(user))return fail('Forbidden',403);
  const p=await req.json();if(typeof p.id!=='string'||!['processing','completed'].includes(p.status))return fail('Invalid order status',400);
  const allowed=p.status==='processing'?['pending','processing']:['pending','processing','completed'];
  const updated=checked(await d.from('orders').update({fulfillment_status:p.status}).eq('id',p.id).eq('payment_status','paid').in('fulfillment_status',allowed).select('id').maybeSingle());
  if(!updated)return fail('Order is not eligible',409);
  return json({ok:true});
 }
 if(action==='checkout'&&req.method==='POST'){
  if(!testCheckout())return fail('Test checkout is disabled',503);
  if(!user.email||!user.email_confirmed_at)return fail('Confirm your email first',403);
  let items;try{items=itemsFrom((await req.json()).items)}catch{return fail('Invalid cart',400)}
  const amount=items.reduce((sum,i)=>sum+i.unit_amount*i.quantity,0),id=randomUUID(),origin=new URL(env.SITE_URL).origin;
  checked(await d.from('orders').insert({id,user_id:user.id,email:user.email,items,amount_cents:amount,currency:'eur'}));
  const s=await stripe().checkout.sessions.create({mode:'payment',customer_email:user.email,client_reference_id:user.id,metadata:{order_id:id},line_items:items.map(i=>({quantity:i.quantity,price_data:{currency:'eur',unit_amount:i.unit_amount,product_data:{name:i.name+' (test package)'}}})),success_url:origin+'/?checkout=success',cancel_url:origin+'/?checkout=cancel'}, {idempotencyKey:id});
  checked(await d.from('orders').update({stripe_session_id:s.id}).eq('id',id));
  if(!s.url)return fail('Could not start checkout',502);
  return json({url:s.url});
 }
 return fail('Not found',404);
 }catch(e){console.error('BOOSTLAB request failed',action,e?.name);return fail('Request could not be completed. Try again later.',500)}
}};
