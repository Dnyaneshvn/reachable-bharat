# Putting the web app on Vercel

For the owner. Nothing has been deployed yet. **The first deployment of a new project goes straight to
production**, so its address is public from then on. Without a backend the site still works: the landing page and
the recordings need no server, and `/try` says live calls aren't running.

## Once, in the dashboard
1. Vercel → **Add New… → Project** → import the GitHub repo `reachable-bharat`.
2. **Root Directory**: `apps/web`. The framework is then detected as Next.js. Leave the build, install and output
   settings alone.
3. **Environment Variables**: add `NEXT_PUBLIC_API_URL` with the backend's address, e.g. `https://api.example.com`:
   `https`, no path, no slash at the end. Skip this if there is no backend yet.
   It is public (it ends up in the page), and it is **the only variable this app needs. Never add the Sarvam or
   LiveKit keys here.**
4. **Deploy**.
5. **Settings → Build and Deployment**: check two things.
   - *Root Directory* → "Include files outside the root directory in the Build Step" is **on**. The build reads
     `fixtures/runs` and `packages/run`. If it is off, the build fails on a missing `fixtures/runs`.
   - *Node.js Version* is **24.x** or newer.

## On the backend
Allow the site's address, or the browser will block every call from `/try`:
```sh
REACHABLE_WEB_ORIGINS=https://<your-project>.vercel.app
```
Exact origin, no slash at the end; separate several with commas. Preview deployments get other addresses, so `/try`
works there only if you add those too.

## After that
- Every push to `main` goes to production. Pushes to other branches get a preview address.
- A new recording in `fixtures/runs` gets its `/replay/<name>` page on the next deployment.
- After changing `NEXT_PUBLIC_API_URL`, **redeploy**. The address is built into the page.
- To undo a bad release: **Deployments** → the last good one → **Instant Rollback**. New pushes then stop going live
  until you promote a deployment again.

## Check it
- [ ] `/` shows the map and a call in progress.
- [ ] `/replay/phaltan-net-found` plays to the paper page at the end.
- [ ] `/try` over `https` asks for the microphone, then rings (backend up) or offers a recording (backend down).
- [ ] The link, pasted into WhatsApp, shows the picture of the town. The picture's address uses the project's production
      domain, so check this on production, not on a preview.

## The same build, on your machine
```sh
npm ci
npm run build -w apps/web
npm run start -w apps/web        # http://localhost:3000
```
