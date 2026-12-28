// The game's own server on Cloudflare: lab.plyuto.design/sundown-slide.
import { BLOCKED, laps } from './laps.js';

export { Laps } from './laps.js';

const GAME = '/sundown-slide';
const closed = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sundown Slide</title>
<style>body{margin:0;min-height:100svh;box-sizing:border-box;padding:36px;display:grid;align-content:space-between;background:#090909;color:#fff6ec;font:300 20px system-ui,sans-serif}h1{margin:0;font-weight:200;font-size:clamp(50px,11vmin,144px);line-height:1}p{margin:0}</style>
<h1>Sundown Slide</h1><p>Not available in your country.</p></html>`;

// The files are kept for a year. One that isn't there must not be: during a release it may turn up a minute later
const file = async (request, env) => {
	const response = await env.ASSETS.fetch(request);
	if (response.status !== 404) return response;
	const headers = new Headers(response.headers);
	headers.set('Cache-Control', 'no-store');
	return new Response(response.body, { status: 404, headers });
};

export default {
	fetch(request, env) {
		const url = new URL(request.url);
		const country = request.cf?.country;
		if (url.pathname === `${GAME}/api` || url.pathname === `${GAME}/api/start`) return laps(request, env, country);
		if (BLOCKED.has(country))
			return new Response(closed, { status: 451, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
		if (['/', `${GAME}/`, '/drift-trail'].includes(url.pathname)) return Response.redirect(new URL(GAME, url), 302);
		return file(request, env);
	},
};
