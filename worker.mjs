import shop from './api/shop.mjs';

// The storefront and API remain same-origin, just as on Vercel.
export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === '/api/shop') {
      const response = await shop.fetch(request);
      const headers = new Headers(response.headers);
      headers.set('X-Content-Type-Options', 'nosniff');
      headers.set('X-Frame-Options', 'DENY');
      headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
      return new Response(response.body, { status: response.status, headers });
    }
    if (path.startsWith('/api/')) return Response.json({error:'Not found'}, {status:404});
    return env.ASSETS.fetch(request);
  }
};
