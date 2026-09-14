# LORD IDE — Testing Guide

LORD has first-class testing infrastructure built in. No extensions, no setup friction.

## Playwright (Web Testing & Automation)

### Quick Start

```typescript
// tests/e2e/checkout.spec.ts
import { test, expect } from '@lord/testing/playwright';

test('completes checkout', async ({ page }) => {
  await page.goto('/shop');
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await page.getByRole('link', { name: 'Checkout' }).click();
  await expect(page).toHaveURL('/checkout');
});
```

### Using the Page Object Pattern

```typescript
import { LordPageObject } from '@lord/testing/playwright';

class CheckoutPage extends LordPageObject {
  readonly emailInput = this.page.getByLabel('Email');
  readonly submitBtn = this.page.getByRole('button', { name: 'Pay' });

  async checkout(email: string) {
    await this.emailInput.fill(email);
    await this.submitBtn.click();
    await this.waitForNavigation();
  }
}
```

### Config

```typescript
// playwright.config.ts
import { lordPlaywrightConfig } from '@lord/testing/playwright';
export default lordPlaywrightConfig({ testDir: './tests/e2e' });
```

### Agent-Generated Tests

In the Test Agent sidebar:
```
Write Playwright tests for the login page
```

Or from the CLI:
```bash
lord agent run test "Write Playwright tests for the user registration flow"
```

---

## Testcontainers — Node.js

### Quick Start

```typescript
import { startPostgres, getPostgresUrl } from '@lord/testing/testcontainers';

describe('User service', () => {
  let pg: StartedPostgreSqlContainer;

  beforeAll(async () => {
    pg = await startPostgres({ database: 'test_db' });
  }, 60_000);

  afterAll(() => pg.stop());

  it('saves a user', async () => {
    const url = getPostgresUrl(pg);
    // connect with your ORM/driver
  });
});
```

### Available Containers

```typescript
import {
  startPostgres,    // PostgreSQL
  startRedis,       // Redis
  startMongoDB,     // MongoDB
  startMySQL,       // MySQL
  startGenericContainer,  // Any Docker image
} from '@lord/testing/testcontainers';
```

### Pre-built Stacks

```typescript
import { getStack } from '@lord/testing/testcontainers';

const stack = getStack('web-app');  // postgres + redis
// stack.containers — start them all
```

Available stacks: `web-app`, `microservices`, `api-only`, `ecommerce`

---

## Testcontainers — .NET

```bash
# Install the package for your container type
dotnet add package Testcontainers.PostgreSql

# LORD generates the test scaffold for you:
lord agent run test "Set up a PostgreSQL Testcontainer for xUnit tests"
```

Or from the Test Agent sidebar:
```
Generate a Testcontainers fixture for PostgreSQL with xUnit
```

---

## Running Tests

```bash
# All unit tests
pnpm test

# E2e tests (Playwright)
pnpm test:e2e

# Integration tests (Testcontainers)
pnpm test:integration

# Watch mode (unit tests)
pnpm exec vitest

# Playwright with UI mode
pnpm exec playwright test --ui
```

---

## CI Integration

Tests run automatically on every PR via GitHub Actions. See `.github/workflows/ci.yml`.

Playwright reports are uploaded as artifacts and available in the Actions tab.
