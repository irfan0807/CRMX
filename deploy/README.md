# Deploying CRMX for a customer

This folder runs the whole of CRMX on one Linux server with Docker: the website, the API, the database, the AI helper and an HTTPS front door (Caddy, which gets a free certificate by itself).

## What you need first

- A Linux server with Docker and the Docker Compose plugin. For one company of up to about 2,000 staff, 4 CPUs, 8 GB of memory and 80 GB of disk is a comfortable start.
- A domain name, for example `hr.yourcompany.com`, with an A record pointing at the server's public IP address.
- Ports 80 and 443 open on the server's firewall.
- An email account that can send mail by SMTP (for password reset emails and payslip notices). Without it, CRMX still runs but no email goes out.
- Optional: an OpenAI API key if you want the AI assistant to answer.

## First start

```bash
git clone https://github.com/irfan0807/CRMX.git
cd CRMX/deploy
cp .env.production.example .env
nano .env    # fill in every value, see the notes in the file
docker compose -f docker-compose.prod.yml up -d --build
```

Make each secret long and random. One way:

```bash
openssl rand -base64 48
```

`JWT_SECRET` and `ENCRYPTION_KEY` must be at least 32 characters; the API refuses to start in production otherwise.

Check that it is up:

```bash
curl https://hr.yourcompany.com/health
```

## Create the platform owner (you, the CRMX operator)

The demo seed refuses to run in production, so the first account is made with a script:

```bash
docker compose -f docker-compose.prod.yml exec \
  -e CRMX_PLATFORM_EMAIL=you@yourcompany.com \
  api node dist/scripts/create-platform-owner.js
```

It prints a random password once. Sign in with it and change it under Profile. Running it again does nothing if the owner already exists.

From the Companies screen the platform owner then adds each customer company, picks its plan and seat limit, and creates its first admin. That admin brings in staff by Excel upload, SAP or Salesforce import, or by hand.

## Backups

Back up the database every night. For example, in the server's crontab:

```bash
0 2 * * * cd /path/to/CRMX/deploy && docker compose -f docker-compose.prod.yml exec -T mongodb sh -c 'mongodump --archive --gzip -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin' > /backups/crmx-$(date +\%F).gz
```

Also back up the `uploads` volume, which holds uploaded documents. Copy backups off the server, and test a restore at least once.

## Updating

```bash
cd CRMX && git pull
cd deploy && docker compose -f docker-compose.prod.yml up -d --build
```

## Settings worth knowing

- `API_DOCS=on` turns the API documentation page on in production. It is off by default.
- `SMTP_HOST` left empty or as `smtp.example.com` means email is skipped with a warning in the logs.
- The website and API share one domain; Caddy sends `/api/*` to the API and everything else to the website.

## Before a real customer signs

These are not code changes and are for the business owner to do:

1. Change the old MongoDB Atlas password that is still in this repository's public history, or make the repository private.
2. Buy the server and domain, and fill in `.env`.
3. Set up an SMTP account for outgoing mail.
4. Test SAP and Salesforce import against a real sandbox account. They were built to the documented formats and tested with mock data only.
5. Have a lawyer prepare terms of service, a privacy policy and a data processing agreement (DPA). Indian customers will ask how you meet the DPDP Act.
6. For more than one busy customer, plan a second API server behind the same front door; sign-in at the 9:30 AM rush was measured at about 9 seconds at the slowest on one server.
