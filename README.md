trivial change to trigger deploy
# Made with NestJS

<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="200" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://coveralls.io/github/nestjs/nest?branch=master" target="_blank"><img src="https://coveralls.io/repos/github/nestjs/nest/badge.svg?branch=master#9" alt="Coverage" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

# Getting started

## Stack

This project uses:

- NestJS
- TypeScript
- Prisma (PostgreSQL)
- BullMQ (via the `@nestjs/bullmq` package)
  - This relies on a redis instance, running on Docker Compose

## Integrations

We also integrate with:

- ChargeBee (Subscription management)
- Kisi (Door unlocks)
- Segment (Analytics)
- SocketLabs (Transactional Email)

## Installation

### 1. Dependencies

To install dependencies, run:

```bash
$ npm install
```

### 2. Prisma and PostgreSQL

You will also need to configure Prisma and setup your PostgreSQL database:

First, create a database in PostgreSQL and save the database URL in an environment variable called `DATABASE_URL`. Your database URL should take the form `postgresql://<username>:<password>@localhost:5432/<database_name>`.

Once done, run the following commands:

```bash
# Generate the Prisma client in your node_modules folder
$ npx prisma generate

# Run any migrations
$ npm run migrate:dev

# Seed the database
$ npm run seed:dev
```

> _⚠️ Note that every time you make a change to the database schema, you will need to re-generate the Prisma client_

### 3. ChargeBee

Next, you will need to sync the data from ChargeBee for subscription plans, coupons etc. For this,

- Ensure you have the relevant environment variables setup (`CHARGEBEE_SITE` and `CHARGEBEE_API_KEY`)
- Then run the server with `npm run start`
- Finally, visit the URL `http://localhost:3000/chargebee/sync`

> _⚠️ This will soon be deprecated. Use the sync tools in the Admin Dashboard repos instead_

### 4. Authentication

Finally, add some `string` value to your `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` environment variables to allow for authentication.

## Running the app

To use Crons and Queues, you will also need to start a Redis instance using Docker:

```bash
$ npm run docker:up
```

Thereafter, run one of the following to start the NestJS Server:

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Queues

This project uses the NestJS package for BullMQ as our message queue service. We also incorporate the BullBoard package as a GUI for monitoring queues.

In order to view BullBoard, after starting the server, visit [`http://localhost:3000/queues`](http://localhost:3000/queues) to view the running queues.

## Test

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```
