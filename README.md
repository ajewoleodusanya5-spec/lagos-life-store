# LAGOS LIFE STORE

A mobile-first full-stack store application built with Node.js, Express and PostgreSQL.

## Included

- Responsive orange, white and charcoal storefront.
- Seven seeded packages with accurate sale-price calculations.
- Search, local-device shopping cart and copy-account-number interaction.
- Customer registration, login, profile editing and order-history view.
- Role-protected admin dashboard: product/price management, customer list, order list, sales overview and store settings.
- Password hashing with bcrypt, server-side sessions stored in PostgreSQL, secure cookies, Helmet security headers and login rate limiting.
- No payment gateway, no active checkout and no game-currency fulfilment endpoint.

## Important authorisation and payment boundary

The OPay details are displayed as informational details only. The application deliberately returns `403` from `/api/checkout`, and there is no payment collection or fulfilment workflow. Do not enable these features until the required reseller authorisation and legal permissions are confirmed.

## Requirements

- Node.js 20 or newer
- PostgreSQL database

## Run locally

1. Install Node.js and PostgreSQL.
2. Copy `.env.example` to `.env`.
3. Set `DATABASE_URL`, a random `SESSION_SECRET` of at least 32 characters, `ADMIN_EMAIL`, and a strong `ADMIN_PASSWORD`.
4. Install dependencies and start:

```bash
npm install
npm start
```

Open `http://localhost:3000`.

The database tables and initial products are created automatically. The administrator is created from the environment variables only if that email does not already exist.

## Android / Termux quick start

This project can be run from Termux, but you still need a PostgreSQL database. A hosted PostgreSQL database is usually easier than installing and maintaining one on a phone.

```bash
pkg update -y
pkg install nodejs-lts git -y
```

Unzip this project, enter its folder, create `.env` from `.env.example`, edit the values, then:

```bash
npm install
npm start
```

Use the database connection string from your PostgreSQL provider. Keep `.env` private and never upload it to GitHub.

## Deployment

Deploy the Node app to a Node-compatible host and provision PostgreSQL. Set the environment variables in the hosting dashboard:

- `NODE_ENV=production`
- `DATABASE_URL` = provider connection string
- `DATABASE_SSL=true` if your database provider requires SSL
- `SESSION_SECRET` = long random secret
- `ADMIN_EMAIL` = your private admin email
- `ADMIN_PASSWORD` = a unique strong password
- `PORT` is normally supplied by the host

Use HTTPS in production. Do not share the admin credentials. If you change the admin password after initial setup, update the password securely in the database or implement a password-change flow before opening the admin account to staff.

## Routes

Public:
- `GET /api/products`
- `GET /api/settings`
- `GET /api/health`
- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/me`

Customer:
- `GET /api/profile`
- `PATCH /api/profile`
- `GET /api/orders`

Administrator (admin session required):
- `GET /api/admin/overview`
- `GET /api/admin/products`
- `POST /api/admin/products`
- `PATCH /api/admin/products/:id`
- `DELETE /api/admin/products/:id` (soft-disable)
- `GET /api/admin/customers`
- `GET /api/admin/orders`
- `PATCH /api/admin/orders/:id/status`
- `GET /api/admin/settings`
- `PATCH /api/admin/settings`

`POST /api/checkout` is intentionally disabled.
