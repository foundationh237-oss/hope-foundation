# Hope Foundation – Volunteer Management (Node + HTML/CSS/JS)

## Run on your computer
1. Install Node.js 18+.
2. `npm install` then `npm start`
3. Open http://localhost:3000 (on phone: http://YOUR-PC-IP:3000 on same Wi-Fi).

## Put it online (phone access by URL) – free on Render.com
1. Upload this folder to a GitHub repository.
2. On render.com: New → Web Service → connect the repo.
   Build command: `npm install`   Start command: `npm start`
3. Environment variables: `ADMIN_USERNAME`, `ADMIN_PASSWORD` (choose a strong one!).
4. Choose your name, e.g. `hope-foundation` → https://hope-foundation.onrender.com works on any phone.

Free Render servers sleep after inactivity (first load ~30s) and their disk is erased on redeploy.
For permanent data, add a Render Disk (paid) and set `DATA_DIR` to its mount path.

## Default login (local only)
admin / hope123 – always override with environment variables when online.

## Files
- server.js – API, admin login, saves data in data/volunteers.json
- (same folder) – index.html, admin.html, dashboard.html, style.css, script.js
