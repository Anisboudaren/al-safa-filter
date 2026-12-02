# Al Safa Filters catalog app

Next.js catalog and admin site for [alsafafilters.com](https://alsafafilters.com).

## Where it runs

| Part | Where |
|---|---|
| Website (Next.js) | Hostinger VPS, folder `/var/www/al-safa-filter`, run by PM2 as `alsafa` on port 3000 |
| HTTPS / domain | nginx on the same VPS proxies to port 3000; Let's Encrypt certificate renewed by certbot |
| Database and admin login | Supabase |
| Images, PDFs, catalogue | Vercel Blob storage |
| Code | GitHub `Anisboudaren/al-safa-filter`, branch `main` |

The app is no longer deployed on Vercel; only Blob storage is still used there.

## Server access

SSH is allowed only from whitelisted IPs in the VPS firewall (Hostinger hPanel). Add your current public IP before connecting.

```
ssh live    # host alias from your ~/.ssh/config
```

Secrets live in `/var/www/al-safa-filter/.env` on the server (permissions `600`). Never commit it.

## Deploying

1. Push your changes to `main` on GitHub.
2. Run the deploy script on the server:

```
ssh live 'cd /var/www/al-safa-filter && bash deploy.sh'
```

The script refuses to run if files were edited directly on the server, pulls `main`, installs with the lockfile, builds, restarts PM2 and checks the site answers. If the check fails it prints the rollback command.

## Local development

```
pnpm install
pnpm dev
```

Copy `.env.example` to `.env.local` and fill in the values.
