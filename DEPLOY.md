# Putting the site online

What the server needs: Node 22, MySQL 8, `mysqldump`, https, and a disk that
is kept between releases (uploaded photos live in `public/uploads`).

## First time

1. `npm ci`
2. Copy `.env.example` to `.env` and fill in:
   - `APP_ENV=production`, `APP_URL=https://your-domain` and `AUTH_SECRET` (a long random text: `openssl rand -hex 32`). Changing `AUTH_SECRET` later breaks every trip link already emailed.
   - `DATABASE_*` with a MySQL user that can only reach this database.
   - `MAIL_*` with your mail provider, and `BOOKINGS_EMAIL`, `STAFF_EMAILS`.
   - `TRUST_PROXY=true` if nginx, Caddy or your host's load balancer is in front.
   - `MPESA_*` and `PAYSTACK_SECRET_KEY` once you have them.
   - `BACKUP_DIR`, a folder outside this project.
3. `npx tylix migrate`
4. `npx tylix build`
5. Keep two programs running, for example with systemd or PM2:
   - `npx tylix start` for the website
   - `npx tylix schedule:work` for reminders, thank-you emails and backups. Run exactly one of these.
6. Sign up on the site with an address from `STAFF_EMAILS`, confirm it, then fill in `/staff/settings`.

`npx tylix deploy:init` lists ready-made files for Docker, Fly, Render, Railway and PM2.

## Each new version

`git pull`, `npm ci`, `npx tylix migrate`, `npx tylix build`, then restart both programs.

## Backups

Every night at 02:00 the database and photos are written to `BACKUP_DIR`; the
last 14 database copies are kept. Copy that folder to another place as well,
because a lost server takes its own backups with it.

To restore into an empty database, and put the photos back:

```
gunzip -c backup-….sql.gz | mysql -u USER -p DATABASE
cp -r BACKUP_DIR/uploads public/
```

Try this once before you need it.
